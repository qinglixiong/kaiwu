#!/usr/bin/env node
// S72 project：manifest（只写业务意图）+ Capability Profile → 端口绑定表 + composition root + 报告
// 不重写业务代码、默认不裁任何模块/用例；空适配器格才记平台缺口。unknown 能力不判 compatible。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { capabilityState, evaluateCompatibility, resolveCapability } from './adapter-conformance.mjs';

export { capabilityState, evaluateCompatibility, resolveCapability };

export const TIER_PROFILES = {
  G0: { id: 'G0', title: '纯静态本机', capabilityProfile: { 'compute.location': 'client', 'compute.background': false, 'compute.cpuMs': null, 'compute.memoryMb': null, 'compute.wallClockSec': null, 'storage.persistent': true, 'storage.quota': null, 'storage.itemMaxBytes': null, 'network.outbound': false, 'network.inbound': false, 'network.outboundConcurrency': null, 'network.subrequests': null, 'realtime.duplex': 'none', secrets: false, 'collab.crossDevice': 'package', 'integrations.external': 'deferred', 'trust.model': 'device-owner', 'artifact.maxBytes': null, 'render.host': 'csr', browser: true } },
  G1: { id: 'G1', title: '纯静态 + 外部①类 HTTP 服务', capabilityProfile: { 'compute.location': 'client', 'compute.background': false, 'compute.cpuMs': null, 'compute.memoryMb': null, 'compute.wallClockSec': null, 'storage.persistent': true, 'storage.quota': null, 'storage.itemMaxBytes': null, 'network.outbound': true, 'network.inbound': false, 'network.outboundConcurrency': null, 'network.subrequests': null, 'realtime.duplex': 'client-websocket', secrets: false, 'collab.crossDevice': 'eventual', 'integrations.external': 'realtime', 'trust.model': 'shared', 'artifact.maxBytes': null, 'render.host': 'csr', browser: true } },
  G3: { id: 'G3', title: '热铁盒式云函数（请求级）', capabilityProfile: { 'compute.location': 'request-server', 'compute.background': null, 'compute.cpuMs': null, 'compute.memoryMb': null, 'compute.wallClockSec': null, 'storage.persistent': false, 'storage.quota': null, 'storage.itemMaxBytes': null, 'network.outbound': null, 'network.inbound': true, 'network.outboundConcurrency': null, 'network.subrequests': null, 'realtime.duplex': 'server-duplex', secrets: true, 'collab.crossDevice': 'eventual', 'integrations.external': 'realtime', 'trust.model': 'shared', 'artifact.maxBytes': null, 'render.host': 'csr', browser: false } },
  G4: { id: 'G4', title: '常驻云原生', capabilityProfile: { 'compute.location': 'resident-server', 'compute.background': true, 'compute.cpuMs': null, 'compute.memoryMb': null, 'compute.wallClockSec': null, 'storage.persistent': true, 'storage.quota': null, 'storage.itemMaxBytes': null, 'network.outbound': true, 'network.inbound': true, 'network.outboundConcurrency': null, 'network.subrequests': null, 'realtime.duplex': 'server-duplex', secrets: true, 'collab.crossDevice': 'realtime', 'integrations.external': 'realtime', 'trust.model': 'shared', 'artifact.maxBytes': null, 'render.host': 'csr', browser: false } },
  G6: { id: 'G6', title: '全能力一体常驻', capabilityProfile: { 'compute.location': 'resident-server', 'compute.background': true, 'compute.cpuMs': null, 'compute.memoryMb': null, 'compute.wallClockSec': null, 'storage.persistent': true, 'storage.quota': null, 'storage.itemMaxBytes': null, 'network.outbound': true, 'network.inbound': true, 'network.outboundConcurrency': null, 'network.subrequests': null, 'realtime.duplex': 'server-duplex', secrets: true, 'collab.crossDevice': 'realtime', 'integrations.external': 'realtime', 'trust.model': 'shared', 'artifact.maxBytes': null, 'render.host': 'ssr', browser: false } },
};

export const FIDELITY_RANK = { exact: 0, 'local-equivalent': 1, approximated: 2, deferred: 3 };
export const worstFidelity = (list) => (list || []).reduce((worst, x) => (FIDELITY_RANK[x] ?? 3) > (FIDELITY_RANK[worst] ?? 0) ? x : worst, 'exact');

