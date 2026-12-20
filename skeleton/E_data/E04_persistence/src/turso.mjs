/**
 * E04 持久化引擎层 · Turso / libSQL 驱动（官方 Hrana v2 HTTP pipeline，不装驱动）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E04_持久化引擎层层内结构标准.md
 * 协议：POST {base}/v2/pipeline，execute/close 请求；事务走 baton 会话（BEGIN 与 COMMIT/ROLLBACK 带同一 baton）。
 * 安全：URL 与 token 只由调用方注入；token 仅放 Authorization 头，不进异常文案、不写日志。
 * 迁移源：foundation/backends/turso/http.ts、foundation/backends/turso/contract.md
 */

function toBase64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(text) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(text, 'base64'));
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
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
  if (value instanceof Uint8Array) return { type: 'blob', value: toBase64(value) };
  return { type: 'text', value: JSON.stringify(value) };
}

function fromCell(cell) {
  if (cell == null) return null;
  const value = cell.value;
  switch (cell.type) {
    case 'null': return null;
    case 'integer': return value == null ? null : Number.parseInt(value, 10);
    case 'float': return value == null ? null : Number.parseFloat(value);
    case 'blob': return value == null ? null : fromBase64(value);
    default: return value ?? null;
  }
}

function toObjects(result) {
  const cols = result?.cols?.map((c) => c.name) ?? [];
  return (result?.rows ?? []).map((cells) => Object.fromEntries(cells.map((cell, i) => [cols[i] ?? `c${i}`, fromCell(cell)])));
}

function errorText(result) {
  const err = result?.error;
  if (!err) return '未知错误';
  return `${err.code ?? 'SQLITE_ERROR'}: ${err.message ?? ''}`.trim();
}

function normalizeBase(url) {
  if (typeof url !== 'string' || !url.trim()) throw new TypeError('createTursoStore 需要 url');
  return url.trim().replace(/^libsql:\/\//, 'https://').replace(/\/$/, '');
}

function headersOf(token) {
  return { 'content-type': 'application/json', authorization: `Bearer ${token}` };
}

/**
 * 启动 Hrana baton 事务会话。返回 { exec(sql, params), finish(commit) }。
 */
export async function startTursoTransaction(deps = {}) {
  const base = normalizeBase(deps.url);
  const http = deps.fetch ?? globalThis.fetch;
  if (typeof http !== 'function') throw new TypeError('当前环境没有 fetch，请注入 fetch');
  const token = deps.token ?? '';
  let endpoint = `${base}/v2/pipeline`;
  let baton = '';
  let finished = false;
  let queue = Promise.resolve();

  const request = async (requests, hasClose = false) => {
    const res = await http(endpoint, {
      method: 'POST',
      headers: headersOf(token),
      body: JSON.stringify({ ...(baton ? { baton } : {}), requests }),
    });
    if (!res.ok) throw new Error(`Turso HTTP ${res.status}`);
    const json = await res.json();
    if (json.base_url) endpoint = `${json.base_url.replace(/\/$/, '')}/v2/pipeline`;
    if (json.baton) baton = json.baton;
    const results = json.results ?? [];
    const failed = results.find((r) => r.type !== 'ok' && r.type !== 'close');
    if (failed) throw new Error(`Turso 事务执行失败（${errorText(failed.response ?? failed)}）`);
    if (hasClose) finished = true;
    return results;
  };

  await request([{ type: 'execute', stmt: { sql: 'BEGIN', args: [], want_rows: false } }]);

  const serial = (sqlText, params = []) => {
    const run = queue.then(async () => {
      if (finished) throw new Error('Turso 事务已结束');
      const results = await request([{ type: 'execute', stmt: { sql: sqlText, args: params.map(toArg), want_rows: true } }]);
      return toObjects(results[0]?.response?.result);
    });
    // 串行队列：work 内并发 exec 也不打乱 baton 顺序；一次失败不阻断后续清理。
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

/**
 * @param {{ url: string, token: string, fetch?: typeof fetch }} deps
 * @returns SqlStore（dialect='sqlite'，与 SQLite 共用同一套 SQL）
 */
export function createTursoStore(deps = {}) {
  const base = normalizeBase(deps.url);
  const http = deps.fetch ?? globalThis.fetch;
  if (typeof http !== 'function') throw new TypeError('当前环境没有 fetch，请注入 fetch');
  const token = deps.token ?? '';

  const store = {
    dialect: 'sqlite',

    async exec(sqlText, params = []) {
      const res = await http(`${base}/v2/pipeline`, {
        method: 'POST',
        headers: headersOf(token),
        body: JSON.stringify({
          requests: [
            { type: 'execute', stmt: { sql: sqlText, args: params.map(toArg), want_rows: true } },
            { type: 'close' },
          ],
        }),
      });
      if (!res.ok) throw new Error(`Turso HTTP ${res.status}`);
      const json = await res.json();
      const first = json.results?.[0];
      if (!first || first.type !== 'ok') throw new Error(`Turso 执行失败（${errorText(first?.response ?? first)}）`);
      return toObjects(first.response?.result);
    },

    async batch(statements) {
      if (!statements.length) return;
      const res = await http(`${base}/v2/pipeline`, {
        method: 'POST',
        headers: headersOf(token),
        body: JSON.stringify({
          requests: [
            ...statements.map((s) => ({
              type: 'execute',
              stmt: { sql: s.text ?? s.sql, args: (s.params ?? []).map(toArg), want_rows: false },
            })),
            { type: 'close' },
          ],
        }),
      });
      if (!res.ok) throw new Error(`Turso HTTP ${res.status}`);
      const json = await res.json();
      const failed = (json.results ?? []).find((r) => r.type !== 'ok' && r.type !== 'close');
      if (failed) throw new Error(`Turso 批量执行失败（${errorText(failed.response ?? failed)}）`);
    },

    async transaction(work) {
      if (typeof work !== 'function') throw new TypeError('transaction 需要回调 work(store)');
      const tx = await startTursoTransaction({ url: base, token, fetch: http });
      const txStore = {
        dialect: 'sqlite',
        exec: (sqlText, params = []) => tx.exec(sqlText, params),
        async batch(statements) {
          for (const item of statements) await txStore.exec(item.text ?? item.sql ?? item, item.params ?? []);
        },
        transaction: (nested) => {
          if (typeof nested !== 'function') throw new TypeError('transaction 需要回调 work(store)');
          return nested(txStore);
        },
      };
      try {
        const result = await work(txStore);
        await tx.finish(true);
        return result;
      } catch (error) {
        try { await tx.finish(false); } catch { /* 回滚/关闭失败不掩盖原错误 */ }
        throw error;
      }
    },
  };
  return store;
}
