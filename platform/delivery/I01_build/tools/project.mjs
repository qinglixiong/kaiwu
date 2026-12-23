#!/usr/bin/env node
// S72 project：manifest（只写业务意图）+ Capability Profile → 适配器清单 + composition root + 报告
// 不重写业务代码、默认不裁任何模块/用例；空适配器格才记平台缺口。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const TIER_PROFILES = {
  G0: { id: 'G0', title: '纯静态本机', capabilityProfile: { 'compute.location': 'client', 'compute.background': false, 'compute.cpuMs': null, 'compute.memoryMb': null, 'compute.wallClockSec': null, 'storage.persistent': true, 'storage.quota': null, 'storage.itemMaxBytes': null, 'network.outbound': false, 'network.inbound': false, 'network.outboundConcurrency': null, 'network.subrequests': null, 'realtime.duplex': 'none', secrets: false, 'collab.crossDevice': 'package', 'integrations.external': 'deferred', 'trust.model': 'device-owner', 'artifact.maxBytes': null, 'render.host': 'csr', browser: true } },
  G1: { id: 'G1', title: '纯静态 + 外部①类 HTTP 服务', capabilityProfile: { 'compute.location': 'client', 'compute.background': false, 'compute.cpuMs': null, 'compute.memoryMb': null, 'compute.wallClockSec': null, 'storage.persistent': true, 'storage.quota': null, 'storage.itemMaxBytes': null, 'network.outbound': true, 'network.inbound': false, 'network.outboundConcurrency': null, 'network.subrequests': null, 'realtime.duplex': 'client-websocket', secrets: false, 'collab.crossDevice': 'eventual', 'integrations.external': 'realtime', 'trust.model': 'shared', 'artifact.maxBytes': null, 'render.host': 'csr', browser: true } },
  G3: { id: 'G3', title: '热铁盒式云函数（请求级）', capabilityProfile: { 'compute.location': 'request-server', 'compute.background': null, 'compute.cpuMs': null, 'compute.memoryMb': null, 'compute.wallClockSec': null, 'storage.persistent': false, 'storage.quota': null, 'storage.itemMaxBytes': null, 'network.outbound': null, 'network.inbound': true, 'network.outboundConcurrency': null, 'network.subrequests': null, 'realtime.duplex': 'server-duplex', secrets: true, 'collab.crossDevice': 'eventual', 'integrations.external': 'realtime', 'trust.model': 'shared', 'artifact.maxBytes': null, 'render.host': 'csr', browser: false } },
  G4: { id: 'G4', title: '常驻云原生', capabilityProfile: { 'compute.location': 'resident-server', 'compute.background': true, 'compute.cpuMs': null, 'compute.memoryMb': null, 'compute.wallClockSec': null, 'storage.persistent': true, 'storage.quota': null, 'storage.itemMaxBytes': null, 'network.outbound': true, 'network.inbound': true, 'network.outboundConcurrency': null, 'network.subrequests': null, 'realtime.duplex': 'server-duplex', secrets: true, 'collab.crossDevice': 'realtime', 'integrations.external': 'realtime', 'trust.model': 'shared', 'artifact.maxBytes': null, 'render.host': 'csr', browser: false } },
  G6: { id: 'G6', title: '全能力一体常驻', capabilityProfile: { 'compute.location': 'resident-server', 'compute.background': true, 'compute.cpuMs': null, 'compute.memoryMb': null, 'compute.wallClockSec': null, 'storage.persistent': true, 'storage.quota': null, 'storage.itemMaxBytes': null, 'network.outbound': true, 'network.inbound': true, 'network.outboundConcurrency': null, 'network.subrequests': null, 'realtime.duplex': 'server-duplex', secrets: true, 'collab.crossDevice': 'realtime', 'integrations.external': 'realtime', 'trust.model': 'shared', 'artifact.maxBytes': null, 'render.host': 'ssr', browser: false } },
};

const ok = (v) => v === true;
const canOut = (c) => ok(c['network.outbound']);
const canIn = (c) => ok(c['network.inbound']);
const canBg = (c) => ok(c['compute.background']);
const canWs = (c) => ['client-websocket', 'client-sse', 'server-duplex'].includes(c['realtime.duplex']);
const server = (c) => ['request-server', 'resident-server', 'edge'].includes(c['compute.location']);