const ok = (v) => capabilityState(v) === true;
const canOut = (c) => ok(c['network.outbound']);
const server = (c) => ['request-server', 'resident-server', 'edge'].includes(c['compute.location']);
const httpRequires = { outboundHttp: true };
const httpComp = (c) => evaluateCompatibility(httpRequires, c);

/** 适配器目录（端口 → 适配器）。HTTP 请求-响应类 tier-independent，仅要求 outboundHttp；未命中走本地/延迟配方，不裁功能。 */
export function selectAdapter(port, c) {
  const out = canOut(c), inbound = ok(c['network.inbound']);
  const bg = ok(c['compute.background']), ws = ['client-websocket', 'client-sse', 'server-duplex'].includes(c['realtime.duplex']);
  const srv = server(c), secrets = ok(c.secrets);
  const compat = httpComp(c);
  const pick = (name, available, fidelity, userVisibleChange = '', requires = {}, extra = {}) => ({
    port,
    adapter: available ? name : null,
    fidelity: available ? fidelity : 'deferred',
    userVisibleChange,
    requires: available ? requires : {},
    compatibility: available ? evaluateCompatibility(requires, c).compatibility : compat.compatibility,
    unknowns: available ? evaluateCompatibility(requires, c).unknowns : compat.unknowns,
    degraded: available ? fidelity !== 'exact' : true,
    tierIndependent: available ? !!extra.tierIndependent : false,
    ...(available ? {} : { unresolvedHttp: { adapter: name, requires: httpRequires, tierIndependent: true, ...compat } }),
    ...extra,
  });
  const httpOr = (httpName, localName, localFidelity, localChange, extra = {}) => out
    ? pick(httpName, true, 'exact', '', httpRequires, { tierIndependent: true, ...extra })
    : pick(localName, true, localFidelity, localChange, {}, { recipe: localName, ...extra });
  switch (port) {
    case 'DocumentStore': return httpOr('http-document-store', 'local-collection', 'local-equivalent', '本机集合/待同步');
    case 'KeyValueStore': return httpOr('http-key-value-store', 'kv-collection', 'local-equivalent', '本机缓存');
    case 'BlobStore': return httpOr('http-blob-store', 'opfs', 'local-equivalent', '本地文件/待同步');
    case 'IdentityProvider': return httpOr('http-identity-provider', 'local-realm', 'local-equivalent', '本机账户/同角色');
    case 'PolicyDecisionPoint': return srv && secrets
      ? pick('server-policy', true, 'exact', '', { secrets: true })
      : pick('local-policy', true, 'local-equivalent', '本机策略求值（UX 级，不冒充分享安全）');
    case 'Notifier': return httpOr('http-notifier', 'outbox-notify', 'deferred', '站内通知 + 待发队列');
    case 'Clock': return pick('clock-shim', true, 'exact', '');
    case 'JobQueue': return out && srv && bg
      ? pick('http-job-queue', true, 'exact', '', httpRequires, { tierIndependent: true })
      : pick('local-job-queue', true, 'deferred', '空闲/手动/打开补跑', {}, { recipe: 'local-job-queue', unresolvedHttp: bg && srv ? httpComp(c) : undefined });
    case 'Scheduler': return srv && bg
      ? pick('external-scheduler', true, 'exact', '', { background: true })
      : pick('on-open-catchup', true, 'deferred', '打开时补算，错过补跑', {}, { recipe: 'on-open-catchup', unresolvedBackground: evaluateCompatibility({ background: true }, c) });
    case 'SearchIndex': return httpOr('http-search-index', 'local-index', 'approximated', '本地索引（精度/规模有限）');
    case 'RealtimeChannel': return ws
      ? pick(c['realtime.duplex'] === 'server-duplex' ? 'server-duplex' : 'client-websocket', true, 'exact', '', { websocket: true })
      : pick('broadcast', true, 'approximated', '广播 + 打开刷新 + 数据包');
    case 'RpcEndpoint': return httpOr('http-rpc', 'in-process', 'local-equivalent', '进程内合并/等待出站实测');
    case 'AuditLog': return httpOr('http-audit-log', 'local-audit', 'deferred', '本机审计，可导出合并');
    case 'PaymentGateway': return httpOr('http-payment-gateway', 'ledger-pending-sync', 'deferred', '本地记账 + 待同步指令（待同步角标）');
    case 'MailGateway': return httpOr('http-mail-gateway', 'outbox-notify', 'deferred', '站内通知 + 待发队列');
    case 'BackupTransfer': return httpOr('http-backup-transfer', 'zip-data-package', 'local-equivalent', 'zip 数据包导入导出');
    default: return { port, adapter: null, fidelity: 'deferred', userVisibleChange: '缺降级配方（功能保留，记平台缺口）', requires: {}, compatibility: 'incompatible', unknowns: [], incompatibles: [], degraded: true, tierIndependent: false };
  }
}

