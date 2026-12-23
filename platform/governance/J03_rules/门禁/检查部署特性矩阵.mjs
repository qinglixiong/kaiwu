#!/usr/bin/env node
// R-DEP-01 部署特性矩阵单一真源校验（schema kaiwu.deploy-matrix/1，两轴+兼容性判定）
// 真源：platform/governance/J02_docs/部署特性矩阵.json
// 口径：部署形态只声明「宿主提供什么」（hostingForms[].provides），适配器只声明「我需要什么」（adapters[].requires）；
//       兼容性不手写死，由本门禁按「provides ⊇ requires」计算（compatible | incompatible | unknown），
//       并逐项与矩阵里的 compatibility 对账；compatible 且 verified 的适配器必须挂真实存在的测试文件。
// 校验：
//  1) schema / 顶层字段 / 日期格式 / truthSources 存在；
//  2) hostingForms 六种（与 deployment.mjs 的 DEPLOYMENT_KINDS 一致）逐项校验 provides 形状与来源、limits、tests；
//  3) adapters 的 port/requires/limits/contractTest/status 形状；verified 必挂真实存在的 contractTest；
//     store 覆盖 E04 index 导出的全部适配器模块、auth 覆盖 F04 index 导出的全部认证模块，mail/objectStorage 必填 id 在位；
//  4) compatibility 覆盖全部 (form, adapter) 组合且 verdict 必须等于按规则算出的结果；
//  5) features 九项齐全，status 只能是 verified（必须挂真实存在的测试文件）或 planned（必须写未验证说明）。
// 用法：node governance/J03_rules/门禁/检查部署特性矩阵.mjs [--self-test]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PLATFORM_ROOT = path.resolve(here, '../../..');
export const REPO_ROOT = path.resolve(PLATFORM_ROOT, '..');

export const MATRIX_REL = 'platform/governance/J02_docs/部署特性矩阵.json';
export const MATRIX_SCHEMA = 'kaiwu.deploy-matrix/1';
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
export const CORE_PORTS = Object.freeze(['store', 'auth', 'mail', 'objectStorage']);
export const MAIL_REQUIRED_IDS = Object.freeze(['http', 'smtp']);
export const OBJECT_STORE_REQUIRED_IDS = Object.freeze(['memory', 'fs', 's3']);

const TOP_KEYS = new Set(['schema', 'updated', 'description', 'truthSources', 'hostingForms', 'adapters', 'compatibility', 'features']);
const E04_HELPER_MODULES = new Set(['index.mjs', 'list.mjs', 'versioning.mjs', 'outbox-store.mjs', 'sql-helpers.mjs', 'capabilities.mjs']);
const F04_HELPER_MODULES = new Set(['index.mjs', 'policy.mjs', 'service.mjs', 'memory-helpers.mjs', 'betterauth-helpers.mjs', 'kv-store.mjs', 'mfa.mjs', 'tokens.mjs']);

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

/** 读取真实仓库事实：部署形态名单/标签 + E04/F04 适配器模块清单。 */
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
 * 兼容性判定规则：provides ⊇ requires。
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

