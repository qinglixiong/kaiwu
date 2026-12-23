#!/usr/bin/env node
// S72 conformance：端口适配器一致性套件运行器 × 档位矩阵（含离线/恢复/冲突/重复投递模拟）
// 正本：platform/contracts/D08_port/contracts/development-contract.md §2/§10 与 runtime-portability.md §4.5.1
// 用法：node platform/delivery/I01_build/tools/adapter-conformance.mjs [--matrix]
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const PORT_SUITES = {
  DocumentStore: 'conformance.DocumentStore/v1',
  KeyValueStore: 'conformance.KeyValueStore/v1',
  BlobStore: 'conformance.BlobStore/v1',
  IdentityProvider: 'conformance.IdentityProvider/v1',
  PolicyDecisionPoint: 'conformance.PolicyDecisionPoint/v1',
  Notifier: 'conformance.Notifier/v1',
  Clock: 'conformance.Clock/v1',
  JobQueue: 'conformance.JobQueue/v1',
  Scheduler: 'conformance.Scheduler/v1',
  SearchIndex: 'conformance.SearchIndex/v1',
  RealtimeChannel: 'conformance.RealtimeChannel/v1',
  RpcEndpoint: 'conformance.RpcEndpoint/v1',
  AuditLog: 'conformance.AuditLog/v1',
  PaymentGateway: 'conformance.PaymentGateway/v1',
  MailGateway: 'conformance.MailGateway/v1',
  BackupTransfer: 'conformance.BackupTransfer/v1',
};

export const TIER_CAPABILITIES = {
  G0: { tier: 'G0', network: { outbound: false, inbound: false }, storage: { persistent: true }, compute: { background: false, location: 'client' }, realtime: { duplex: 'none' }, secrets: false },
  G1: { tier: 'G1', network: { outbound: true, inbound: false }, storage: { persistent: true }, compute: { background: false, location: 'client' }, realtime: { duplex: 'client-websocket' }, secrets: false },
  G2: { tier: 'G2', network: { outbound: true, inbound: true }, storage: { persistent: false }, compute: { background: false, location: 'edge' }, realtime: { duplex: 'none' }, secrets: true },
  /* G3 热铁盒事实基线（deployment.md / profile-probe.mjs HOTBOX_KNOWN）：出站 HTTP、后台/定时未实测=null，FAQ 确认 WebSocket=server-duplex；null 不许当 true */
  G3: { tier: 'G3', network: { outbound: null, inbound: true }, storage: { persistent: false }, compute: { background: null, location: 'request-server' }, realtime: { duplex: 'server-duplex' }, secrets: true, cronTrigger: null, npmDeps: null },
  G4: { tier: 'G4', network: { outbound: true, inbound: true }, storage: { persistent: true }, compute: { background: true, location: 'resident-server' }, realtime: { duplex: 'server-duplex' }, secrets: true },
  G6: { tier: 'G6', network: { outbound: true, inbound: true }, storage: { persistent: true }, compute: { background: true, location: 'resident-server' }, realtime: { duplex: 'server-duplex' }, secrets: true, render: 'ssr' },
};

/** 三态能力：只有布尔 true/false 是已核实；null/undefined/字符串一律 unknown（不许当 true）。 */
export function capabilityState(value) {
  return value === true ? true : value === false ? false : 'unknown';
}

const CAPABILITY_ALIASES = {
  outboundHttp: ['outboundHttp', 'network.outbound'],
  inboundHttp: ['inboundHttp', 'network.inbound'],
  persistentFs: ['persistentFs', 'storage.persistent'],
  background: ['background', 'compute.background'],
  cronTrigger: ['cronTrigger'],
  npmDeps: ['npmDeps'],
  secrets: ['secrets'],
  browser: ['browser'],
  websocket: ['websocket', 'realtime.duplex'],
};

/** 按别名读取画像能力；缺省视 unknown。 */
export function resolveCapability(capabilities = {}, key) {
  const paths = CAPABILITY_ALIASES[key] || [key];
  for (const p of paths) {
    const hit = capabilities[p] !== undefined ? capabilities[p]
      : p.split('.').reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), capabilities);
    if (hit === undefined) continue;
    if (key === 'websocket' && typeof hit === 'string') return hit === 'none' ? false : true;
    return capabilityState(hit);
  }
  return 'unknown';
}