const PORT_FROM_SERVICE = { 'http-request-response': 'RpcEndpoint', 'browser-duplex-client': 'RealtimeChannel', 'server-side': 'JobQueue' };
const serviceRequires = (kind) => kind === 'http-request-response' ? { outboundHttp: true }
  : kind === 'browser-duplex-client' ? { websocket: true }
    : { background: true, inboundHttp: true };

/** 外部服务逻辑名 → 绑定（①类 tier-independent 仅要求 outboundHttp；不被档位名字绑死）。 */
export function externalServiceBinding(service, c) {
  const requires = serviceRequires(service.kind);
  const compat = evaluateCompatibility(requires, c);
  const tierIndependent = service.kind === 'http-request-response';
  const fallback = service.kind === 'http-request-response' ? { adapter: 'outbox-http-pending', recipe: 'outbox-deferred-http', userVisibleChange: '外部 HTTP 请求-响应待出站实测后补做（待同步角标）' }
    : service.kind === 'browser-duplex-client' ? { adapter: 'broadcast-refresh', recipe: 'broadcast', userVisibleChange: '广播 + 打开刷新 + 数据包' }
      : { adapter: 'outbox-tick', recipe: 'outbox-tick', userVisibleChange: 'outbox + /tick 外部触发' };
  const chosen = compat.compatibility === 'compatible'
    ? { adapter: tierIndependent ? 'http-request-response-client' : service.kind === 'browser-duplex-client' ? 'websocket-client' : 'server-side-worker', recipe: 'direct', fidelity: 'exact', userVisibleChange: '' }
    : { ...fallback, fidelity: 'deferred', degraded: true };
  return {
    port: PORT_FROM_SERVICE[service.kind] || 'RpcEndpoint',
    portType: PORT_FROM_SERVICE[service.kind] || 'RpcEndpoint',
    instance: service.name,
    logicalName: `external:${service.name}`,
    service: service.name,
    configKey: service.configKey,
    kind: service.kind,
    path: tierIndependent ? 'static + function + external-http-data' : 'static + function + external',
    tierIndependent,
    requires,
    compatibility: compat.compatibility,
    unknowns: compat.unknowns,
    incompatibles: compat.incompatibles,
    ...chosen,
    degraded: chosen.fidelity !== 'exact',
    deferral: compat.compatibility !== 'compatible' ? { enabled: true, outbox: 'outbox', idempotencyKey: `stable:${service.configKey}`, syncState: 'pending' } : null,
    platformGap: false,
  };
}

const parseUse = (u) => typeof u === 'string'
  ? (u.includes(':') ? { portType: u.split(':')[0], instance: u.split(':').slice(1).join(':') } : { portType: u, instance: u })
  : { portType: u.port || u.type || 'RpcEndpoint', instance: u.name || u.instance || u.port || 'default' };

const deferralFor = (b) => b.degraded || b.fidelity === 'deferred'
  ? { enabled: true, outbox: 'outbox', idempotencyKey: 'stable:idempotency-key', syncState: 'pending' }
  : null;