/** 适配器目录（端口 → 适配器）。只选绑定，不改 core。 */
export function selectAdapter(port, c) {
  const out = canOut(c), inbound = canIn(c), bg = canBg(c), ws = canWs(c), srv = server(c), secrets = ok(c.secrets);
  const pick = (name, available, fidelity, userVisibleChange = '', requires = []) => ({ port, adapter: available ? name : null, fidelity: available ? fidelity : 'deferred', userVisibleChange, requires, degraded: !available });
  switch (port) {
    case 'DocumentStore': return pick(out ? 'http-document-store' : 'local-collection', true, out ? 'exact' : 'local-equivalent', out ? '' : '本机集合/待同步', out ? ['network.outbound'] : ['storage.persistent']);
    case 'KeyValueStore': return pick(out ? 'http-key-value-store' : 'kv-collection', true, out ? 'exact' : 'local-equivalent', out ? '' : '本机缓存', out ? ['network.outbound'] : ['storage.persistent']);
    case 'BlobStore': return pick(out ? 'http-blob-store' : 'opfs', true, out ? 'exact' : 'local-equivalent', out ? '' : '本地文件/待同步', out ? ['network.outbound'] : ['storage.persistent']);
    case 'IdentityProvider': return pick(out ? 'http-identity-provider' : 'local-realm', true, out ? 'exact' : 'local-equivalent', out ? '' : '本机账户/同角色', out ? ['network.outbound'] : ['storage.persistent']);
    case 'PolicyDecisionPoint': return pick(srv && secrets ? 'server-policy' : 'local-policy', true, srv && secrets ? 'exact' : 'local-equivalent', srv && secrets ? '' : '本机策略求值（UX 级，不冒充分享安全）', srv ? ['secrets'] : ['storage.persistent']);
    case 'Notifier': return pick(out ? 'http-notifier' : 'outbox-notify', true, out ? 'exact' : 'deferred', out ? '' : '站内通知 + 待发队列', out ? ['network.outbound'] : []);
    case 'Clock': return pick('clock-shim', true, 'exact', '');
    case 'JobQueue': return pick(out && srv && bg ? 'http-job-queue' : 'local-job-queue', true, srv && bg ? 'exact' : 'deferred', srv && bg ? '' : '空闲/手动/打开补跑', srv && bg ? ['compute.background'] : []);
    case 'Scheduler': return pick(srv && (inbound || bg) ? 'external-scheduler' : 'on-open-catchup', true, srv && (inbound || bg) ? 'exact' : 'deferred', srv && (inbound || bg) ? '' : '打开时补算，错过补跑', srv ? ['network.inbound'] : []);
    case 'SearchIndex': return pick(out ? 'http-search-index' : 'local-index', true, out ? 'exact' : 'local-equivalent', out ? '' : '本地索引（精度/规模有限）', out ? ['network.outbound'] : []);
    case 'RealtimeChannel': return pick(ws ? (c['realtime.duplex'] === 'server-duplex' ? 'server-duplex' : 'client-websocket') : 'broadcast', true, ws ? 'exact' : 'approximately', ws ? '' : '广播 + 打开刷新 + 数据包', ws ? ['realtime.duplex'] : []);
    case 'RpcEndpoint': return pick(srv || out ? 'http-rpc' : 'in-process', true, srv || out ? 'exact' : 'local-equivalent', srv || out ? '' : '进程内合并', srv || out ? ['network.outbound'] : []);
    case 'AuditLog': return pick(out ? 'http-audit-log' : 'local-audit', true, out ? 'exact' : 'deferred', out ? '' : '本机审计，可导出合并', out ? ['network.outbound'] : []);
    case 'PaymentGateway': return pick(out ? 'http-payment-gateway' : 'ledger-pending-sync', true, out ? 'exact' : 'deferred', out ? '' : '本地记账 + 待同步指令（待同步角标）', out ? ['network.outbound'] : []);
    case 'MailGateway': return pick(out ? 'http-mail-gateway' : 'outbox-notify', true, out ? 'exact' : 'deferred', out ? '' : '站内通知 + 待发队列', out ? ['network.outbound'] : []);
    case 'BackupTransfer': return pick(out ? 'http-backup-transfer' : 'zip-data-package', true, out ? 'exact' : 'local-equivalent', out ? '' : 'zip 数据包导入导出', out ? ['network.outbound'] : []);
    default: return { port, adapter: null, fidelity: 'deferred', userVisibleChange: '', requires: [], degraded: true };
  }
}