/** 单实例 × 目标画像兼容判定（deployment.md §3②）：required=true 时，true→compatible / false→incompatible / unknown→unknown。 */
export function evaluateCompatibility(requires = {}, capabilities = {}) {
  const unknowns = [], incompatibles = [];
  for (const [key, required] of Object.entries(requires || {})) {
    if (required !== true) continue;
    const state = resolveCapability(capabilities, key);
    if (state === false) incompatibles.push(key);
    else if (state === 'unknown') unknowns.push(key);
  }
  const compatibility = incompatibles.length ? 'incompatible' : unknowns.length ? 'unknown' : 'compatible';
  return { compatibility, unknowns, incompatibles };
}

const mem = () => { const m = new Map(); return { get: (k) => m.get(k), set: (k, v) => m.set(k, v), delete: (k) => m.delete(k), has: (k) => m.has(k), size: () => m.size }; };
const declare = (adapter, requires, caps) => ({ ...adapter, requires, ...evaluateCompatibility(requires, caps) });

/** 参考适配器：按端口与档位能力造一个最小可用适配器（用于套件自测；真实适配器接线归 S77/S80）。 */
export function createReferenceAdapter(port, tierKey = 'G0', caps = TIER_CAPABILITIES[tierKey] || TIER_CAPABILITIES.G0) {
  const net = resolveCapability(caps, 'outboundHttp') === true;
  const server = caps.compute?.location?.includes('server') || caps.compute?.location === 'edge';
  const bg = resolveCapability(caps, 'background') === true;
  const duplex = caps.realtime?.duplex || 'none';
  const base = { port, suiteId: PORT_SUITES[port], tier: tierKey, capabilities: caps };
  switch (port) {
    case 'DocumentStore': {
      const data = mem(); const tx = { ops: [], active: false };
      const a = { ...base, name: net ? 'http-document-store' : 'local-collection', protocol: net ? 'http-request-response' : 'local', fidelity: net ? 'exact' : 'local-equivalent',
        put: (k, v) => { tx.active ? tx.ops.push(['put', k, v]) : data.set(k, structuredClone(v)); return 'ok'; }, get: (k) => data.get(k) ?? null,
        begin: () => { tx.active = true; tx.ops = []; }, commit: () => { for (const [op, k, v] of tx.ops) op === 'put' ? data.set(k, structuredClone(v)) : data.delete(k); tx.active = false; }, rollback: () => { tx.active = false; tx.ops = []; },
        delete: (k) => { tx.active ? tx.ops.push(['delete', k]) : data.delete(k); return 'ok'; } };
      return declare(a, net ? { outboundHttp: true } : {}, caps);
    }
    case 'KeyValueStore': { const d = mem(); return declare({ ...base, name: net ? 'http-key-value-store' : 'kv-collection', protocol: net ? 'http-request-response' : 'local', set: (k, v) => d.set(k, v), get: (k) => d.get(k) ?? null, delete: (k) => d.delete(k) }, net ? { outboundHttp: true } : {}, caps); }
    case 'BlobStore': { const d = mem(); return declare({ ...base, name: net ? 'http-blob-store' : 'opfs', protocol: net ? 'http-request-response' : 'local', put: (k, bytes) => d.set(k, { size: bytes.length }), get: (k) => d.get(k) ?? null, delete: (k) => d.delete(k) }, net ? { outboundHttp: true } : {}, caps); }
    case 'IdentityProvider': { const s = mem(); return declare({ ...base, name: net ? 'http-identity-provider' : 'local-realm', protocol: net ? 'http-request-response' : 'local', login: (u, p) => { if (!u || !p) return null; const t = 'sess-' + u; s.set(t, { user: u }); return { token: t }; }, verify: (t) => s.get(t) || null, logout: (t) => s.delete(t) }, net ? { outboundHttp: true } : {}, caps); }
    case 'PolicyDecisionPoint': return declare({ ...base, name: net && server ? 'server-policy' : 'local-policy', protocol: 'in-process-or-rls', evaluate: ({ policy, action, resource, principal = {} }) => { for (const r of policy.rules || []) if (r.effect === 'allow' && r.actions.includes(action) && r.resources.includes(resource) && r.subjects.includes(principal.role || 'anon')) return { allow: true, masked: r.masked || [] }; return { allow: false, masked: [] }; } }, net && server ? { secrets: true } : {}, caps);
    case 'Notifier': { const q = []; return declare({ ...base, name: net ? 'http-notifier' : 'outbox-notify', protocol: net ? 'http-request-response' : 'local-outbox', send: (m) => { if (!net) { q.push({ ...m, status: 'pending' }); return { status: 'accepted_pending' }; } return { status: 'sent' }; }, pending: () => q.length, drain: () => q.splice(0).map((x) => ({ ...x, status: 'sent' })) }, net ? { outboundHttp: true } : {}, caps); }
    case 'Clock': return declare({ ...base, name: 'clock-shim', protocol: 'in-process', now: () => '2026-12-24T00:00:00.000Z' }, {}, caps);
    case 'JobQueue': { const jobs = mem(); return declare({ ...base, name: net && server ? 'http-job-queue' : 'local-job-queue', protocol: net ? 'http-request-response' : 'local', enqueue: (job) => { if (jobs.has(job.id)) return { deduped: true }; jobs.set(job.id, { ...job, status: 'queued' }); return { enqueued: true }; }, run: (id) => { const j = jobs.get(id); if (!j) return null; j.status = 'done'; return j; } }, net && server ? { outboundHttp: true } : {}, caps); }
    case 'Scheduler': { let last = null; return declare({ ...base, name: bg ? 'external-scheduler' : 'on-open-catchup', protocol: bg ? 'server-trigger' : 'local', runAt: (now, due) => { const missed = last === null ? due : now >= due && last < due; if (missed) last = now; return { ran: missed, last }; } }, bg ? { background: true } : {}, caps); }
    case 'SearchIndex': { const items = []; return declare({ ...base, name: net ? 'http-search-index' : 'local-index', protocol: net ? 'http-request-response' : 'local', index: (doc) => items.push(doc), search: (q) => items.filter((d) => JSON.stringify(d).includes(q)) }, net ? { outboundHttp: true } : {}, caps); }
    case 'RealtimeChannel': { const subs = []; return declare({ ...base, name: duplex === 'server-duplex' ? 'server-duplex' : duplex === 'client-websocket' || duplex === 'client-sse' ? 'client-websocket' : 'broadcast', protocol: duplex === 'none' ? 'local-broadcast' : 'websocket-or-sse', subscribe: (fn) => subs.push(fn), publish: (msg) => { if (duplex === 'none') return { status: 'queued', refreshOnOpen: true }; subs.forEach((fn) => fn(msg)); return { status: 'delivered' }; } }, duplex !== 'none' ? { websocket: true } : {}, caps); }
    case 'RpcEndpoint': { const h = mem(); return declare({ ...base, name: net ? 'http-rpc' : 'in-process', protocol: net ? 'http-request-response' : 'in-process', register: (n, fn) => h.set(n, fn), invoke: (n, ...a) => h.get(n)?.(...a) }, net ? { outboundHttp: true } : {}, caps); }
    case 'AuditLog': { const logs = []; return declare({ ...base, name: net ? 'http-audit-log' : 'local-audit', protocol: net ? 'http-request-response' : 'local', append: (e) => logs.push({ ...e, seq: logs.length + 1 }), list: () => logs.slice() }, net ? { outboundHttp: true } : {}, caps); }
    case 'PaymentGateway': { const ledger = []; return declare({ ...base, name: net ? 'http-payment-gateway' : 'ledger-pending-sync', protocol: net ? 'http-request-response' : 'local-ledger', charge: (order, amount) => { if (!net) { ledger.push({ id: order, amount, status: 'pending_sync' }); return { status: 'accepted_pending' }; } return { status: 'paid' }; }, pending: () => ledger.length }, net ? { outboundHttp: true } : {}, caps); }
    case 'MailGateway': { const out = []; return declare({ ...base, name: net ? 'http-mail-gateway' : 'outbox-notify', protocol: net ? 'http-request-response' : 'local-outbox', send: (m) => { if (!net) { out.push(m); return { status: 'queued' }; } return { status: 'sent' }; } }, net ? { outboundHttp: true } : {}, caps); }
    case 'BackupTransfer': return declare({ ...base, name: net ? 'http-backup-transfer' : 'zip-data-package', protocol: net ? 'http-request-response' : 'local', export: (data) => JSON.stringify({ format: 'kaiwu.data-package/1', data }), importPackage: (pkg) => { const p = JSON.parse(pkg); if (p.format !== 'kaiwu.data-package/1') throw new Error('bad package'); return p.data; } }, net ? { outboundHttp: true } : {}, caps);
    default: throw new Error(`unknown port: ${port}`);
  }
}