/** 主投影：manifest + 目标画像 → 端口绑定表 + composition root + 报告。 */
export function project({ manifest, useCases = [], target = TIER_PROFILES.G1, retainModules } = {}) {
  if (!manifest) throw new Error('project: manifest required');
  const caps = target.capabilityProfile || target;
  const tier = target.id || 'custom';
  const modules = manifest.modules || [];
  const selectedModules = retainModules ? modules.filter((m) => retainModules.includes(m.id)) : modules;
  const selectedUseCases = useCases.filter((u) => !retainModules || selectedModules.some((m) => m.useCases?.includes(u.id) || m.id === u.module));
  const moduleById = new Map(modules.map((m) => [m.id, m]));
  const extServices = manifest.externalServices || [];
  const extBindings = extServices.map((s) => externalServiceBinding(s, caps));
  const adapterManifest = [], functionTable = [], portMap = new Map();
  for (const uc of selectedUseCases) {
    const declared = Array.isArray(uc.uses) && uc.uses.length ? uc.uses.map(parseUse) : [{ portType: 'DocumentStore', instance: 'default' }];
    const bindings = declared.map(({ portType, instance }) => {
      const b = { instance, logicalName: `${portType}:${instance}`, ...selectAdapter(portType, caps) };
      b.recipe = b.recipe || b.adapter;
      b.path = b.tierIndependent ? 'static + function + external-http-data'
        : b.adapter && /^http-/.test(b.adapter) ? 'function + external-http-data'
          : b.adapter ? (server(caps) ? 'static + function + local-outbox' : 'static + local') : '平台缺口（无绑定）';
      b.deferral = deferralFor(b);
      b.platformGap = !b.adapter;
      return b;
    });
    const all = [...bindings, ...extBindings];
    adapterManifest.push({ useCase: uc.id, module: uc.module || moduleById.get(uc.module)?.id, bindings: all.map((b) => ({ port: b.instance, adapter: b.adapter, fidelity: b.fidelity, compatibility: b.compatibility, tierIndependent: !!b.tierIndependent })) });
    const worst = worstFidelity(all.map((b) => b.fidelity));
    const gap = all.some((b) => b.platformGap);
    functionTable.push({
      useCase: uc.id, module: uc.module || '', tier,
      ports: all.map((b) => ({ port: b.portType || b.port, instance: b.instance, adapter: b.adapter, fidelity: b.fidelity, compatibility: b.compatibility, tierIndependent: !!b.tierIndependent, userVisibleChange: b.userVisibleChange })),
      fidelity: worst,
      userVisibleChange: [...new Set(all.map((b) => b.userVisibleChange).filter(Boolean))].join('；') || '无（完整实现）',
      retained: true, gap,
    });
    for (const b of all) {
      const key = b.logicalName;
      const prev = portMap.get(key);
      portMap.set(key, prev ? { ...b, useCases: [...new Set([...prev.useCases, uc.id])] } : { ...b, useCases: [uc.id] });
    }
  }
  for (const b of extBindings) if (!portMap.has(b.logicalName)) portMap.set(b.logicalName, { ...b, useCases: [] });
  const portBindings = [...portMap.values()];
  const platformGaps = portBindings.filter((b) => b.platformGap).map((b) => ({
    port: b.instance, portType: b.portType, tier, useCases: b.useCases, owner: 'platform', projectAction: 'none', retained: true,
    message: `平台缺口：缺降级配方（端口 ${b.instance} 在档位 ${tier}）`,
  }));
  const { riskAdvisory, riskAdvisories } = buildRiskAdvisories({ manifest, caps, tier, extBindings, portBindings });
  const deferralExecutor = { enabled: portBindings.some((b) => b.deferral?.enabled), outbox: 'outbox', idempotencyKey: 'stable:idempotency-key', drainOn: ['online', 'tick', 'data-package-import'] };
  const statusComponent = { type: 'pending-sync-offline', label: '待同步/离线', dataAsOf: true, pendingCount: true };
  const compositionRootBindings = {
    generatedBy: 'platform/delivery/I01_build/tools/project.mjs',
    target: tier, coreModified: false, bindings: portBindings, deferralExecutor, statusComponent,
  };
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
    totals: { modules: selectedModules.length, useCases: functionTable.length, platformGaps: platformGaps.length, degraded: functionTable.filter((r) => r.fidelity !== 'exact').length, unknownCompatibilities: portBindings.filter((b) => b.compatibility === 'unknown').length },
    trimmed: retainModules ? modules.filter((m) => !selectedModules.some((s) => s.id === m.id)).map((m) => m.id) : [],
    portBindings, functionTable, riskAdvisory, riskAdvisories, platformGaps,
    compositionRootBindings, deferralExecutor, statusComponent,
    blocking: false, coreModified: false,
  };
  return { profile: { tier, capabilityProfile: caps }, adapterManifest, portBindings, compositionRoot, compositionRootBindings, report, coreModified: false };
}

