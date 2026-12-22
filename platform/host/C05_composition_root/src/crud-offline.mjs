/**
 * C05 装配根 · 离线同步入口（S31）。
 * pull 返回资源快照与游标；push 按幂等键顺序重放变更，版本不匹配返回冲突，不静默覆盖服务端。
 */
import { fingerprintOf } from '#d01';

export class OfflineSyncError extends Error {
  constructor(code, message, status = 400, details) {
    super(message); this.name = 'OfflineSyncError'; this.code = code; this.status = status;
    if (details !== undefined) this.details = details;
  }
}
function unwrap(result) {
  if (!result || typeof result !== 'object') return result;
  if (result.status >= 400) {
    const e = new Error(result.body?.error ?? `同步执行失败（${result.status}）`);
    e.status = result.status; e.code = result.body?.code ?? 'OFFLINE_APPLY_FAILED'; throw e;
  }
  const b = result.body ?? {};
  return b.data !== undefined ? b.data : b.result !== undefined ? b.result : b;
}
function normalizeUser(user) {
  if (!user || typeof user !== 'object') return user;
  if (Array.isArray(user.perms) || user.perms instanceof Set) return user;
  const list = user.permissions instanceof Set ? [...user.permissions] : Array.isArray(user.permissions) ? [...user.permissions] : [];
  return { ...user, perms: list };
}
function rowsOf(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.rows)) return data.rows;
  if (Array.isArray(data?.list)) return data.list;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

async function applyOfflineChange({ app, ensureContract }, { u, tenant, change }) {
  const { op, resource, id, payload = {}, baseVersion } = change;
  ensureContract(resource);
  if (!['create', 'update', 'remove'].includes(op)) throw new OfflineSyncError('OFFLINE_OP_INVALID', `未知离线操作：${String(op)}`, 400);
  if (op === 'create') return unwrap(await app.dispatchAs({ resource, action: 'add', actor: u, payload, tenant }));
  if (id === undefined || id === null) throw new OfflineSyncError('OFFLINE_ID_REQUIRED', '离线更新/删除需要 id', 400);
  if (baseVersion !== undefined && baseVersion !== null) {
    let current;
    try { current = unwrap(await app.dispatchAs({ resource, action: 'info', actor: u, payload: { id }, tenant })); }
    catch (e) { if (e.status === 404) return { __conflict: { code: 'OFFLINE_NOT_FOUND', resource, id, baseVersion, current: null } }; throw e; }
    const currentVersion = current?.version ?? 0;
    if (Number(currentVersion) !== Number(baseVersion)) return { __conflict: { code: 'OFFLINE_CONFLICT', resource, id, baseVersion, currentVersion, current } };
  }
  const action = op === 'update' ? 'update' : 'remove';
  const body = op === 'update' ? { id, ...payload, ...(baseVersion !== undefined && baseVersion !== null ? { version: baseVersion } : {}) } : { id, ...(baseVersion !== undefined && baseVersion !== null ? { version: baseVersion } : {}) };
  return unwrap(await app.dispatchAs({ resource, action, actor: u, payload: body, tenant }));
}