/** 计算全部 (form, adapter) 组合的兼容性表（门禁口径，不信任手写）。 */
export function buildCompatibility(forms, adapters) {
  const out = [];
  for (const form of forms) {
    for (const adapter of adapters) {
      out.push({ form: form.id, adapter: adapter.id, port: adapter.port, verdict: compatibilityFor(form.provides, adapter.requires) });
    }
  }
  return out;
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

  /* —— 轴一：hostingForms（宿主声明它提供什么） —— */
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

  /* —— 轴二：adapters（适配器声明它需要什么） —— */
  const adapters = [];
  const byPort = {};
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
      const have = new Set(byPort.store.map((a) => a.module));
      for (const need of dataModules) if (!have.has(need)) errors.push(`adapters[port=store] 未覆盖 E04 适配器模块：${need}`);
      for (const m of have) if (isNonEmptyString(m) && !dataModules.includes(m)) errors.push(`adapters[port=store] 含非 E04 index 导出的适配器模块：${m}`);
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
  }

  /* —— 兼容性：门禁按 provides ⊇ requires 计算，并与矩阵 compatibility 逐项对账 —— */
  let compatStats = { compatible: 0, incompatible: 0, unknown: 0 };
  if (forms.length && adapters.length) {
    const expected = buildCompatibility(forms, adapters);
    const expectedMap = new Map(expected.map((c) => [`${c.form}:${c.port}:${c.adapter}`, c]));
    if (!Array.isArray(matrix.compatibility)) {
      errors.push('compatibility 必须是数组（由门禁按 provides ⊇ requires 计算后登记，不得手写死）');
    } else {
      const seen = new Set();
      for (const [i, c] of matrix.compatibility.entries()) {
        const tag = `compatibility[${i}]`;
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
      for (const key of expectedMap.keys()) if (!seen.has(key)) errors.push(`compatibility 缺少组合：${key}`);
    }
    for (const c of expected) compatStats[c.verdict]++;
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
      adapters: adapters.length,
      compatible: compatStats.compatible,
      incompatible: compatStats.incompatible,
      unknown: compatStats.unknown,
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
  const findAdapter = (m, port, id) => m.adapters.find((a) => a.port === port && a.id === id);
  const findCompat = (m, form, port, id) => m.compatibility.find((c) => c.form === form && c.port === port && c.adapter === id);

  const badCases = [
    ['schema 非 kaiwu.deploy-matrix/1', (m) => { m.schema = 'other/1'; }],
    ['缺一种部署形态（edge）', (m) => { m.hostingForms = m.hostingForms.filter((f) => f.id !== 'edge'); }],
    ['多一种未登记形态', (m) => { m.hostingForms.push(structuredClone(findForm(m, 'vm'))); m.hostingForms.at(-1).id = 'mars'; }],
    ['形态 label 与 deployment.mjs 不一致', (m) => { findForm(m, 'vm').label = '自造形态名'; }],
    ['processModel 非法', (m) => { findForm(m, 'serverless').provides.processModel = 'forever'; }],
    ['provides 能力值非法（既非布尔也非 unknown）', (m) => { findForm(m, 'vm').provides.persistentFs = 'maybe'; }],
    ['provides 缺必填能力键（outboundTcp）', (m) => { delete findForm(m, 'static').provides.outboundTcp; }],
    ['宿主 limits 为空', (m) => { findForm(m, 'edge').provides.limits = {}; }],
    ['宿主 source 缺失（来处不明）', (m) => { delete findForm(m, 'serverless').source; }],
    ['宿主 tests 指向不存在路径', (m) => { findForm(m, 'paas').tests = ['platform/does-not-exist.test.mjs']; }],
    ['适配器 requires 引用未声明的能力键', (m) => { findAdapter(m, 'store', 'postgres').requires.quantum = true; }],
    ['store 适配器未覆盖 E04（删 memory）', (m) => { m.adapters = m.adapters.filter((a) => !(a.port === 'store' && a.id === 'memory')); }],
    ['verified 适配器缺 contractTest', (m) => { findAdapter(m, 'store', 'memory').contractTest = ''; }],
    ['verified 适配器 contractTest 不存在', (m) => { findAdapter(m, 'store', 'sqlite').contractTest = 'platform/nope/x.test.mjs'; }],
    ['planned 适配器被标成 verified 却没有真实测试（kv 认证）', (m) => { const a = findAdapter(m, 'auth', 'kv'); a.status = 'verified'; a.contractTest = 'platform/iam/F04_auth/tests/kv-auth-not-yet.test.mjs'; }],
    ['适配器 status 非法（done）', (m) => { findAdapter(m, 'store', 'memory').status = 'done'; }],
    ['planned 适配器缺 notes', (m) => { const a = findAdapter(m, 'store', 'memory'); a.status = 'planned'; delete a.notes; }],
    ['mail 缺必填适配器登记（smtp）', (m) => { m.adapters = m.adapters.filter((a) => !(a.port === 'mail' && a.id === 'smtp')); }],
    ['compatibility 手写 verdict 与规则不一致（static×local 应为 compatible）', (m) => { findCompat(m, 'static', 'store', 'local').verdict = 'incompatible'; }],
    ['compatibility 缺少组合', (m) => { m.compatibility = m.compatibility.slice(1); }],
    ['compatibility verdict 非法', (m) => { findCompat(m, 'vm', 'store', 'memory').verdict = 'maybe'; }],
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
  console.log(`部署特性矩阵通过：${stats.forms} 种宿主形态；${stats.adapters} 个适配器；兼容性 ${stats.compatible} compatible / ${stats.incompatible} incompatible / ${stats.unknown} unknown；特性 verified ${stats.verifiedFeatures} / planned ${stats.plannedFeatures}（planned 不冒充可用）`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cli().catch((err) => { console.error('✗ 检查部署特性矩阵 异常：' + err.message); process.exit(1); });
}