function buildRiskAdvisories({ manifest, caps, tier, extBindings, portBindings }) {
  const riskAdvisory = [], riskAdvisories = [];
  const add = (id, location, capability, consequence, advice, options) => {
    riskAdvisories.push({ id, location, capability, consequence, advice, options, blocking: false });
    riskAdvisory.push(`${location}：${capability}；${consequence}；${advice}；可选做法：${options.join(' / ')}`);
  };
  const unknowns = portBindings.filter((b) => b.compatibility === 'unknown');
  if (unknowns.length) {
    const aliasToProfile = { outboundHttp: 'network.outbound', inboundHttp: 'network.inbound', background: 'compute.background', persistentFs: 'storage.persistent' };
    const keys = [...new Set(unknowns.flatMap((b) => b.unknowns))];
    const profileKeys = keys.map((k) => aliasToProfile[k] || k).join(' / ');
    const keysText = unknowns.map((b) => b.logicalName).join('、');
    add('RISK-UNKNOWN-CAPABILITY', `目标画像 capabilityProfile['${profileKeys}']=null（别名 ${keys.join('、')}，未实测，涉及 ${keysText}）`,
      `unknown 能力不判 compatible：HTTP 请求-响应类仅要求 outboundHttp，未核实前不可声称外部可直连`,
      `若误当 true 将把未实测能力判为可用，导致函数请求失败或业务中断；若服务端令牌泄漏进静态包，可被全库读写或盗刷费用`,
      '仅限可信环境（本机/内网/受控终端）；当前按本地等价/延迟实现保留全部功能，待 profile-probe 实测回填后重投影',
      ['profile-probe 实测回填 unknown 项', '服务端代理/鉴权网关', '换 L2 RLS 库 + 每用户令牌', '仅公开只读数据']);
  }
  if (extBindings.length) {
    const locs = extBindings.map((s) => `${s.configKey}（${s.service}，${s.tierIndependent ? '函数运行期注入/静态公开配置' : '服务端注入'}）`).join('、');
    const capsText = extBindings.map((s) => `调用 ${s.service} 的 HTTP 请求-响应接口${/支付|pay/i.test(s.service) ? '（含扣款/退款）' : '（读写/查询外部数据）'}`).join('；');
    add('RISK-CREDENTIAL-EXPOSURE', locs, capsText,
      '凭据泄露可导致数据被改或删除、费用被盗刷、接口被滥用或用户隐私泄露',
      '仅限可信环境；服务端密钥优先在函数运行期注入，不进静态包/仓库/日志；风险告知不阻断构建或部署',
      ['加服务端代理/鉴权网关', '换云函数档（服务端持有密钥）', '换 RLS 库（每用户短时令牌）', '仅公开只读数据']);
  }
  if (unknowns.some((b) => b.unknowns.includes('background') || b.unknowns.includes('cronTrigger'))) {
    add('RISK-UNKNOWN-SCHEDULER', `目标画像 capabilityProfile['compute.background']/cronTrigger=null（未实测）`,
      '后台定时能力未核实，不可判 compatible', '若误判可用会导致定时/长任务在请求结束后丢失',
      '已降级为 on-open-catchup / local-job-queue / outbox + /tick，功能与入口保留',
      ['profile-probe 实测回填', '外置 cron 触发 /tick', '保持延迟实现']);
  }
  if (manifest.trustExpectation === 'device-owner' && tier !== 'G0') riskAdvisory.push('信任期望为本机，但目标档为共享在线：本机 local-policy 只算 UX 级，不冒充分享数据安全；可加 RLS/服务端策略。');
  if ((manifest.trustExpectation === 'shared' || manifest.trustExpectation === 'database-rls') && tier === 'G0') riskAdvisory.push('共享数据在 G0 本机运行：本机集合 + tenantId 分区 + 数据包交换；本机权限是 UX 级，不防设备所有者；如要共享数据安全可升级到 G1/L2 RLS 或 G3/G4 服务端。');
  if (extBindings.some((e) => e.kind === 'server-side') && !server(caps)) riskAdvisory.push('存在③类外部服务（入站 webhook/原生协议/常驻消费），当前目标档无服务端承载：已降级为后台队列/待同步；需真实入站/消费请选 G3/G4 或外置网关。');
  if (extBindings.some((e) => e.kind === 'browser-duplex-client') && !['client-websocket', 'client-sse', 'server-duplex'].includes(caps['realtime.duplex'])) riskAdvisory.push('②类浏览器长连接客户端在无 realtime.duplex 的档不可用：改轮询/打开刷新/数据包。');
  if (!ok(caps.secrets) && extBindings.length) riskAdvisory.push('目标档 secrets=false：凭据若进静态包只出运行环境风险告知（不阻断）；升级选项：短时用户令牌、OIDC+PKCE、代理函数、列加密、allowlist、换 L2 RLS 库。');
  if (capabilityState(caps['network.outbound']) === 'unknown') riskAdvisory.push('目标画像 network.outbound 未实测（null）：HTTP 适配器保守按不可用处理，待 profile-probe 探针回填后重投影。');
  if (tier === 'G3' && capabilityState(caps['network.outbound']) === 'unknown') riskAdvisory.push('热铁盒出站 HTTP/并发/CPU/内存/超时待 profile-probe 实测；当前不猜，保守降级。');
  return { riskAdvisory, riskAdvisories };
}

