#!/usr/bin/env node
// R-DEP-01 部署特性矩阵单一真源校验（schema kaiwu.deploy-matrix/2，三段口径）
// 真源：platform/governance/J02_docs/部署特性矩阵.json
// 口径：拓扑轴（5 种）× 载体 provides（6 种）只声明宿主给什么；适配器是实例模板（id/port/kind/engine/requires/tags/limits/contractTest/status）；
//       兼容性不写死 kind→requiredAdapters 绑定，由本门禁按两条规则链计算并与矩阵对账：
//       ① instanceCompatibility：实例 requires ⊆ 载体 provides（compatible | incompatible | unknown，unknown 不猜）；
//       ② combinationRules：跨端口组合规则数组，按 selection + topology 求值；matrix.ruleChecks 提供正负样例逐条对账。
// 校验：
//  1) schema / 顶层字段 / 日期格式 / truthSources 存在；
//  2) hostingForms 六种（与 deployment.mjs 的 DEPLOYMENT_KINDS 一致）provides 形状、来源、limits、tests；
//  3) topologies 五种（client-only/function/edge-function/full-integrated/full-separated）hasServer/serverKind/frontendPairing 与口径一致；
//  4) adapters 实例模板形状：port 封闭、kind 按 port 合法、engine/tags/requires/limits/contractTest/status；
//     store kind=primary 覆盖 E04 index 导出的全部适配器模块，auth 覆盖 F04 index 导出的认证模块，mail/objectStorage/event 必填 id 在位；
//  5) compatibility.instanceCompatibility 覆盖全部 (form, adapter) 组合且 verdict 必须等于规则计算结果；
//     compatibility.combinationRules 形状合法、引用闭合、规则不被空置（每条规则至少在一个 ruleCheck 的 expectViolations 中被断言）；
//     compatibility.ruleChecks 逐条由规则引擎计算并与 expectViolations 一致；
//  6) features 九项齐全，status 只能是 verified（挂真实测试）或 planned（写未验证说明）。
// 用法：node governance/J03_rules/门禁/检查部署特性矩阵.mjs [--self-test]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PLATFORM_ROOT = path.resolve(here, '../../../../..');
export const REPO_ROOT = path.resolve(PLATFORM_ROOT, '..');

export const MATRIX_REL = 'platform/governance/J02_docs/部署特性矩阵.json';
export const MATRIX_SCHEMA = 'kaiwu.deploy-matrix/2';
export const FEATURE_IDS = Object.freeze([
  'idempotency', 'optimisticLock', 'transaction', 'audit', 'dataScope',
  'relations', 'migration', 'tokenGovernance', 'mfa',
]);
export const ADAPTER_STATUS = new Set(['verified', 'planned', 'unknown']);
export const FEATURE_STATUS = new Set(['verified', 'planned']);
export const VERDICTS = new Set(['compatible', 'incompatible', 'unknown']);
export const PROCESS_MODELS = new Set(['always-on', 'request-scoped', 'none']);
export const PROVIDES_BOOL_KEYS = Object.freeze([
  'persistentFs', 'outboundHttp', 'outboundTcp', 'websocket', 'cronTrigger',
  'npmDeps', 'browser', 'platformApi', 'nodeSqlite',
]);
export const PROVIDES_STRING_KEYS = Object.freeze(['runtimeNode', 'staticAssets', 'envInjection']);
export const CORE_PORTS = Object.freeze(['store', 'auth', 'mail', 'objectStorage', 'event']);
export const MAIL_REQUIRED_IDS = Object.freeze(['http', 'smtp']);
export const OBJECT_STORE_REQUIRED_IDS = Object.freeze(['memory', 'fs', 's3']);
export const EVENT_REQUIRED_IDS = Object.freeze(['outbox', 'event-store']);

export const TOPOLOGY_IDS = Object.freeze([
  'client-only', 'function', 'edge-function', 'full-integrated', 'full-separated',
]);
/** 拓扑轴口径（与 D08 deployment.md / HOST C05 TOPOLOGY_PROFILES 一致）。 */
export const TOPOLOGY_EXPECTED = Object.freeze({
  'client-only': Object.freeze({ hasServer: false, serverKind: 'none', frontendPairing: 'none' }),
  function: Object.freeze({ hasServer: true, serverKind: 'request-scoped', frontendPairing: 'separate' }),
  'edge-function': Object.freeze({ hasServer: true, serverKind: 'request-scoped', frontendPairing: 'separate' }),
  'full-integrated': Object.freeze({ hasServer: true, serverKind: 'always-on', frontendPairing: 'same-origin' }),
  'full-separated': Object.freeze({ hasServer: true, serverKind: 'always-on', frontendPairing: 'separate' }),
});
export const SERVER_KINDS = new Set(['none', 'request-scoped', 'always-on']);
export const FRONTEND_PAIRINGS = new Set(['none', 'same-origin', 'separate']);
export const KINDS_BY_PORT = Object.freeze({
  store: Object.freeze(['primary', 'cache', 'search', 'event', 'archive', 'replica']),
  auth: Object.freeze(['identity-provider']),
  mail: Object.freeze(['notifier']),
  objectStorage: Object.freeze(['object']),
  event: Object.freeze(['event']),
});

const TOP_KEYS = new Set(['schema', 'updated', 'description', 'truthSources', 'hostingForms', 'topologies', 'adapters', 'compatibility', 'features']);
const COMPAT_KEYS = new Set(['description', 'instanceCompatibility', 'combinationRules', 'ruleChecks']);
const RULE_KEYS = new Set(['id', 'label', 'appliesWhen', 'requiresSelection']);
const APPLIES_KEYS = new Set(['topologyWhere', 'selectionHas']);
const SELECTOR_KEYS = new Set(['port', 'kind', 'engine', 'tagsAny', 'tagsAll', 'requiresBrowser']);
const REQUIREMENT_KEYS = new Set(['port', 'kind', 'engine', 'tagsAny', 'tagsAll', 'requiresBrowser', 'min']);
const E04_HELPER_MODULES = new Set(['index.mjs', 'list.mjs', 'versioning.mjs', 'outbox-store.mjs', 'sql-helpers.mjs', 'capabilities.mjs']);
const F04_HELPER_MODULES = new Set(['index.mjs', 'policy.mjs', 'service.mjs', 'memory-helpers.mjs', 'betterauth-helpers.mjs', 'kv-store.mjs', 'mfa.mjs', 'tokens.mjs', 'providers.mjs', 'session-transport.mjs']);

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTestPath = (p) => typeof p === 'string' && /\.test\.mjs$/.test(p);
const isBoolOrUnknown = (v) => typeof v === 'boolean' || v === 'unknown';