export function createOfflineSyncBridge({ app, contracts = [], clock = { now: () => 1700000000000 } } = {}) {
  if (!app || typeof app.dispatchAs !== 'function') throw new OfflineSyncError('OFFLINE_CONFIG_INVALID', '离线同步需要 CRUD 应用', 500);
  const contractMap = new Map(contracts.map((c) => [c.name, c]));
  const results = new Map();
  const conflicts = new Map();
  let seq = 0;
  const keyOf = (user, tenant, key) => `${user?.id ?? ''}:${tenant ?? 't1'}:${key}`;
  function ensureContract(resource) {
    if (!contractMap.has(resource)) throw new OfflineSyncError('OFFLINE_RESOURCE_UNKNOWN', `未知资源：${String(resource)}`, 400);
  }
  async function pull({ user, tenant = 't1', resource, since = 0, pageSize = 500 } = {}) {
    const u = normalizeUser(user);
    if (!u?.id) throw new OfflineSyncError('UNAUTHORIZED', '未登录', 401);
    ensureContract(resource);
    const res = await app.dispatchAs({ resource, action: 'list', actor: u, payload: { page: 1, pageSize, sort: { [contractMap.get(resource).timestamps?.updatedAt ?? 'updatedAt']: 'asc' } }, tenant });
    const rows = rowsOf(unwrap(res));
    const stamp = (r) => { const raw = r?.updatedAt ?? r?.createdAt ?? r?.version ?? 0; const n = Number(raw); return Number.isFinite(n) ? n : (Date.parse(raw) || 0); };
    const changed = since ? rows.filter((r) => stamp(r) > Number(since)) : rows;
    return Object.freeze({ resource, cursor: clock.now(), since, full: !since, rows: changed, degraded: !since, etag: fingerprintOf(changed) });
  }
  const applyOne = (args) => applyOfflineChange({ app, ensureContract }, args);
  async function push({ user, tenant = 't1', changes = [] } = {}) {
    const u = normalizeUser(user);
    if (!u?.id) throw new OfflineSyncError('UNAUTHORIZED', '未登录', 401);
    if (!Array.isArray(changes)) throw new OfflineSyncError('OFFLINE_CHANGES_INVALID', 'changes 必须是数组', 400);
    const applied = []; const resultRows = []; const conflictRows = [];
    for (const change of changes) {
      const key = change?.idempotencyKey;
      if (!key) throw new OfflineSyncError('OFFLINE_IDEMPOTENCY_REQUIRED', '离线变更必须带 idempotencyKey', 400);
      const hash = fingerprintOf({ op: change.op, resource: change.resource, id: change.id ?? null, payload: change.payload ?? {}, baseVersion: change.baseVersion ?? null });
      const gkey = keyOf(u, tenant, key);
      const prev = results.get(gkey);
      if (prev) {
        if (prev.hash !== hash) {
          const c = { conflictId: `oc-${++seq}`, idempotencyKey: key, code: 'OFFLINE_IDEMPOTENCY_CONFLICT', message: '幂等键重复但参数不同', resource: change.resource, id: change.id ?? null };
          conflicts.set(c.conflictId, { ...c, tenant, userId: u.id, change, createdAt: clock.now() });
          conflictRows.push(c);
          continue;
        }
        resultRows.push({ idempotencyKey: key, replayed: true, status: 'ok', result: prev.result });
        continue;
      }
      ensureContract(change.resource);
      try {
        const out = await applyOne({ u, tenant, change });
        if (out && out.__conflict) {
          const c = { conflictId: `oc-${++seq}`, idempotencyKey: key, ...out.__conflict };
          conflicts.set(c.conflictId, { ...c, tenant, userId: u.id, change, createdAt: clock.now() });
          conflictRows.push(c);
        } else {
          results.set(gkey, { hash, result: out });
          applied.push(key);
          resultRows.push({ idempotencyKey: key, replayed: false, status: 'ok', result: out });
        }
      } catch (err) {
        resultRows.push({ idempotencyKey: key, status: 'error', code: err?.code ?? 'OFFLINE_APPLY_FAILED', message: err?.message ?? '执行失败', statusCode: err?.status ?? 500 });
      }
    }
    return Object.freeze({ applied, results: resultRows, conflicts: conflictRows, cursor: clock.now() });
  }
  async function resolveConflict({ user, tenant = 't1', conflictId, strategy = 'client', payload = null } = {}) {
    const u = normalizeUser(user);
    if (!u?.id) throw new OfflineSyncError('UNAUTHORIZED', '未登录', 401);
    const c = conflicts.get(conflictId);
    if (!c || c.tenant !== tenant || c.userId !== u.id) throw new OfflineSyncError('OFFLINE_CONFLICT_NOT_FOUND', '冲突记录不存在', 404);
    if (!['client', 'server', 'merge'].includes(strategy)) throw new OfflineSyncError('OFFLINE_STRATEGY_INVALID', '冲突策略只支持 client/server/merge', 400);
    conflicts.set(conflictId, { ...c, resolved: true, strategy, resolvedAt: clock.now() });
    if (strategy === 'server') return Object.freeze({ conflictId, strategy, status: 'kept_server', current: c.current ?? null });
    const change = c.change;
    const merged = strategy === 'merge' && c.current ? { ...c.current, ...(change.payload ?? {}), ...(payload ?? {}) } : { ...(change.payload ?? {}), ...(payload ?? {}) };
    const body = { id: c.id, ...merged, ...(c.currentVersion !== undefined ? { version: c.currentVersion } : {}) };
    const out = unwrap(await app.dispatchAs({ resource: c.resource, action: change.op === 'remove' ? 'remove' : 'update', actor: u, payload: body, tenant }));
    results.set(keyOf(u, tenant, change.idempotencyKey), { hash: fingerprintOf({ resolved: conflictId, body }), result: out });
    return Object.freeze({ conflictId, strategy, status: 'resolved', result: out });
  }
  return Object.freeze({ pull, push, resolveConflict, conflicts: () => [...conflicts.values()] });
}