function externalPorts(manifest) {
  const map = { 'http-request-response': 'RpcEndpoint', 'browser-duplex-client': 'RealtimeChannel', 'server-side': 'JobQueue' };
  return (manifest.externalServices || []).map((s) => ({ port: map[s.kind] || 'RpcEndpoint', service: s.name, kind: s.kind }));
}

/** 主投影：manifest + 目标画像 → 适配器清单 + composition root + 报告。 */
export function project({ manifest, useCases = [], target = TIER_PROFILES.G1, retainModules } = {}) {
  if (!manifest) throw new Error('project: manifest required');
  const caps = target.capabilityProfile || target;
  const tier = target.id || 'custom';
  const modules = manifest.modules || [];
  const selectedModules = retainModules ? modules.filter((m) => retainModules.includes(m.id)) : modules;
  const selectedUseCases = useCases.filter((u) => !retainModules || selectedModules.some((m) => m.useCases?.includes(u.id) || m.id === u.module));
  const moduleById = new Map(modules.map((m) => [m.id, m]));
  const ext = externalPorts(manifest);
  const adapterManifest = [];
  const functionTable = [];
  for (const uc of selectedUseCases) {
    const declaredPorts = Array.isArray(uc.uses) && uc.uses.length ? uc.uses.map((x) => typeof x === 'string' ? x.split(':')[0] : x.port || x.name) : ['DocumentStore', 'IdentityProvider', 'PolicyDecisionPoint'];
    const ports = [...new Set([...declaredPorts, ...ext.map((e) => e.port)])];
    const bindings = ports.map((port) => selectAdapter(port, caps));
    adapterManifest.push({ useCase: uc.id, module: uc.module || moduleById.get(uc.module)?.id, bindings });
    const degraded = bindings.some((b) => b.degraded);
    functionTable.push({
      useCase: uc.id, module: uc.module || '', ports: bindings.map((b) => ({ port: b.port, adapter: b.adapter, fidelity: b.fidelity, userVisibleChange: b.userVisibleChange })),
      fidelity: degraded ? 'deferred/local-equivalent' : 'exact', userVisibleChange: [...new Set(bindings.map((b) => b.userVisibleChange).filter(Boolean))].join('；') || '无（完整实现）', gap: bindings.some((b) => !b.adapter),
    });
  }
  const platformGaps = adapterManifest.flatMap((u) => u.bindings.filter((b) => !b.adapter).map((b) => ({ useCase: u.useCase, port: b.port, tier, message: '平台缺口：缺降级配方' })));
  const riskAdvisory = [];
  if (manifest.trustExpectation === 'device-owner' && tier !== 'G0') riskAdvisory.push('信任期望为本机，但目标档为共享在线：本机 local-policy 只算 UX 级，不冒充分享数据安全；可加 RLS/服务端策略。');
  if ((manifest.trustExpectation === 'shared' || manifest.trustExpectation === 'database-rls') && tier === 'G0') riskAdvisory.push('共享数据在 G0 本机运行：本机集合 + tenantId 分区 + 数据包交换；本机权限是 UX 级，不防设备所有者；如要共享数据安全可升级到 G1/L2 RLS 或 G3/G4 服务端。');
  if (ext.some((e) => e.kind === 'server-side') && !server(caps)) riskAdvisory.push('存在③类外部服务（入站 webhook/原生协议/常驻消费），当前目标档无服务端承载：已降级为后台队列/待同步；需真实入站/消费请选 G3/G4 或外置网关。');
  if (ext.some((e) => e.kind === 'browser-duplex-client') && !canWs(caps)) riskAdvisory.push('②类浏览器长连接客户端在无 realtime.duplex 的档不可用：改轮询/打开刷新/数据包。');
  if (!ok(caps.secrets) && ext.length) riskAdvisory.push('目标档 secrets=false：凭据若进静态包只出运行环境风险告知（不阻断）；升级选项：短时用户令牌、OIDC+PKCE、代理函数、列加密、allowlist、换 L2 RLS 库。');
  if (caps['network.outbound'] === null) riskAdvisory.push('目标画像 network.outbound 未实测（null）：HTTP 适配器保守按不可用处理，待 profile-probe 探针回填后重投影。');
  if (tier === 'G3' && caps['network.outbound'] === null) riskAdvisory.push('热铁盒出站 HTTP/并发/CPU/内存/超时待 profile-probe 实测；当前不猜，保守降级。');
  const compositionRoot = [
    '// GENERATED by platform/delivery/I01_build/tools/project.mjs — composition root only; core is untouched.',
    `export const profile = ${JSON.stringify({ tier, capabilityProfile: caps })};`,
    `export const adapterManifest = ${JSON.stringify(adapterManifest)};`,
    'export function createCompositionRoot(adapters = {}) {',
    '  const bindings = {};',
    '  for (const item of adapterManifest) for (const b of item.bindings) bindings[`${item.useCase}:${b.port}`] = adapters[b.adapter] ?? null;',
    '  return { bindings, port(useCase, name) { const a = bindings[`${useCase}:${name}`]; if (!a) throw new Error(`missing adapter ${useCase}:${name}`); return a; } };',
    '}',
    '',
  ].join('\n');
  const report = {
    tier, title: target.title || tier, generatedAt: 'deterministic-no-timestamp',
    totals: { modules: selectedModules.length, useCases: functionTable.length, platformGaps: platformGaps.length, degraded: functionTable.filter((r) => r.fidelity !== 'exact').length },
    trimmed: retainModules ? modules.filter((m) => !selectedModules.some((s) => s.id === m.id)).map((m) => m.id) : [],
    functionTable, riskAdvisory, platformGaps,
    coreModified: false,
  };
  return { profile: { tier, capabilityProfile: caps }, adapterManifest, compositionRoot, report, coreModified: false };
}