/** 解析某层 index.mjs 的 `export … from './x.mjs'`，返回被导出的模块文件名（去重、去 helper）。 */
export function collectIndexModules(indexText, helpers) {
  const out = new Set();
  const re = /export\s*\{[^}]*\}\s*from\s*['"]\.\/([^'"]+\.mjs)['"]/g;
  let m;
  while ((m = re.exec(indexText)) !== null) {
    if (!helpers.has(m[1])) out.add(m[1]);
  }
  return [...out].sort();
}

/** 读取真实仓库事实：部署形态名单/标签 + E04/F04 适配器模块清单 + 拓扑口径。 */
export async function loadRepoFacts(repoRoot = REPO_ROOT) {
  const deploymentPath = path.join(repoRoot, 'platform/host/C05_composition_root/src/deployment.mjs');
  const mod = await import(pathToFileURL(deploymentPath).href);
  const kinds = [...mod.DEPLOYMENT_KINDS];
  const labels = {};
  for (const k of kinds) labels[k] = mod.DEPLOYMENT_PROFILES[k].label;
  const dataIndexPath = path.join(repoRoot, 'platform/data/E04_persistence/src/index.mjs');
  const authIndexPath = path.join(repoRoot, 'platform/iam/F04_auth/src/index.mjs');
  const dataModules = collectIndexModules(fs.readFileSync(dataIndexPath, 'utf8'), E04_HELPER_MODULES)
    .map((f) => `platform/data/E04_persistence/src/${f}`);
  const authModules = collectIndexModules(fs.readFileSync(authIndexPath, 'utf8'), F04_HELPER_MODULES)
    .map((f) => `platform/iam/F04_auth/src/${f}`);
  return { repoRoot, kinds, labels, dataModules, authModules };
}

/**
 * 实例级兼容性判定规则：provides ⊇ requires。
 *  - 任一 require=true 且 provides=false → incompatible；
 *  - 否则任一 require=true 且 provides 为 unknown/缺省 → unknown（宿主能力未核实，不许猜）；
 *  - 全部满足 → compatible。
 */
export function compatibilityFor(provides, requires) {
  let unknown = false;
  for (const [key, need] of Object.entries(requires || {})) {
    if (!need) continue;
    const have = provides ? provides[key] : undefined;
    if (have === false) return 'incompatible';
    if (have === true) continue;
    unknown = true;
  }
  return unknown ? 'unknown' : 'compatible';
}

/** 计算全部 (form, adapter) 组合的实例兼容性表（门禁口径，不信任手写）。 */
export function buildCompatibility(forms, adapters) {
  const out = [];
  for (const form of forms) {
    for (const adapter of adapters) {
      out.push({ form: form.id, adapter: adapter.id, port: adapter.port, verdict: compatibilityFor(form.provides, adapter.requires) });
    }
  }
  return out;
}

/** 选择器是否命中某适配器实例模板。 */
export function selectorMatches(adapter, selector) {
  if (!isPlainObject(selector) || !adapter) return false;
  const tags = new Set(Array.isArray(adapter.tags) ? adapter.tags : []);
  if (selector.port !== undefined && adapter.port !== selector.port) return false;
  if (selector.kind !== undefined && adapter.kind !== selector.kind) return false;
  if (selector.engine !== undefined && adapter.engine !== selector.engine) return false;
  if (selector.tagsAny !== undefined && !selector.tagsAny.some((t) => tags.has(t))) return false;
  if (selector.tagsAll !== undefined && !selector.tagsAll.every((t) => tags.has(t))) return false;
  if (selector.requiresBrowser !== undefined) {
    if (Boolean(adapter.requires && adapter.requires.browser) !== selector.requiresBrowser) return false;
  }
  return true;
}

/** 拓扑是否命中 rule.appliesWhen.topologyWhere。 */
function topologyMatches(topology, where) {
  if (!isPlainObject(where)) return true;
  if (where.id !== undefined && topology.id !== where.id) return false;
  if (where.hasServer !== undefined && topology.hasServer !== where.hasServer) return false;
  return true;
}

/** 对 (topology, selection) 求值组合规则数组，返回被违反的规则 id（按声明顺序）。 */
export function evaluateCombination(rules, topology, instances) {
  const violations = [];
  for (const rule of rules || []) {
    const applies = rule.appliesWhen || {};
    if (applies.topologyWhere !== undefined && !topologyMatches(topology, applies.topologyWhere)) continue;
    if (applies.selectionHas !== undefined && !instances.some((a) => selectorMatches(a, applies.selectionHas))) continue;
    const req = rule.requiresSelection || {};
    const min = Number.isInteger(req.min) && req.min >= 1 ? req.min : 1;
    const hit = instances.filter((a) => selectorMatches(a, req)).length;
    if (hit < min) violations.push(rule.id);
  }
  return violations;
}

function checkRef(repoRoot, rel, label, errors, { test = false, optional = false } = {}) {
  if (!isNonEmptyString(rel)) { errors.push(`${label}：路径必须是非空字符串`); return false; }
  const abs = path.join(repoRoot, rel);
  if (!fs.existsSync(abs)) {
    if (!optional) errors.push(`${label}：引用路径不存在 ${rel}`);
    return false;
  }
  if (test) {
    if (!isTestPath(rel)) errors.push(`${label}：测试路径必须是 *.test.mjs（${rel}）`);
    if (!fs.statSync(abs).isFile()) { errors.push(`${label}：测试路径不是文件 ${rel}`); return false; }
  }
  return true;
}

function checkTests(repoRoot, tests, label, errors) {
  if (!Array.isArray(tests)) { errors.push(`${label}：tests 必须是数组`); return; }
  if (!tests.length) { errors.push(`${label}：tests 不能为空`); return; }
  const seen = new Set();
  for (const t of tests) {
    if (seen.has(t)) errors.push(`${label}：测试路径重复 ${t}`);
    seen.add(t);
    checkRef(repoRoot, t, label, errors, { test: true });
  }
}