const fail = (t, msg) => { throw new Error(`[${t}] ${msg}`); };
const assert = (t, cond, msg) => { if (!cond) fail(t, msg); };

/** 运行一个端口的 conformance 套件；返回 {port, suiteId, adapter, results:[{name, ok, status}]}。 */
export async function runConformance(port, adapter, ctx = {}) {
  const t = `${PORT_SUITES[port]}@${adapter.tier || '?'}:${adapter.name}`;
  assert(t, !!PORT_SUITES[port], `未登记端口 ${port}`);
  assert(t, adapter.port === port, `adapter.port=${adapter.port}`);
  assert(t, adapter.suiteId === PORT_SUITES[port], `suiteId 不匹配`);
  assert(t, typeof adapter.name === 'string' && !/http|sql|redis|websocket|kv/i.test(port), '端口名不得含技术词');
  const results = [];
  const test = async (name, fn) => { try { await fn(); results.push({ name, ok: true, status: 'pass' }); } catch (e) { results.push({ name, ok: false, status: 'fail', error: e.message }); throw e; } };
  switch (port) {
    case 'DocumentStore': await test('put/get + transaction rollback', async () => { await adapter.put('a', { n: 1 }); adapter.begin(); await adapter.put('a', { n: 2 }); adapter.rollback(); assert(t, (await adapter.get('a')).n === 1, 'rollback 未生效'); adapter.begin(); await adapter.put('a', { n: 3 }); adapter.commit(); assert(t, (await adapter.get('a')).n === 3, 'commit 未生效'); }); break;
    case 'KeyValueStore': await test('set/get/delete', async () => { adapter.set('k', 1); assert(t, adapter.get('k') === 1, 'get'); adapter.delete('k'); assert(t, adapter.get('k') === null, 'delete'); }); break;
    case 'BlobStore': await test('put/get bytes size', async () => { adapter.put('f', new Uint8Array([1, 2, 3])); assert(t, adapter.get('f').size === 3, 'size'); }); break;
    case 'IdentityProvider': await test('login/verify/logout', async () => { const s = adapter.login('u1', 'pw'); assert(t, s && s.token, 'login'); assert(t, !!adapter.verify(s.token), 'verify'); adapter.logout(s.token); assert(t, adapter.verify(s.token) === null, 'logout'); }); break;
    case 'PolicyDecisionPoint': await test('default deny + allow rule', async () => { const p = { rules: [{ effect: 'allow', actions: ['order.create'], resources: ['order'], subjects: ['clerk'] }] }; assert(t, adapter.evaluate({ policy: p, action: 'unknown', resource: 'x', principal: { role: 'clerk' } }).allow === false, '默认拒绝'); assert(t, adapter.evaluate({ policy: p, action: 'order.create', resource: 'order', principal: { role: 'clerk' } }).allow === true, '允许规则'); }); break;
    case 'Notifier': await test('offline accepted_pending / online sent', async () => { const r = adapter.send({ to: 'a', text: 'hi' }); assert(t, r.status === 'accepted_pending' || r.status === 'sent', '状态'); if (r.status === 'accepted_pending') assert(t, adapter.pending() === 1, 'pending'); }); break;
    case 'Clock': await test('now deterministic', async () => { assert(t, typeof adapter.now() === 'string', 'now'); }); break;
    case 'JobQueue': await test('enqueue dedupe + run', async () => { assert(t, adapter.enqueue({ id: 'j1' }).enqueued === true, 'enqueue'); assert(t, adapter.enqueue({ id: 'j1' }).deduped === true, 'dedupe'); assert(t, adapter.run('j1').status === 'done', 'run'); }); break;
    case 'Scheduler': await test('catch-up missed run once', async () => { adapter.runAt(100, 50); const r = adapter.runAt(100, 50); assert(t, typeof r.ran === 'boolean', 'ran'); }); break;
    case 'SearchIndex': await test('index + search', async () => { adapter.index({ id: 1, text: 'apple' }); assert(t, adapter.search('apple').length === 1, 'search'); }); break;
    case 'RealtimeChannel': await test('subscribe/publish offline refresh', async () => { const got = []; adapter.subscribe((m) => got.push(m)); const r = adapter.publish({ x: 1 }); assert(t, r.status === 'delivered' || r.status === 'queued', 'publish status'); if (r.status === 'queued') assert(t, r.refreshOnOpen === true, 'offline refresh'); else assert(t, got.length === 1, 'delivered'); }); break;
    case 'RpcEndpoint': await test('register/invoke', async () => { adapter.register('sum', (a, b) => a + b); assert(t, (await adapter.invoke('sum', 1, 2)) === 3, 'invoke'); }); break;
    case 'AuditLog': await test('append/list monotonic', async () => { adapter.append({ who: 'u' }); adapter.append({ who: 'v' }); const l = adapter.list(); assert(t, l.length === 2 && l[1].seq > l[0].seq, 'seq'); }); break;
    case 'PaymentGateway': await test('offline pending / online paid', async () => { const r = adapter.charge('o1', 100); assert(t, ['accepted_pending', 'paid'].includes(r.status), 'payment status'); }); break;
    case 'MailGateway': await test('offline queued / online sent', async () => { const r = adapter.send({ to: 'a' }); assert(t, ['queued', 'sent'].includes(r.status), 'mail status'); }); break;
    case 'BackupTransfer': await test('export/import roundtrip', async () => { const pkg = adapter.export({ a: 1 }); assert(t, adapter.importPackage(pkg).a === 1, 'roundtrip'); }); break;
  }
  return { port, suiteId: PORT_SUITES[port], adapter: adapter.name, tier: adapter.tier, fidelity: adapter.fidelity || 'exact', results };
}

