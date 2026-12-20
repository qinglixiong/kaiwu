/**
 * Turso / libSQL HTTP 适配器（E04 · turso）：官方 Hrana v2 pipeline（POST /v2/pipeline）执行 SQL，不装驱动。
 * 提供 createTursoSql / createTursoSqlBatch / startTursoTransaction / createTursoStore / TursoDataSource。
 * 凭据只经参数注入，不写日志、不进仓库；fetch 可注入替身供测试。
 */
import { JsonSqlDataSource } from './sql-generic.mjs';

function baseOf(url) {
  return String(url).replace(/^libsql:\/\//, 'https://').replace(/\/$/, '');
}

function toArg(value) {
  if (value === null || value === undefined) return { type: 'null' };
  if (typeof value === 'boolean') return { type: 'integer', value: value ? '1' : '0' };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { type: 'integer', value: String(value) }
      : { type: 'float', value: String(value) };
  }
  if (typeof value === 'string') return { type: 'text', value };
  if (value instanceof Date) return { type: 'text', value: value.toISOString() };
  if (value instanceof Uint8Array) {
    const b64 = typeof Buffer !== 'undefined'
      ? Buffer.from(value).toString('base64')
      : btoa(String.fromCharCode(...value));
    return { type: 'blob', value: b64 };
  }
  return { type: 'text', value: JSON.stringify(value) };
}

function fromCell(cell) {
  if (cell == null) return null;
  const value = cell.value;
  switch (cell.type) {
    case 'null': return null;
    case 'integer': return value == null ? null : Number.parseInt(value, 10);
    case 'float': return value == null ? null : Number.parseFloat(value);
    case 'blob': {
      if (value == null) return null;
      if (typeof Buffer !== 'undefined') return [...Buffer.from(value, 'base64')];
      return [...atob(value)].map((c) => c.charCodeAt(0));
    }
    default: return value ?? null;
  }
}

function toObjects(result) {
  const cols = result?.cols?.map((c) => c.name) ?? [];
  return (result?.rows ?? []).map((cells) =>
    Object.fromEntries(cells.map((cell, i) => [cols[i] ?? `c${i}`, fromCell(cell)])),
  );
}

function failedResult(results) {
  return (results ?? []).find((r) => r.type !== 'ok' && r.type !== 'close');
}

function errorText(result) {
  const message = result?.error?.message;
  return typeof message === 'string' && message ? message : 'Turso 执行失败';
}

export function createTursoSql(deps) {
  const base = baseOf(deps.url);
  const http = deps.fetch ?? fetch;
  return async (sql, params = []) => {
    const res = await http(`${base}/v2/pipeline`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${deps.token}` },
      body: JSON.stringify({
        requests: [
          { type: 'execute', stmt: { sql, args: params.map(toArg), want_rows: true } },
          { type: 'close' },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Turso HTTP ${res.status}`);
    const json = await res.json();
    const first = json.results?.[0];
    if (!first || first.type !== 'ok') throw new Error(errorText(first));
    return toObjects(first.response?.result);
  };
}

export function createTursoSqlBatch(deps) {
  const base = baseOf(deps.url);
  const http = deps.fetch ?? fetch;
  return async (statements) => {
    if (!statements.length) return;
    const res = await http(`${base}/v2/pipeline`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${deps.token}` },
      body: JSON.stringify({
        requests: [
          ...statements.map((s) => ({
            type: 'execute',
            stmt: { sql: s.text, args: (s.params ?? []).map(toArg), want_rows: false },
          })),
          { type: 'close' },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Turso HTTP ${res.status}`);
    const json = await res.json();
    const failed = failedResult(json.results);
    if (failed) throw new Error(errorText(failed));
  };
}

/** Hrana baton 事务会话：BEGIN → 同 baton 串行语句 → COMMIT/ROLLBACK + close。 */
export async function startTursoTransaction(deps) {
  const base = baseOf(deps.url);
  const http = deps.fetch ?? fetch;
  let endpoint = `${base}/v2/pipeline`;
  let baton = '';
  let finished = false;
  let queue = Promise.resolve();

  const request = async (requests, hasClose = false) => {
    const res = await http(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${deps.token}` },
      body: JSON.stringify({ ...(baton ? { baton } : {}), requests }),
    });
    if (!res.ok) throw new Error(`Turso HTTP ${res.status}`);
    const json = await res.json();
    if (json.base_url) endpoint = `${String(json.base_url).replace(/\/$/, '')}/v2/pipeline`;
    if (json.baton) baton = json.baton;
    const results = json.results ?? [];
    const failed = failedResult(results);
    if (failed) throw new Error(errorText(failed));
    if (hasClose) finished = true;
    return results;
  };

  await request([{ type: 'execute', stmt: { sql: 'BEGIN', args: [], want_rows: false } }]);

  const serial = (sql, params = []) => {
    const run = queue.then(async () => {
      if (finished) throw new Error('Turso 事务已结束');
      const results = await request([
        { type: 'execute', stmt: { sql, args: params.map(toArg), want_rows: true } },
      ]);
      return toObjects(results[0]?.response?.result);
    });
    queue = run.then(() => undefined, () => undefined);
    return run;
  };

  return {
    exec: serial,
    async finish(commit) {
      if (finished) return;
      await queue;
      await request([
        { type: 'execute', stmt: { sql: commit ? 'COMMIT' : 'ROLLBACK', args: [], want_rows: false } },
        { type: 'close' },
      ], true);
    },
  };
}

export function createTursoStore(deps) {
  const sql = createTursoSql(deps);
  const batch = createTursoSqlBatch(deps);
  const store = {
    async exec(text, params = []) {
      return sql(text, params);
    },
    batch,
    async transaction(work) {
      const tx = await startTursoTransaction(deps);
      const txStore = {
        exec: (text, params) => tx.exec(text, params),
        batch: async (statements) => {
          for (const s of statements) await tx.exec(s.text, s.params ?? []);
        },
        transaction: (nested) => nested(txStore),
      };
      try {
        const result = await work(txStore);
        await tx.finish(true);
        return result;
      } catch (error) {
        try { await tx.finish(false); } catch { /* 回滚失败不掩盖原始错误 */ }
        throw error;
      }
    },
  };
  return store;
}

/** Turso DataSource：Hrana HTTP 执行器 + JSON 行 DataSource 薄绑定。 */
export class TursoDataSource extends JsonSqlDataSource {
  constructor(deps) {
    const store = createTursoStore(deps);
    super({ ...deps, sql: store });
    this.store = store;
  }

  async init() {
    await this.ensureSchema();
    return this;
  }
}

export function createTursoDataSource(deps) {
  return new TursoDataSource(deps);
}