/** 校验选择器形状（appliesWhen.selectionHas / requiresSelection 共用）。 */
function checkSelector(sel, label, errors, { ports, allTags, adapters, requireMin = false }) {
  if (!isPlainObject(sel)) { errors.push(`${label} 必须是对象`); return; }
  const allowedKeys = requireMin ? REQUIREMENT_KEYS : SELECTOR_KEYS;
  for (const k of Object.keys(sel)) if (!allowedKeys.has(k)) errors.push(`${label} 出现未登记字段：${k}`);
  for (const k of ['port', 'kind', 'engine']) {
    if (sel[k] !== undefined && !isNonEmptyString(sel[k])) errors.push(`${label}.${k} 必须是非空字符串`);
  }
  if (sel.port !== undefined && !ports.has(sel.port)) errors.push(`${label}.port 不在已登记端口：${sel.port}`);
  if (sel.kind !== undefined) {
    const allowed = new Set(Object.values(KINDS_BY_PORT).flat());
    if (!allowed.has(sel.kind)) errors.push(`${label}.kind 不在登记枚举：${sel.kind}`);
  }
  if (sel.port !== undefined && sel.kind !== undefined) {
    const allowedKinds = KINDS_BY_PORT[sel.port] || [];
    if (!allowedKinds.includes(sel.kind)) errors.push(`${label}.kind=${sel.kind} 不适用于 port=${sel.port}`);
  }
  for (const k of ['tagsAny', 'tagsAll']) {
    if (sel[k] === undefined) continue;
    if (!Array.isArray(sel[k]) || !sel[k].length || sel[k].some((t) => !isNonEmptyString(t))) {
      errors.push(`${label}.${k} 必须是非空字符串数组`);
      continue;
    }
    for (const t of sel[k]) if (!allTags.has(t)) errors.push(`${label}.${k} 引用未在任何适配器 tags 出现的标签：${t}`);
  }
  if (sel.requiresBrowser !== undefined && typeof sel.requiresBrowser !== 'boolean') errors.push(`${label}.requiresBrowser 必须是布尔值`);
  if (requireMin) {
    if (!Number.isInteger(sel.min) || sel.min < 1) errors.push(`${label}.min 必须是 >=1 的整数`);
    if (!isNonEmptyString(sel.port)) errors.push(`${label} 必须写 port`);
    if (!isNonEmptyString(sel.kind)) errors.push(`${label} 必须写 kind`);
  }
  if (sel.port !== undefined && sel.kind !== undefined && !adapters.some((a) => selectorMatches(a, sel))) {
    errors.push(`${label} 选择器没有命中任何已登记适配器模板（规则会空置）：${sel.port}/${sel.kind}`);
  }
}