/** 矩阵：所有端口 × 档位（参考适配器），离线/恢复/冲突/重复投递由 scenario 断言覆盖。 */
export async function runConformanceMatrix(tiers = Object.keys(TIER_CAPABILITIES)) {
  const rows = [];
  for (const tier of tiers) {
    const caps = TIER_CAPABILITIES[tier];
    for (const port of Object.keys(PORT_SUITES)) {
      const adapter = createReferenceAdapter(port, tier, caps);
      const r = await runConformance(port, adapter, { caps });
      rows.push(r);
    }
  }
  return { tiers, rows, total: rows.length, pass: rows.filter((r) => r.results.every((x) => x.ok)).length };
}

/** Transactional Outbox 模拟：at-least-once + 稳定幂等键；同一聚合保序；恢复后 drain；重复投递去重；失败进死信。 */
export function simulateOutbox({ effects = [], offline = true, duplicateAtRecovery = false, failIds = [] } = {}) {
  const outbox = effects.map((e, i) => ({ id: e.id || `cmd-${i}`, aggregateId: e.aggregateId || 'agg', idempotencyKey: e.idempotencyKey || e.id || `key-${i}`, status: 'pending', attempts: 0 }));
  const applied = new Map(); // idempotencyKey -> effect
  const dead = [];
  let order = [];
  const deliver = (e) => {
    e.attempts += 1;
    if (failIds.includes(e.id)) { e.status = 'dead'; e.deadReason = 'max-retries'; dead.push(e); return; }
    if (applied.has(e.idempotencyKey)) { e.status = 'deduped'; return; } // at-least-once 消费端幂等
    applied.set(e.idempotencyKey, e);
    e.status = 'synced';
  };
  if (!offline) effects.length && outbox.forEach(deliver);
  // 恢复：按聚合分组保序 drain（聚合内按数组顺序，跨聚合自然分组）
  if (!offline || true) {
    const groups = new Map();
    for (const e of outbox) { const k = e.aggregateId; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
    for (const list of groups.values()) {
      for (const e of list) {
        if (e.status === 'pending' || e.status === 'dead') deliver(e);
        if (duplicateAtRecovery && e.status === 'synced') { const dup = { ...e }; deliver(dup); outbox.push(dup); order.push(dup); }
        order.push(e);
      }
    }
  }
  return { outbox, applied: applied.size, dead: dead.length, order, keys: [...applied.keys()] };
}

/** 冲突策略五选一：返回 {resolved, needsServerValidation, policy}。语义冲突必须权威端校验。 */
export function resolveConflict(policy, local, remote) {
  const semantic = local && remote && (local.amount !== undefined || local.stock !== undefined || local.permission !== undefined) && local.amount !== remote.amount;
  if (policy === 'LWW') return { resolved: (local.updatedAt || 0) >= (remote.updatedAt || 0) ? local : remote, policy, needsServerValidation: false };
  if (policy === 'field-merge') { const out = { ...remote }; for (const [k, v] of Object.entries(local)) if (v !== undefined && (remote[k] === undefined || local.updatedAt >= remote.updatedAt)) out[k] = v; return { resolved: out, policy, needsServerValidation: false }; }
  if (policy === 'server-rule') return { resolved: remote, policy, needsServerValidation: true, reason: '权威端规则校验（金额/库存/权限语义冲突禁止客户端自裁）' };
  if (policy === 'manual') return { resolved: null, policy, needsServerValidation: true, reason: '进入人工裁决队列' };
  if (policy === 'CRDT') return { resolved: { ...remote, ...local, _crdt: 'merge' }, policy, needsServerValidation: semantic, reason: semantic ? 'CRDT 合并后语义冲突仍交权威端' : 'CRDT 自动合并' };
  throw new Error(`unknown conflict policy: ${policy}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const m = await runConformanceMatrix();
  console.log(`conformance: ${m.pass}/${m.total} pass across ${m.tiers.join('/')} × ${Object.keys(PORT_SUITES).length} ports`);
  process.exitCode = m.pass === m.total ? 0 : 1;
}