export function reportMarkdown(result) {
  const r = result.report;
  const lines = [`# Projection 报告（${r.tier} · ${r.title}）`, '', `- 模块 ${r.totals.modules} / 用例 ${r.totals.useCases} / 降级 ${r.totals.degraded} / 平台缺口 ${r.totals.platformGaps}`, '- core 修改：false（平台只生成 composition root）', '', '## 功能 × 档位实现表', '', '| 用例 | 端口 → 适配器（保真度） | 用户可见变化 |', '|---|---|---|'];
  for (const row of r.functionTable) lines.push(`| ${row.useCase} | ${row.ports.map((p) => `${p.port}→${p.adapter}(${p.fidelity})`).join('<br>')} | ${row.userVisibleChange} |`);
  lines.push('', '## 运行环境风险告知', '', r.riskAdvisory.length ? r.riskAdvisory.map((x) => `- ${x}`).join('\n') : '- 无');
  lines.push('', '## 平台缺口', '', r.platformGaps.length ? r.platformGaps.map((x) => `- ${x.useCase} / ${x.port}: ${x.message}`).join('\n') : '- 无');
  return lines.join('\n');
}

export function digestDirectory(dir) {
  const h = crypto.createHash('sha256');
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { if (e.name === 'node_modules') continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(mjs|js|ts|vue|jsx|tsx)$/.test(e.name)) { h.update(path.relative(dir, p)); h.update(fs.readFileSync(p)); } } };
  if (fs.existsSync(dir)) walk(dir);
  return h.digest('hex');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const arg = process.argv[2];
  if (!arg) { console.error('用法: node project.mjs <manifest.json> [--tier=G1] [--md]'); process.exit(2); }
  const manifest = JSON.parse(fs.readFileSync(path.resolve(arg), 'utf8'));
  const tier = (process.argv.find((a) => a.startsWith('--tier=')) || '--tier=G1').split('=')[1];
  const useCases = (manifest.useCases || []).map((u) => ({ id: u.id, module: u.module, uses: u.uses }));
  const result = project({ manifest, useCases, target: TIER_PROFILES[tier] || TIER_PROFILES.G1 });
  process.stdout.write(process.argv.includes('--md') ? reportMarkdown(result) : JSON.stringify(result.report, null, 2) + '\n');
}