export function reportMarkdown(result) {
  const r = result.report;
  const lines = [`# Projection 报告（${r.tier} · ${r.title}）`, '', `- 模块 ${r.totals.modules} / 用例 ${r.totals.useCases} / 降级 ${r.totals.degraded} / unknown 能力 ${r.totals.unknownCompatibilities} / 平台缺口 ${r.totals.platformGaps}`, '- core 修改：false（平台只生成 composition root）；风险告知不阻断', '',
    '## 端口实例 → 适配器绑定表', '', '| 实例 | 路径 | tier-independent | 依赖能力 / 兼容判定 | 适配器（配方） | 保真度 | 用户可见变化 |', '|---|---|---|---|---|---|---|'];
  for (const b of r.portBindings) lines.push(`| ${b.instance} | ${b.path} | ${b.tierIndependent ? '是' : '否'} | ${JSON.stringify(b.requires)} / ${b.compatibility} | ${b.adapter || '平台缺口'} | ${b.fidelity} | ${b.userVisibleChange || '无'} |`);
  lines.push('', '## 功能 × 档位实现表', '', '| 用例 | 端口 → 适配器（保真度） | 综合保真度 | 用户可见变化 |', '|---|---|---|---|');
  for (const row of r.functionTable) lines.push(`| ${row.useCase} | ${row.ports.map((p) => `${p.instance}(${p.port})→${p.adapter}(${p.fidelity})`).join('<br>')} | ${row.fidelity} | ${row.userVisibleChange} |`);
  lines.push('', '## 运行环境风险告知（不阻断）', '');
  for (const a of r.riskAdvisories) lines.push(`- **${a.id}** 位置：${a.location}；可做操作：${a.capability}；后果：${a.consequence}；使用建议：${a.advice}；可选做法：${a.options.join(' / ')}`);
  for (const s of r.riskAdvisory.filter((x) => !r.riskAdvisories.some((a) => x.startsWith(a.location)))) lines.push(`- ${s}`);
  lines.push('', '## 平台缺口', '', r.platformGaps.length ? r.platformGaps.map((x) => `- ${x.port} / ${x.tier}: ${x.message}（${x.owner}，项目无需改码）`).join('\n') : '- 无');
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
  if (!arg) { console.error('用法: node project.mjs <manifest.json> [--tier=G1|--profile=<target.json>] [--use-cases=<use-cases.json>] [--md]'); process.exit(2); }
  const manifest = JSON.parse(fs.readFileSync(path.resolve(arg), 'utf8'));
  const tierArg = process.argv.find((a) => a.startsWith('--tier='));
  const profileArg = process.argv.find((a) => a.startsWith('--profile='));
  const useCasesArg = process.argv.find((a) => a.startsWith('--use-cases='));
  const target = profileArg ? JSON.parse(fs.readFileSync(path.resolve(profileArg.slice('--profile='.length)), 'utf8'))
    : TIER_PROFILES[(tierArg || '--tier=G1').split('=')[1]] || TIER_PROFILES.G1;
  const useCases = useCasesArg ? JSON.parse(fs.readFileSync(path.resolve(useCasesArg.slice('--use-cases='.length)), 'utf8'))
    : (manifest.useCases || []).map((u) => ({ id: u.id, module: u.module, uses: u.uses }));
  const result = project({ manifest, useCases, target });
  process.stdout.write(process.argv.includes('--md') ? reportMarkdown(result) : JSON.stringify(result.report, null, 2) + '\n');
}