/** 校验矩阵对象；返回 { errors, stats }。 */
export function validateMatrix(matrix, facts) {
  const { repoRoot, kinds: kindsList, labels, dataModules, authModules } = facts;
  const errors = [];
  if (!isPlainObject(matrix)) return { errors: ['矩阵必须是 JSON 对象'], stats: null };

  for (const k of Object.keys(matrix)) if (!TOP_KEYS.has(k)) errors.push(`顶层出现未登记字段：${k}`);
  if (matrix.schema !== MATRIX_SCHEMA) errors.push(`schema 必须是 ${MATRIX_SCHEMA}（现为 ${String(matrix.schema)}）`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(matrix.updated || ''))) errors.push('updated 必须是 YYYY-MM-DD');

  /* truthSources：存在性 */
  if (!isPlainObject(matrix.truthSources) || !Object.keys(matrix.truthSources).length) {
    errors.push('truthSources 必须是非空对象（指向形态与契约真源）');
  } else {
    for (const [k, rel] of Object.entries(matrix.truthSources)) checkRef(repoRoot, rel, `truthSources.${k}`, errors);
  }

  /* —— 载体轴：hostingForms（载体提供什么） —— */
  const forms = [];
  let providesKeys = null;
  if (!Array.isArray(matrix.hostingForms) || !matrix.hostingForms.length) {
    errors.push('hostingForms 必须是非空数组');
  } else {
    const seenForms = new Map();
    for (const [i, f] of matrix.hostingForms.entries()) {
      const tag = `hostingForms[${i}]${f && f.id ? `(${f.id})` : ''}`;
      if (!isPlainObject(f)) { errors.push(`${tag}：条目必须是对象`); continue; }
      if (!isNonEmptyString(f.id)) { errors.push(`${tag}：缺 id`); continue; }
      if (seenForms.has(f.id)) { errors.push(`${tag}：id 重复`); continue; }
      seenForms.set(f.id, f);
      if (!isNonEmptyString(f.label)) errors.push(`${tag}.label 必填`);
      else if (labels[f.id] && f.label !== labels[f.id]) errors.push(`${tag}.label 与 deployment.mjs 不一致（矩阵 ${f.label} / 源码 ${labels[f.id]}）`);
      if (!isNonEmptyString(f.source)) errors.push(`${tag}.source 必填（事实来处）`);
      if (!isPlainObject(f.provides)) { errors.push(`${tag}.provides 必须是对象`); continue; }
      const p = f.provides;
      if (!PROCESS_MODELS.has(p.processModel)) errors.push(`${tag}.provides.processModel 只能是 always-on / request-scoped / none`);
      for (const k of PROVIDES_BOOL_KEYS) {
        if (!(k in p)) errors.push(`${tag}.provides 缺 ${k}`);
        else if (!isBoolOrUnknown(p[k])) errors.push(`${tag}.provides.${k} 只能是 true / false / "unknown"`);
      }
      for (const k of PROVIDES_STRING_KEYS) {
        if (!isNonEmptyString(p[k])) errors.push(`${tag}.provides.${k} 必须是非空字符串`);
      }
      if (!isPlainObject(p.limits) || !Object.keys(p.limits).length) errors.push(`${tag}.provides.limits 必须是非空对象`);
      else for (const [k, v] of Object.entries(p.limits)) {
        if (typeof v !== 'string' && typeof v !== 'number') errors.push(`${tag}.provides.limits.${k} 必须是字符串或数字`);
      }
      for (const k of Object.keys(p)) {
        const allowed = k === 'processModel' || k === 'limits' || PROVIDES_BOOL_KEYS.includes(k) || PROVIDES_STRING_KEYS.includes(k);
        if (!allowed) errors.push(`${tag}.provides 出现未登记能力键：${k}`);
      }
      if (!Array.isArray(f.tests)) errors.push(`${tag}.tests 必须是数组`);
      else checkTests(repoRoot, f.tests, `${tag}.tests`, errors);
      forms.push(f);
    }
    for (const k of kindsList) if (!seenForms.has(k)) errors.push(`hostingForms 缺少部署形态：${k}`);
    for (const id of seenForms.keys()) if (!kindsList.includes(id)) errors.push(`hostingForms 出现 deployment.mjs 未登记的形态：${id}`);
    const union = new Set();
    for (const f of forms) for (const k of Object.keys(f.provides || {})) union.add(k);
    providesKeys = union;
  }

  /* —— 拓扑轴：topologies（5 种，hasServer/serverKind/frontendPairing） —— */
  const topologies = [];
  if (!Array.isArray(matrix.topologies) || !matrix.topologies.length) {
    errors.push('topologies 必须是非空数组（5 种拓扑）');
  } else {
    const seenTopo = new Map();
    for (const [i, t] of matrix.topologies.entries()) {
      const tag = `topologies[${i}]${t && t.id ? `(${t.id})` : ''}`;
      if (!isPlainObject(t)) { errors.push(`${tag}：条目必须是对象`); continue; }
      if (!isNonEmptyString(t.id)) { errors.push(`${tag}：缺 id`); continue; }
      if (seenTopo.has(t.id)) { errors.push(`${tag}：id 重复`); continue; }
      seenTopo.set(t.id, t);
      if (!TOPOLOGY_IDS.includes(t.id)) { errors.push(`${tag}：未登记的拓扑 id`); continue; }
      if (!isNonEmptyString(t.label)) errors.push(`${tag}.label 必填`);
      if (!isNonEmptyString(t.description)) errors.push(`${tag}.description 必填`);
      if (typeof t.hasServer !== 'boolean') errors.push(`${tag}.hasServer 必须是布尔值`);
      if (!SERVER_KINDS.has(t.serverKind)) errors.push(`${tag}.serverKind 只能是 none / request-scoped / always-on`);
      if (!FRONTEND_PAIRINGS.has(t.frontendPairing)) errors.push(`${tag}.frontendPairing 只能是 none / same-origin / separate`);
      const exp = TOPOLOGY_EXPECTED[t.id];
      if (exp) {
        if (t.hasServer !== exp.hasServer || t.serverKind !== exp.serverKind || t.frontendPairing !== exp.frontendPairing) {
          errors.push(`${tag}：hasServer/serverKind/frontendPairing 与拓扑口径不一致（应为 ${exp.hasServer}/${exp.serverKind}/${exp.frontendPairing}）`);
        }
      }
      for (const k of Object.keys(t)) {
        if (!['id', 'label', 'description', 'hasServer', 'serverKind', 'frontendPairing'].includes(k)) errors.push(`${tag}：出现未登记字段 ${k}`);
      }
      topologies.push(t);
    }
    for (const id of TOPOLOGY_IDS) if (!seenTopo.has(id)) errors.push(`topologies 缺少拓扑：${id}`);
  }

  /* —— 适配器轴：adapters（实例模板） —— */
  const adapters = [];
  const byPort = {};
  const portsSeen = new Set();
  const allTags = new Set();
  if (!Array.isArray(matrix.adapters) || !matrix.adapters.length) {
    errors.push('adapters 必须是非空数组');
  } else {
    const seenIds = new Set();
    for (const [i, a] of matrix.adapters.entries()) {
      const tag = `adapters[${i}]${a && a.id ? `(${a.id})` : ''}${a && a.port ? `@${a.port}` : ''}`;
      if (!isPlainObject(a)) { errors.push(`${tag}：条目必须是对象`); continue; }
      if (!isNonEmptyString(a.id)) errors.push(`${tag}：缺 id`);
      if (!isNonEmptyString(a.port)) errors.push(`${tag}：缺 port`);
      const key = `${a.port}:${a.id}`;
      if (isNonEmptyString(a.id) && isNonEmptyString(a.port)) {
        if (seenIds.has(key)) errors.push(`${tag}：同一 port 下 id 重复`);
        seenIds.add(key);
      }
      if (isNonEmptyString(a.port)) {
        if (!CORE_PORTS.includes(a.port)) errors.push(`${tag}：port 未登记（允许 ${CORE_PORTS.join('/')}）`);
        else portsSeen.add(a.port);
      }
      const allowedKinds = KINDS_BY_PORT[a.port] || [];
      if (!isNonEmptyString(a.kind)) errors.push(`${tag}：缺 kind`);
      else if (!allowedKinds.includes(a.kind)) errors.push(`${tag}.kind=${a.kind} 不适用于 port=${a.port}（允许 ${allowedKinds.join('/')}）`);
      if (!isNonEmptyString(a.engine)) errors.push(`${tag}：缺 engine`);
      if (!Array.isArray(a.tags) || a.tags.some((t) => !isNonEmptyString(t))) {
        errors.push(`${tag}.tags 必须是非空字符串数组`);
      } else {
        if (new Set(a.tags).size !== a.tags.length) errors.push(`${tag}.tags 不得重复`);
        for (const t of a.tags) allTags.add(t);
        if (a.kind === 'primary' && !a.tags.includes('writable')) errors.push(`${tag}：primary store 实例 tags 必须含 writable`);
        if (a.port === 'auth' && !a.tags.includes('local-password')) errors.push(`${tag}：auth 实例 tags 必须含 local-password（当前认证实现均为本地口令）`);
      }
      if (!isNonEmptyString(a.module)) errors.push(`${tag}：缺 module`);
      if (!Array.isArray(a.exports) || !a.exports.length || a.exports.some((e) => !isNonEmptyString(e))) {
        errors.push(`${tag}：exports 必须是非空字符串数组`);
      }
      if (!isPlainObject(a.requires)) errors.push(`${tag}.requires 必须是对象`);
      else {
        for (const [k, v] of Object.entries(a.requires)) {
          if (typeof v !== 'boolean') { errors.push(`${tag}.requires.${k} 必须是布尔值（需要=true）`); continue; }
          if (providesKeys && !providesKeys.has(k)) errors.push(`${tag}.requires 引用未在 hostingForms.provides 声明的能力键：${k}`);
        }
      }
      if (!isPlainObject(a.limits) || !Object.keys(a.limits).length) errors.push(`${tag}.limits 必须是非空对象`);
      if (!isNonEmptyString(a.contractTest)) errors.push(`${tag}：缺 contractTest`);
      else if (!isTestPath(a.contractTest)) errors.push(`${tag}.contractTest 必须是 *.test.mjs`);
      if (!ADAPTER_STATUS.has(a.status)) { errors.push(`${tag}.status 只能是 verified / planned / unknown`); continue; }
      if (a.status !== 'verified' && !isNonEmptyString(a.notes)) errors.push(`${tag}：${a.status} 必须写 notes 说明原因/未核实范围`);
      if (a.status === 'verified') {
        if (isNonEmptyString(a.contractTest)) checkRef(repoRoot, a.contractTest, `${tag}.contractTest`, errors, { test: true });
        if (isNonEmptyString(a.module)) checkRef(repoRoot, a.module, `${tag}.module`, errors);
      } else if (Array.isArray(a.tests)) {
        for (const t of a.tests) checkRef(repoRoot, t, `${tag}.tests`, errors, { test: true });
      }
      if (a.tests !== undefined && !Array.isArray(a.tests)) errors.push(`${tag}.tests 必须是数组`);
      adapters.push(a);
      if (isNonEmptyString(a.port)) (byPort[a.port] ||= []).push(a);
    }

    for (const p of CORE_PORTS) if (!byPort[p] || !byPort[p].length) errors.push(`adapters 缺少 port 分组：${p}`);
    if (byPort.store) {
      const primaries = byPort.store.filter((a) => a.kind === 'primary');
      const have = new Set(primaries.map((a) => a.module));
      for (const need of dataModules) if (!have.has(need)) errors.push(`adapters[port=store,kind=primary] 未覆盖 E04 适配器模块：${need}`);
      for (const m of have) if (isNonEmptyString(m) && !dataModules.includes(m)) errors.push(`adapters[port=store,kind=primary] 含非 E04 index 导出的适配器模块：${m}`);
    }
    if (byPort.auth) {
      const have = new Set(byPort.auth.map((a) => a.module));
      for (const need of authModules) if (!have.has(need)) errors.push(`adapters[port=auth] 未覆盖 F04 认证实现模块：${need}`);
      for (const m of have) {
        if (!isNonEmptyString(m)) continue;
        const planned = byPort.auth.some((a) => a.module === m && a.status !== 'verified');
        if (!authModules.includes(m) && !planned) errors.push(`adapters[port=auth] 含非 F04 index 导出的认证模块：${m}`);
      }
    }
    if (byPort.mail) {
      const ids = new Set(byPort.mail.map((a) => a.id));
      for (const need of MAIL_REQUIRED_IDS) if (!ids.has(need)) errors.push(`adapters[port=mail] 缺少适配器登记：${need}`);
    }
    if (byPort.objectStorage) {
      const ids = new Set(byPort.objectStorage.map((a) => a.id));
      for (const need of OBJECT_STORE_REQUIRED_IDS) if (!ids.has(need)) errors.push(`adapters[port=objectStorage] 缺少适配器登记：${need}`);
    }
    if (byPort.event) {
      const ids = new Set(byPort.event.map((a) => a.id));
      for (const need of EVENT_REQUIRED_IDS) if (!ids.has(need)) errors.push(`adapters[port=event] 缺少适配器登记：${need}`);
    }
  }

  /* —— compatibility：① 实例兼容 ② 组合规则 ③ 规则样例 —— */
  let compatStats = { compatible: 0, incompatible: 0, unknown: 0, rules: 0, ruleChecks: 0 };
  if (!isPlainObject(matrix.compatibility)) {
    errors.push('compatibility 必须是对象（含 instanceCompatibility / combinationRules / ruleChecks）');
  } else {
    const compat = matrix.compatibility;
    for (const k of Object.keys(compat)) if (!COMPAT_KEYS.has(k)) errors.push(`compatibility 出现未登记字段：${k}`);

    /* ① instanceCompatibility：门禁按 provides ⊇ requires 计算，并与矩阵逐项对账 */
    const expected = forms.length && adapters.length ? buildCompatibility(forms, adapters) : [];
    const expectedMap = new Map(expected.map((c) => [`${c.form}:${c.port}:${c.adapter}`, c]));
    if (!Array.isArray(compat.instanceCompatibility)) {
      errors.push('compatibility.instanceCompatibility 必须是数组（由门禁按 provides ⊇ requires 计算后登记，不得手写死）');
    } else {
      const seen = new Set();
      for (const [i, c] of compat.instanceCompatibility.entries()) {
        const tag = `compatibility.instanceCompatibility[${i}]`;
        if (!isPlainObject(c)) { errors.push(`${tag} 必须是对象`); continue; }
        if (!isNonEmptyString(c.form)) { errors.push(`${tag}.form 必填`); continue; }
        if (!isNonEmptyString(c.port)) { errors.push(`${tag}.port 必填`); continue; }
        if (!isNonEmptyString(c.adapter)) { errors.push(`${tag}.adapter 必填`); continue; }
        const key = `${c.form}:${c.port}:${c.adapter}`;
        if (seen.has(key)) { errors.push(`${tag}：组合重复 ${key}`); continue; }
        seen.add(key);
        if (!VERDICTS.has(c.verdict)) { errors.push(`${tag}.verdict 只能是 compatible / incompatible / unknown`); continue; }
        const exp = expectedMap.get(key);
        if (!exp) { errors.push(`${tag}：组合不在 (hostingForms × adapters) 内：${key}`); continue; }
        if (c.verdict !== exp.verdict) errors.push(`${tag}：verdict 与规则计算结果不一致（矩阵 ${c.verdict} / 规则 ${exp.verdict}）：${key}`);
        if (exp.verdict === 'compatible') {
          const adapter = adapters.find((a) => a.port === c.port && a.id === c.adapter);
          if (adapter && adapter.status === 'verified') checkRef(repoRoot, adapter.contractTest, `${key} compatible 且 verified 必须挂真实测试`, errors, { test: true });
        }
      }
      for (const key of expectedMap.keys()) if (!seen.has(key)) errors.push(`compatibility.instanceCompatibility 缺少组合：${key}`);
    }
    for (const c of expected) compatStats[c.verdict]++;

    /* ② combinationRules：跨端口组合规则数组 */
    const rules = [];
    const ruleIds = new Set();
    if (!Array.isArray(compat.combinationRules) || !compat.combinationRules.length) {
      errors.push('compatibility.combinationRules 必须是非空数组（跨端口组合规则）');
    } else {
      for (const [i, r] of compat.combinationRules.entries()) {
        const tag = `combinationRules[${i}]${r && r.id ? `(${r.id})` : ''}`;
        if (!isPlainObject(r)) { errors.push(`${tag} 必须是对象`); continue; }
        for (const k of Object.keys(r)) if (!RULE_KEYS.has(k)) errors.push(`${tag} 出现未登记字段：${k}`);
        if (!isNonEmptyString(r.id)) { errors.push(`${tag}：缺 id`); continue; }
        if (ruleIds.has(r.id)) { errors.push(`${tag}：id 重复`); continue; }
        ruleIds.add(r.id);
        if (!isNonEmptyString(r.label)) errors.push(`${tag}.label 必填（说明业务含义）`);
        if (!isPlainObject(r.appliesWhen) || !Object.keys(r.appliesWhen).length) {
          errors.push(`${tag}.appliesWhen 必须是非空对象（topologyWhere / selectionHas）`);
        } else {
          for (const k of Object.keys(r.appliesWhen)) if (!APPLIES_KEYS.has(k)) errors.push(`${tag}.appliesWhen 出现未登记字段：${k}`);
          const tw = r.appliesWhen.topologyWhere;
          if (tw !== undefined) {
            if (!isPlainObject(tw)) errors.push(`${tag}.appliesWhen.topologyWhere 必须是对象`);
            else {
              for (const k of Object.keys(tw)) if (!['hasServer', 'id'].includes(k)) errors.push(`${tag}.appliesWhen.topologyWhere 出现未登记字段：${k}`);
              if (tw.hasServer !== undefined && typeof tw.hasServer !== 'boolean') errors.push(`${tag}.appliesWhen.topologyWhere.hasServer 必须是布尔值`);
              if (tw.id !== undefined && !TOPOLOGY_IDS.includes(tw.id)) errors.push(`${tag}.appliesWhen.topologyWhere.id 不在拓扑枚举：${tw.id}`);
            }
          }
          if (r.appliesWhen.selectionHas !== undefined) {
            checkSelector(r.appliesWhen.selectionHas, `${tag}.appliesWhen.selectionHas`, errors, { ports: portsSeen, allTags, adapters });
          }
        }
        checkSelector(r.requiresSelection, `${tag}.requiresSelection`, errors, { ports: portsSeen, allTags, adapters, requireMin: true });
        rules.push(r);
      }
    }
    compatStats.rules = rules.length;

    /* ③ ruleChecks：逐条由规则引擎计算并与 expectViolations 对账 */
    const covered = new Set();
    if (!Array.isArray(compat.ruleChecks) || !compat.ruleChecks.length) {
      errors.push('compatibility.ruleChecks 必须是非空数组（组合规则正负样例）');
    } else {
      const topoById = new Map(topologies.map((t) => [t.id, t]));
      const adapterByRef = new Map(adapters.map((a) => [`${a.port}:${a.id}`, a]));
      const seenCheck = new Set();
      for (const [i, c] of compat.ruleChecks.entries()) {
        const tag = `ruleChecks[${i}]${c && c.id ? `(${c.id})` : ''}`;
        if (!isPlainObject(c)) { errors.push(`${tag} 必须是对象`); continue; }
        if (!isNonEmptyString(c.id)) { errors.push(`${tag}：缺 id`); continue; }
        if (seenCheck.has(c.id)) { errors.push(`${tag}：id 重复`); continue; }
        seenCheck.add(c.id);
        const topo = topoById.get(c.topology);
        if (!topo) { errors.push(`${tag}.topology 不在 topologies 内：${String(c.topology)}`); continue; }
        if (!Array.isArray(c.selection) || !c.selection.length) { errors.push(`${tag}.selection 必须是非空数组（port:id 引用）`); continue; }
        const instances = [];
        let selOk = true;
        for (const ref of c.selection) {
          if (!isNonEmptyString(ref) || !ref.includes(':')) { errors.push(`${tag}.selection 引用格式必须是 port:id（${String(ref)}）`); selOk = false; continue; }
          const a = adapterByRef.get(ref);
          if (!a) { errors.push(`${tag}.selection 引用不存在的适配器实例模板：${ref}`); selOk = false; continue; }
          instances.push(a);
        }
        if (!Array.isArray(c.expectViolations) || c.expectViolations.some((x) => !isNonEmptyString(x))) {
          errors.push(`${tag}.expectViolations 必须是字符串数组（期望被违反的规则 id）`);
          continue;
        }
        for (const id of c.expectViolations) {
          if (!ruleIds.has(id)) errors.push(`${tag}.expectViolations 引用不存在的规则：${id}`);
          covered.add(id);
        }
        if (selOk && rules.length) {
          const actual = evaluateCombination(rules, topo, instances);
          const exp = [...c.expectViolations].sort();
          const act = [...actual].sort();
          if (JSON.stringify(exp) !== JSON.stringify(act)) {
            errors.push(`${tag}：规则计算结果与 expectViolations 不一致（期望 ${exp.join(',') || '无'} / 实际 ${act.join(',') || '无'}）`);
          }
        }
      }
      for (const id of ruleIds) {
        if (!covered.has(id)) errors.push(`combinationRules 规则 ${id} 未被任何 ruleChecks 的 expectViolations 断言（规则空置无法证明有效）`);
      }
      compatStats.ruleChecks = compat.ruleChecks.length;
    }
  }

  /* —— features：九项封闭，verified 必须挂真实测试，planned 必须写未验证说明 —— */
  let verifiedFeatures = 0;
  let plannedFeatures = 0;
  if (!isPlainObject(matrix.features)) {
    errors.push('features 必须是对象');
  } else {
    const keys = Object.keys(matrix.features);
    for (const id of FEATURE_IDS) if (!keys.includes(id)) errors.push(`features 缺少特性：${id}`);
    for (const id of keys) if (!FEATURE_IDS.includes(id)) errors.push(`features 出现未登记特性：${id}`);
    for (const id of FEATURE_IDS) {
      const f = matrix.features[id];
      if (!f) continue;
      const tag = `features.${id}`;
      if (!isPlainObject(f)) { errors.push(`${tag} 必须是对象`); continue; }
      if (!isNonEmptyString(f.label)) errors.push(`${tag}.label 必填`);
      if (f.status === 'verified') {
        verifiedFeatures++;
        if (!Array.isArray(f.tests)) errors.push(`${tag}.tests 必须是数组`);
        else checkTests(repoRoot, f.tests, `${tag}.tests`, errors);
      } else if (f.status === 'planned') {
        plannedFeatures++;
        if (!Array.isArray(f.tests)) errors.push(`${tag}.tests 必须是数组（planned 可为空数组）`);
        else for (const t of f.tests) checkRef(repoRoot, t, `${tag}.tests`, errors, { test: true });
        if (!isNonEmptyString(f.notes)) errors.push(`${tag}：planned 必须写 notes 说明未验证范围与依赖`);
      } else {
        errors.push(`${tag}.status 只能是 verified 或 planned（现为 ${String(f.status)}）`);
      }
    }
  }

  return {
    errors,
    stats: {
      forms: forms.length,
      topologies: topologies.length,
      adapters: adapters.length,
      compatible: compatStats.compatible,
      incompatible: compatStats.incompatible,
      unknown: compatStats.unknown,
      rules: compatStats.rules,
      ruleChecks: compatStats.ruleChecks,
      verifiedFeatures,
      plannedFeatures,
    },
  };
}

/** 读真实矩阵并校验。 */
export function runRepoCheck(repoRoot = REPO_ROOT) {
  return loadRepoFacts(repoRoot).then((facts) => {
    const abs = path.join(repoRoot, MATRIX_REL);
    if (!fs.existsSync(abs)) return { errors: [`缺部署特性矩阵：${MATRIX_REL}`], stats: null };
    let matrix;
    try { matrix = JSON.parse(fs.readFileSync(abs, 'utf8')); }
    catch (err) { return { errors: [`${MATRIX_REL} JSON 解析失败：${err.message}`], stats: null }; }
    return validateMatrix(matrix, facts);
  });
}

/** 正/负自测：真实矩阵必须绿，逐条坏例逐条必红。 */
export async function selfTest(repoRoot = REPO_ROOT) {
  const facts = await loadRepoFacts(repoRoot);
  const base = JSON.parse(fs.readFileSync(path.join(repoRoot, MATRIX_REL), 'utf8'));
  const failures = [];
  const good = validateMatrix(structuredClone(base), facts);
  if (good.errors.length) failures.push(`正例（真实矩阵）应通过，却报：${good.errors.join('；')}`);
  const findForm = (m, id) => m.hostingForms.find((f) => f.id === id);
  const findTopo = (m, id) => m.topologies.find((t) => t.id === id);
  const findAdapter = (m, port, id) => m.adapters.find((a) => a.port === port && a.id === id);
  const findCompat = (m, form, port, id) => m.compatibility.instanceCompatibility.find((c) => c.form === form && c.port === port && c.adapter === id);
  const findRule = (m, id) => m.compatibility.combinationRules.find((r) => r.id === id);
  const findCheck = (m, id) => m.compatibility.ruleChecks.find((c) => c.id === id);

  const badCases = [
    ['schema 非 kaiwu.deploy-matrix/2', (m) => { m.schema = 'kaiwu.deploy-matrix/1'; }],
    ['缺一种部署形态（edge）', (m) => { m.hostingForms = m.hostingForms.filter((f) => f.id !== 'edge'); }],
    ['多一种未登记形态', (m) => { m.hostingForms.push(structuredClone(findForm(m, 'vm'))); m.hostingForms.at(-1).id = 'mars'; }],
    ['形态 label 与 deployment.mjs 不一致', (m) => { findForm(m, 'vm').label = '自造形态名'; }],
    ['processModel 非法', (m) => { findForm(m, 'serverless').provides.processModel = 'forever'; }],
    ['provides 能力值非法（既非布尔也非 unknown）', (m) => { findForm(m, 'vm').provides.persistentFs = 'maybe'; }],
    ['provides 缺必填能力键（outboundTcp）', (m) => { delete findForm(m, 'static').provides.outboundTcp; }],
    ['宿主 limits 为空', (m) => { findForm(m, 'edge').provides.limits = {}; }],
    ['宿主 source 缺失（来处不明）', (m) => { delete findForm(m, 'serverless').source; }],
    ['宿主 tests 指向不存在路径', (m) => { findForm(m, 'paas').tests = ['platform/does-not-exist.test.mjs']; }],
    ['拓扑缺失（full-separated）', (m) => { m.topologies = m.topologies.filter((t) => t.id !== 'full-separated'); }],
    ['拓扑 serverKind 非法（forever）', (m) => { findTopo(m, 'function').serverKind = 'forever'; }],
    ['拓扑与口径不一致（client-only hasServer=true）', (m) => { findTopo(m, 'client-only').hasServer = true; }],
    ['拓扑 frontendPairing 非法', (m) => { findTopo(m, 'full-integrated').frontendPairing = 'both'; }],
    ['适配器 requires 引用未声明的能力键', (m) => { findAdapter(m, 'store', 'postgres').requires.quantum = true; }],
    ['适配器 kind 不适用于 port（store memory kind=warehouse）', (m) => { findAdapter(m, 'store', 'memory').kind = 'warehouse'; }],
    ['适配器缺 kind', (m) => { delete findAdapter(m, 'store', 'memory').kind; }],
    ['适配器缺 engine', (m) => { delete findAdapter(m, 'store', 'memory').engine; }],
    ['适配器缺 tags', (m) => { delete findAdapter(m, 'store', 'memory').tags; }],
    ['primary store 缺 writable 标签', (m) => { findAdapter(m, 'store', 'memory').tags = ['transaction']; }],
    ['auth 适配器缺 local-password 标签', (m) => { findAdapter(m, 'auth', 'memory').tags = ['session']; }],
    ['store 适配器未覆盖 E04（删 memory）', (m) => { m.adapters = m.adapters.filter((a) => !(a.port === 'store' && a.id === 'memory')); }],
    ['verified 适配器缺 contractTest', (m) => { findAdapter(m, 'store', 'memory').contractTest = ''; }],
    ['verified 适配器 contractTest 不存在', (m) => { findAdapter(m, 'store', 'sqlite').contractTest = 'platform/nope/x.test.mjs'; }],
    ['planned 适配器被标成 verified 却没有真实测试（kv 认证）', (m) => { const a = findAdapter(m, 'auth', 'kv'); a.status = 'verified'; a.contractTest = 'platform/iam/F04_auth/tests/kv-auth-not-yet.test.mjs'; }],
    ['适配器 status 非法（done）', (m) => { findAdapter(m, 'store', 'memory').status = 'done'; }],
    ['planned 适配器缺 notes', (m) => { const a = findAdapter(m, 'store', 'memory'); a.status = 'planned'; delete a.notes; }],
    ['mail 缺必填适配器登记（smtp）', (m) => { m.adapters = m.adapters.filter((a) => !(a.port === 'mail' && a.id === 'smtp')); }],
    ['event 缺必填适配器登记（outbox）', (m) => { m.adapters = m.adapters.filter((a) => !(a.port === 'event' && a.id === 'outbox')); }],
    ['instanceCompatibility 手写 verdict 与规则不一致（static×local 应为 compatible）', (m) => { findCompat(m, 'static', 'store', 'local').verdict = 'incompatible'; }],
    ['instanceCompatibility 缺少组合', (m) => { m.compatibility.instanceCompatibility = m.compatibility.instanceCompatibility.slice(1); }],
    ['instanceCompatibility verdict 非法', (m) => { findCompat(m, 'vm', 'store', 'memory').verdict = 'maybe'; }],
    ['combinationRules 为空', (m) => { m.compatibility.combinationRules = []; }],
    ['组合规则 id 重复', (m) => { m.compatibility.combinationRules.push(structuredClone(findRule(m, 'COMBO-01'))); }],
    ['组合规则缺 requiresSelection.kind', (m) => { delete findRule(m, 'COMBO-01').requiresSelection.kind; }],
    ['组合规则缺 requiresSelection.min', (m) => { delete findRule(m, 'COMBO-01').requiresSelection.min; }],
    ['组合规则引用未出现标签（quantum）', (m) => { findRule(m, 'COMBO-02').requiresSelection.tagsAny = ['quantum']; }],
    ['组合规则选择器空置（store/archive 无模板命中）', (m) => { findRule(m, 'COMBO-05').requiresSelection.kind = 'archive'; }],
    ['组合规则 appliesWhen.topologyWhere.id 非法', (m) => { findRule(m, 'COMBO-04').appliesWhen.topologyWhere.id = 'server-full'; }],
    ['规则未被 ruleChecks 断言（新增空置规则）', (m) => {
      m.compatibility.combinationRules.push({
        id: 'COMBO-99', label: '空置规则', appliesWhen: { topologyWhere: { hasServer: true } }, requiresSelection: { port: 'store', kind: 'primary', tagsAll: ['writable'], min: 1 },
      });
    }],
    ['ruleChecks 期望违规与规则计算结果不一致', (m) => { findCheck(m, 'integrated-remote-auth-ok').expectViolations = ['COMBO-05']; }],
    ['ruleChecks 漏报违规（删掉应违规项）', (m) => { findCheck(m, 'integrated-browser-local-only-violation').expectViolations = []; }],
    ['ruleChecks selection 引用不存在的适配器', (m) => { findCheck(m, 'client-only-local-ok').selection = ['store:quantum-db']; }],
    ['ruleChecks topology 非法', (m) => { findCheck(m, 'client-only-local-ok').topology = 'server-only'; }],
    ['feature 状态非法（done）', (m) => { m.features.mfa.status = 'done'; }],
    ['feature 缺失（mfa）', (m) => { delete m.features.mfa; }],
    ['feature verified 但 tests 为空', (m) => { m.features.idempotency.tests = []; }],
    ['feature verified 但测试路径不存在', (m) => { m.features.audit.tests = ['platform/missing.test.mjs']; }],
    ['feature planned 缺 notes', (m) => { m.features.mfa = { label: '多因素认证', status: 'planned', tests: [] }; }],
    ['truthSources 指向不存在路径', (m) => { m.truthSources.deploymentKinds = 'platform/nope/deployment.mjs'; }],
  ];
  for (const [name, mutate] of badCases) {
    const m = structuredClone(base);
    mutate(m);
    const res = validateMatrix(m, facts);
    if (!res.errors.length) failures.push(`负例「${name}」应判红却通过`);
  }
  return { failures, badCases: badCases.length };
}

async function cli() {
  if (process.argv.includes('--self-test')) {
    const { failures, badCases } = await selfTest();
    if (failures.length) {
      console.error('✗ 检查部署特性矩阵 --self-test 失败：');
      for (const f of failures) console.error(' - ' + f);
      process.exit(1);
    }
    console.log(`✓ 检查部署特性矩阵 --self-test 通过（正例 1 + 负例 ${badCases} 全部符合预期）`);
    return;
  }
  const { errors, stats } = await runRepoCheck();
  if (errors.length) {
    console.error(`✗ 部署特性矩阵 未通过（${errors.length} 项）：`);
    for (const e of errors) console.error(' - ' + e);
    process.exit(1);
  }
  console.log(`部署特性矩阵通过：${stats.forms} 种载体 × ${stats.topologies} 种拓扑；${stats.adapters} 个适配器实例模板；实例兼容 ${stats.compatible} compatible / ${stats.incompatible} incompatible / ${stats.unknown} unknown；组合规则 ${stats.rules} 条、规则样例 ${stats.ruleChecks} 条对账通过；特性 verified ${stats.verifiedFeatures} / planned ${stats.plannedFeatures}（planned 不冒充可用）`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cli().catch((err) => { console.error('✗ 检查部署特性矩阵 异常：' + err.message); process.exit(1); });
}
