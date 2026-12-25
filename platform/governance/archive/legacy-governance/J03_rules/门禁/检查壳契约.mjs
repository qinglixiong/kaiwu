#!/usr/bin/env node
// R-CN-24 壳槽位契约与能力声明（App Shell 契约）
//   1) A10 壳槽位契约唯一源合法：版本语义化、槽位 id 唯一 kebab-case、requiredSlots ⊆ slots；
//   2) 每套已登记壳（shells/<name>/passport.json）必须有 capabilities.json，过 schema，覆盖全部槽位、
//      无未知槽位、版本一致、adapter 合法；requiredSlots 必须 provided；degraded 必须显式指向 provided 目标槽；
//   3) 页面侧不得出现壳布局类 / 壳指令属性 / 壳节点查询（零容忍）；
//   3b) S45 完整形态：页面必须返回页面模型（覆盖率 100%），不得裸 VNode 直返；C05 不得残留 VNode/chrome 过渡分支；
//   3c) 壳声明的适配器必须在 C05 真实实现（native → ADAPTERS 注册 + 文件存在；未实现容器适配器禁止声明可用）；
//   4) A01 页面模型契约 schema 在位且无过渡字段 chrome；
//   5) S46 容器适配器类型契约（容器协议信封、7 项必测一致性项、桥接端口与测试骨架在位；生产启用清单为空时禁止壳声明容器适配器）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validate } from './lib/schema-lite.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../../../..');
const repoRoot = path.resolve(skeletonRoot, '..');
const A10 = path.join(skeletonRoot, 'design-system/A10_design_system');
const contractPath = path.join(A10, 'shells/contract/shell-contract.json');
const schemaPath = path.join(A10, 'shells/contract/shell-capabilities.schema.json');
const pageModelSchemaPath = path.join(skeletonRoot, 'app-shell/A01_view/contracts/page-model.schema.json');
const errors = [];

const readJson = (p, label) => {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { errors.push(`${label}: JSON 解析失败（${e.message}）`); return null; }
};

/* 可单测辅助：解析 look.css 头部“同目录 <file>.json”外观唯一源声明 */
export function parseLookCssSource(lookSrc) {
  const m = String(lookSrc || '').match(/同目录\s*([A-Za-z0-9_.-]+\.json)/);
  return m ? m[1] : null;
}

/* 可单测辅助：壳级能力 features 校验（未知能力 / 状态 / 降级指向）；返回错误字符串数组 */
export function validateShellFeatures(caps, contract) {
  const out = [];
  const featureCatalog = contract?.features || [];
  const featureIds = new Set(featureCatalog);
  const slotIds = new Set((contract?.slots || []).map((s) => s.id));
  const slots = caps?.slots || {};
  const features = caps?.features || {};
  for (const fk of Object.keys(features)) {
    if (!featureIds.has(fk)) out.push(`未知壳级能力 ${fk}（不在 shell-contract.json features 目录）`);
  }
  for (const [fid, fc] of Object.entries(features)) {
    if (!['provided', 'degraded', 'unsupported'].includes(fc?.state)) { out.push(`能力 ${fid} 状态非法`); continue; }
    if (fc.state === 'degraded') {
      const d = fc.degradation;
      const targetKnown = d && (slotIds.has(d.target) || featureIds.has(d.target));
      if (!d || !targetKnown) out.push(`能力 ${fid} 缺合法降级目标（须为已声明槽位或能力）`);
      else if (d.target === fid) out.push(`能力 ${fid} 不能降级到自身`);
      else {
        const targetState = slotIds.has(d.target) ? slots[d.target]?.state : features[d.target]?.state;
        if (targetState !== 'provided') out.push(`能力 ${fid} 降级目标 ${d.target} 必须为 provided`);
      }
    } else if (fc.degradation !== undefined) {
      out.push(`能力 ${fid} 非 degraded 却声明了 degradation`);
    }
  }
  return out;
}

/* 可单测辅助：扫描 platform 运行时壳客户端耦合；A10 shells/<kind>/src 为唯一合法宿主 */
const PLATFORM_COUPLING_PATTERNS = [
  { re: /\.hs-shell\b/, label: '.hs-shell 选择器' },
  { re: /#hs-rail\b/, label: '#hs-rail 节点查询' },
  { re: /--hs-c-shell-frame-rail-width/, label: '--hs-c-shell-frame-rail-width 耦合变量' },
];
export function scanPlatformShellCoupling(platformDir, { legalHostRoot = null, selfFile = null } = {}) {
  const hits = [];
  const skipDirs = new Set(['node_modules', '.git', 'tests', 'test', 'out', 'dist', 'fixtures']);
  const walk = (dir, out = []) => {
    if (!fs.existsSync(dir)) return out;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skipDirs.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, out);
      else if (/\.(mjs|js)$/.test(e.name)) out.push(p);
    }
    return out;
  };
  for (const file of walk(platformDir)) {
    if (selfFile && path.resolve(file) === path.resolve(selfFile)) continue;
    if (legalHostRoot && path.resolve(file).startsWith(path.resolve(legalHostRoot)) && file.includes(`${path.sep}src${path.sep}`)) continue;
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '');
      for (const { re, label } of PLATFORM_COUPLING_PATTERNS) {
        if (re.test(code)) hits.push({ file, line: i + 1, label });
      }
    });
  }
  return hits;
}

/* 1) 槽位契约 */
const contract = readJson(contractPath, 'shell-contract.json');
const schema = readJson(schemaPath, 'shell-capabilities.schema.json');
const baselineSlots = Array.isArray(contract?.baseline?.slots) ? contract.baseline.slots : [];
const baselineFeatures = Array.isArray(contract?.baseline?.features) ? contract.baseline.features : [];
if (contract) {
  if (contract.$schema !== 'a10/shell-contract@1') errors.push('shell-contract.json：$schema 须为 a10/shell-contract@1');
  if (!/^\d+\.\d+\.\d+$/.test(String(contract.version ?? ''))) errors.push('shell-contract.json：version 须为语义化版本 x.y.z');
  if (!Array.isArray(contract.slots) || !contract.slots.length) errors.push('shell-contract.json：slots 须非空数组');
  const ids = [];
  for (const s of contract.slots || []) {
    if (!/^[a-z][a-z0-9-]*$/.test(String(s?.id ?? ''))) errors.push(`shell-contract.json：槽位 id 非 kebab-case（${String(s?.id)}）`);
    if (ids.includes(s?.id)) errors.push(`shell-contract.json：槽位 id 重复（${s.id}）`);
    if (!['global', 'navigation', 'content'].includes(s?.group)) errors.push(`shell-contract.json：槽位 ${s?.id} group 非法`);
    if (!s?.label || !s?.description) errors.push(`shell-contract.json：槽位 ${s?.id} 缺 label/description`);
    ids.push(s?.id);
  }
  for (const r of contract.requiredSlots || []) if (!ids.includes(r)) errors.push(`shell-contract.json：requiredSlots 含未声明槽位 ${r}`);
  if (!(contract.requiredSlots || []).includes('main')) errors.push('shell-contract.json：requiredSlots 必须包含 main');
  if (contract.policies?.implicitFallback !== false) errors.push('shell-contract.json：policies.implicitFallback 必须为 false（缺槽不得静默降级）');
  if (contract.policies?.unknownSlot !== 'error') errors.push('shell-contract.json：policies.unknownSlot 必须为 error');
  if (contract.policies?.unknownFeature !== 'error') errors.push('shell-contract.json：policies.unknownFeature 必须为 error');
  if (contract.policies?.missingRequiredFeature !== 'error') errors.push('shell-contract.json：policies.missingRequiredFeature 必须为 error');
  if (contract.policies?.missingCapability !== 'preflight-block-and-runtime-error') errors.push('shell-contract.json：policies.missingCapability 必须为 preflight-block-and-runtime-error');
  const slotIdSet = new Set(ids);
  const featureIdSet = new Set(contract.features || []);
  if (!baselineSlots.length) errors.push('shell-contract.json：baseline.slots 须非空数组');
  for (const sid of baselineSlots) if (!slotIdSet.has(sid)) errors.push(`shell-contract.json：baseline.slots 含未声明槽位 ${sid}`);
  if (!baselineSlots.includes('main')) errors.push('shell-contract.json：baseline.slots 必须包含 main');
  if (!baselineFeatures.length) errors.push('shell-contract.json：baseline.features 须非空数组');
  for (const fid of baselineFeatures) if (!featureIdSet.has(fid)) errors.push(`shell-contract.json：baseline.features 含未声明能力 ${fid}`);
  const duties = Array.isArray(contract.baseline?.duties) ? contract.baseline.duties : [];
  if (!duties.length) errors.push('shell-contract.json：baseline.duties 须非空数组');
  const dutyIds = [];
  for (const d of duties) {
    if (!d?.id || !d?.label || !d?.requirement) errors.push(`shell-contract.json：baseline.duties 项缺 id/label/requirement（${String(d?.id)}）`);
    if (dutyIds.includes(d?.id)) errors.push(`shell-contract.json：baseline.duties id 重复（${d.id}）`);
    dutyIds.push(d?.id);
  }
  for (const [k, v] of Object.entries(contract.budgets || {})) {
    if (!Number.isInteger(v) || v <= 0) errors.push(`shell-contract.json：budgets.${k} 须为正整数（${String(v)}）`);
  }
  if (schema) {
    const req = schema.properties?.slots?.required;
    if (!Array.isArray(req) || req.length !== ids.length || ids.some((id) => !req.includes(id))) {
      errors.push('shell-capabilities.schema.json：slots.required 必须与槽位契约的槽位集合一一对应');
    }
    if (schema.properties?.slots?.additionalProperties !== false) errors.push('shell-capabilities.schema.json：slots 必须 additionalProperties:false');
  }
}

/* 2) 壳能力声明 */
const shellsDir = path.join(A10, 'shells');
const shells = fs.existsSync(shellsDir)
  ? fs.readdirSync(shellsDir, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(shellsDir, e.name, 'passport.json'))).map((e) => e.name).sort()
  : [];
const ids = new Set((contract?.slots || []).map((s) => s.id));
let declared = 0;
for (const name of shells) {
  const dir = path.join(shellsDir, name);
  const capPath = path.join(dir, 'capabilities.json');
  if (!fs.existsSync(capPath)) { errors.push(`shells/${name}：缺壳能力声明 capabilities.json`); continue; }
  const caps = readJson(capPath, `shells/${name}/capabilities.json`);
  if (!caps) continue;
  declared++;
  if (schema) for (const e of validate(caps, schema)) errors.push(`shells/${name}/capabilities.json：${e}`);
  if (caps.shell !== name) errors.push(`shells/${name}/capabilities.json：shell 字段（${caps.shell}）须等于目录名`);
  if (caps.contractVersion !== contract?.version) errors.push(`shells/${name}/capabilities.json：contractVersion 须等于契约版本 ${contract?.version}`);
  if (!(contract?.adapterKinds || []).includes(caps.adapter)) errors.push(`shells/${name}/capabilities.json：adapter 非法（${caps.adapter}）`);
  const slots = caps.slots || {};
  for (const k of Object.keys(slots)) if (!ids.has(k)) errors.push(`shells/${name}/capabilities.json：未知槽位 ${k}`);
  for (const id of ids) if (!(id in slots)) errors.push(`shells/${name}/capabilities.json：缺槽位声明 ${id}`);
  for (const req of contract?.requiredSlots || []) if (slots[req]?.state !== 'provided') errors.push(`shells/${name}/capabilities.json：必填槽位 ${req} 必须为 provided`);
  for (const [sid, cap] of Object.entries(slots)) {
    if (cap?.state === 'degraded') {
      const d = cap.degradation;
      if (!d || !ids.has(d.target)) errors.push(`shells/${name}：degraded 槽位 ${sid} 缺合法降级目标`);
      else if (slots[d.target]?.state !== 'provided') errors.push(`shells/${name}：degraded 槽位 ${sid} 的降级目标 ${d.target} 必须为 provided`);
      else if (d.target === sid) errors.push(`shells/${name}：degraded 槽位 ${sid} 不能降级到自身`);
    } else if (cap?.degradation !== undefined) {
      errors.push(`shells/${name}：槽位 ${sid} 非 degraded 却声明了 degradation`);
    }
  }
  // 2a) look.css 头部“同目录 <file>.json”外观唯一源必须真实存在（抓 console 死引用）
  const lookPath = path.join(dir, 'look.css');
  if (!fs.existsSync(lookPath)) errors.push(`shells/${name}：缺 look.css`);
  else {
    const declared = parseLookCssSource(fs.readFileSync(lookPath, 'utf8'));
    if (!declared) errors.push(`shells/${name}/look.css：头部注释未声明“同目录 <file>.json”外观唯一源`);
    else if (!fs.existsSync(path.join(dir, declared))) errors.push(`shells/${name}/look.css：声明的同目录源 ${declared} 不存在（死引用）`);
  }
  // 2c) 壳级能力 features：未知能力 / 降级指向校验（向后兼容：features 可选）
  for (const e of validateShellFeatures(caps, contract)) errors.push(`shells/${name}/capabilities.json：${e}`);
  // 2d) 平台底线（baseline）：底线槽位/能力不得 unsupported、不得缺声明（与 C05 loadShellCapabilities 同判据）
  for (const sid of baselineSlots) {
    const cap = slots[sid];
    if (!cap) errors.push(`shells/${name}/capabilities.json：缺底线槽位 ${sid}`);
    else if (cap.state === 'unsupported') errors.push(`shells/${name}/capabilities.json：底线槽位 ${sid} 不得 unsupported`);
  }
  for (const fid of baselineFeatures) {
    const fc = caps.features?.[fid];
    if (!fc) errors.push(`shells/${name}/capabilities.json：缺底线能力 ${fid}（baseline.features 必须显式声明）`);
    else if (fc.state === 'unsupported') errors.push(`shells/${name}/capabilities.json：底线能力 ${fid} 不得 unsupported`);
  }
}


/* 2b) 壳适配器必须声明并实现能力（S45：禁止只声明不实现或静默回落） */
const portPath = path.join(skeletonRoot, 'host/C05_composition_root/src/app/shell-port.mjs');
const portSrc = fs.existsSync(portPath) ? fs.readFileSync(portPath, 'utf8') : '';
if (!portSrc) errors.push('C05 shell-port.mjs 不存在');
const adaptersBlock = portSrc.match(/const ADAPTERS = \{([\s\S]*?)\};/)?.[1] ?? '';
let implementedAdapters = 0;
const adapterFiles = new Set();
for (const name of shells) {
  const capPath = path.join(shellsDir, name, 'capabilities.json');
  if (!fs.existsSync(capPath)) continue;
  const caps = readJson(capPath, `shells/${name}/capabilities.json`);
  if (!caps) continue;
  if (caps.adapter !== 'native') {
    errors.push(`shells/${name}：声明 adapter=${caps.adapter}，但容器适配器尚未按 S46 规程实现与验收，禁止声明可用`);
    continue;
  }
  const binding = adaptersBlock.match(new RegExp(`(?:^|[,{\\s])${name}\\s*:\\s*([A-Za-z_$][\\w$]*)`, 'm'))?.[1];
  if (!binding) { errors.push(`shells/${name}：声明 adapter=native，但 C05 shell-port.mjs 的 ADAPTERS 未注册该壳适配器`); continue; }
  const imp = portSrc.match(new RegExp(`import\\s*\\{[^}]*\\b${binding}\\b[^}]*\\}\\s*from\\s*['"]([^'"]+)['"]`));
  if (!imp) { errors.push(`shells/${name}：ADAPTERS.${name} 绑定的 ${binding} 未从模块导入（禁止内联假实现）`); continue; }
  const adapterFile = path.resolve(path.dirname(portPath), imp[1]);
  if (!fs.existsSync(adapterFile)) { errors.push(`shells/${name}：适配器实现文件不存在（${path.relative(repoRoot, adapterFile)}）`); continue; }
  adapterFiles.add(adapterFile);
  const adapterSrc = fs.readFileSync(adapterFile, 'utf8');
  if (!new RegExp(`export\\s+(?:function|const)\\s+${binding}\\b`).test(adapterSrc)) { errors.push(`shells/${name}：适配器模块 ${path.relative(repoRoot, adapterFile)} 未导出 ${binding}`); continue; }
  implementedAdapters++;
}

/* 2e) 体量预算门禁（上限取自 contract.budgets；文件存在时才比对）：超限写入 errors（含实际字节/上限） */
const budgetChecks = [];
const checkBudget = (file, key, label) => {
  const limit = contract?.budgets?.[key];
  if (!Number.isInteger(limit) || limit <= 0) return;
  if (!fs.existsSync(file)) return;
  const bytes = fs.statSync(file).size;
  if (bytes > limit) errors.push(`${label}：体量预算超限（${bytes} 字节 / 上限 ${limit} 字节）`);
  budgetChecks.push({ rel: path.relative(repoRoot, file), bytes, limit });
};
checkBudget(contractPath, 'contractBytes', 'shell-contract.json');
checkBudget(schemaPath, 'capabilitiesSchemaBytes', 'shell-capabilities.schema.json');
for (const name of shells) {
  checkBudget(path.join(shellsDir, name, 'capabilities.json'), 'capabilitiesBytes', `shells/${name}/capabilities.json`);
  checkBudget(path.join(shellsDir, name, 'look.css'), 'lookCssBytes', `shells/${name}/look.css`);
}
for (const f of adapterFiles) checkBudget(f, 'adapterBytes', path.relative(repoRoot, f));
checkBudget(portPath, 'shellPortBytes', 'C05 shell-port.mjs');
checkBudget(path.join(A10, 'shells/contract/capability-matrix.md'), 'matrixBytes', 'shells/contract/capability-matrix.md');
checkBudget(path.join(skeletonRoot, 'quality/I03_test/tests/shell-parity.test.mjs'), 'parityTestBytes', 'quality/I03_test/tests/shell-parity.test.mjs');
// 禁止过渡分支回潮（S45）：C05/A01 不得恢复裸 VNode 适配或 chrome 过渡字段
for (const rel of ['host/C05_composition_root/src/app/shell-port.mjs', 'host/C05_composition_root/src/app/shell.mjs', 'host/C05_composition_root/src/app/shell-cooladmin.mjs']) {
  const src = fs.readFileSync(path.join(skeletonRoot, rel), 'utf8');
  if (/chrome\s*===\s*['"]content['"]|chrome\s*:\s*['"]content['"]|\bisVNode\s*\(/.test(src)) errors.push(`${rel}：残留已废弃的 VNode/chrome 过渡分支（R-CN-24・S45）`);
}

/* 3) 页面侧壳耦合扫描（禁止壳布局类 / 壳指令属性 / 壳节点查询；存量 0） */
const SHELL_CLASS = /\bhs-(?:shell|rail|topbar|topbar-band|tabstrip|tabbar|center|canvas|body|main-col|right|drawer|status|bottom-wrap|dash-fragment|dash-page-scroll|dash-page-scroll-body|page|page-head|page-titles|page-desc|page-actions|page-body)\b/;
const SHELL_DIRECTIVE = /data-shell-(?:action|insert)/;
const SHELL_QUERY = /(?:querySelector|querySelectorAll|closest)\(\s*['"`][^'"`]*\.hs-(?:shell|rail|main|drawer|topbar)/;
const projectsDir = path.join(repoRoot, 'projects');
let scannedFiles = 0;
const walk = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'tests', 'assets'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.mjs')) out.push(p);
  }
  return out;
};
for (const file of walk(projectsDir)) {
  scannedFiles++;
  const rel = path.relative(repoRoot, file);
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, '');
    if (SHELL_CLASS.test(code)) errors.push(`${rel}:${i + 1} 页面侧出现壳布局类（R-CN-24）`);
    if (SHELL_DIRECTIVE.test(code)) errors.push(`${rel}:${i + 1} 页面侧出现壳指令属性（R-CN-24）`);
    if (SHELL_QUERY.test(code)) errors.push(`${rel}:${i + 1} 页面侧直接查询壳节点（R-CN-24）`);
  });
}

/* 3d) platform 运行时壳客户端耦合扫描：A10 shells/<kind>/src 适配器目录是唯一合法宿主；
   其余 platform 源码出现裸 .hs-shell / #hs-rail / --hs-c-shell-frame-rail-width 即红。 */
const platformCouplingHits = scanPlatformShellCoupling(skeletonRoot, {
  legalHostRoot: path.join(A10, 'shells'),
  selfFile: path.join(here, '检查壳契约.mjs'),
});
for (const hit of platformCouplingHits) {
  errors.push(`${path.relative(repoRoot, hit.file)}:${hit.line} platform 运行时出现壳客户端耦合（${hit.label}）；壳行为唯一合法宿主为 A10 shells/<kind>/src 适配器（R-CN-24）`);
}

/* 3e) 页面侧静态预检：requiredFeatures 声明对壳供给的预拦截（与 C05 preflightShell 同判据） */
const FEATURES_RE = /requiredFeatures\s*:\s*\[([^\]]*)\]/g;
const LITERAL_STRING_RE = /^(['"])([^'"]*)\1$/;
const preflightSkipDirs = new Set(['node_modules', '.git', 'tests', 'test', 'out', 'assets']);
const walkPreflight = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (preflightSkipDirs.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkPreflight(p, out);
    else if (e.name.endsWith('.mjs')) out.push(p);
  }
  return out;
};
const readProjectShell = (projDir) => {
  const pj = path.join(projDir, 'project.json');
  try {
    const j = JSON.parse(fs.readFileSync(pj, 'utf8'));
    if (j?.shell) return String(j.shell);
  } catch { /* 落到全局 shell.config.mjs */ }
  const cfg = path.join(repoRoot, 'shell.config.mjs');
  if (fs.existsSync(cfg)) {
    const m = fs.readFileSync(cfg, 'utf8').match(/design\s*:\s*\{[\s\S]*?shell\s*:\s*['"]([^'"]+)['"]/);
    if (m) return m[1];
  }
  return 'console';
};
const featureCatalog = new Set(contract?.features || []);
const capsByShell = new Map();
for (const name of shells) {
  const cp = path.join(shellsDir, name, 'capabilities.json');
  if (fs.existsSync(cp)) capsByShell.set(name, readJson(cp, `shells/${name}/capabilities.json`));
}
let preflightFiles = 0;
let preflightHits = 0;
const projectsRoot = path.join(repoRoot, 'projects');
if (fs.existsSync(projectsRoot)) {
  for (const proj of fs.readdirSync(projectsRoot, { withFileTypes: true })) {
    if (!proj.isDirectory()) continue;
    const projDir = path.join(projectsRoot, proj.name);
    const shell = readProjectShell(projDir);
    const projCaps = capsByShell.get(shell) || null;
    const files = [];
    for (const sub of ['modules', 'shared']) {
      const subDir = path.join(projDir, sub);
      if (fs.existsSync(subDir)) files.push(...walkPreflight(subDir));
    }
    for (const file of files) {
      preflightFiles++;
      const rel = path.relative(repoRoot, file);
      const src = fs.readFileSync(file, 'utf8');
      for (const m of src.matchAll(FEATURES_RE)) {
        const tokens = m[1].split(',').map((t) => t.trim()).filter(Boolean);
        const literals = [];
        let dynamic = false;
        for (const tok of tokens) {
          const inner = tok.match(LITERAL_STRING_RE);
          if (!inner) { dynamic = true; break; }
          literals.push(inner[2]);
        }
        if (dynamic) continue; // 含非引号 token 的动态写法不报错
        for (const feat of literals) {
          preflightHits++;
          if (!featureCatalog.has(feat)) {
            errors.push(`项目 ${proj.name} 页面 ${rel} 所需能力 ${feat} 不在 shell-contract.json features 目录（未知能力）`);
            continue;
          }
          const state = projCaps?.features?.[feat]?.state;
          if (state === 'unsupported' || state === undefined) {
            errors.push(`项目 ${proj.name} 页面 ${rel} 所需能力 ${feat} 不被壳 ${shell} 支持（切壳预检拦截）`);
          }
        }
      }
    }
  }
}


/* 3b) 视图模型覆盖率 100%：每个项目前端必须有「视图模型 + 渲染」分离，视图模型保持纯函数（不碰 DOM/网络/存储） */
/* 历史宿主装配形态（modules 下的 view.mjs）若仍存在，继续按页面模型契约校验；两种形态都覆盖才算通过。 */
const PAGE_MODEL_TOKEN = /\b(?:createPageModel|pageModel|renderDesignPage|renderHelpPage|listPageModel)\b/;
const RAW_VNODE_RETURN = /(?:^|\s)return\s+h\s*\(/m;
const VIEW_MODEL_FORBIDDEN = [
  [/\bdocument\b/, 'document（视图模型不得触碰 DOM）'],
  [/\bwindow\b/, 'window（视图模型不得触碰浏览器全局）'],
  [/\bfetch\s*\(/, 'fetch（视图模型不得直接发网络请求）'],
  [/\blocalStorage\b|\bsessionStorage\b/, 'localStorage/sessionStorage（视图模型不得直接读写存储）'],
];
/* 3b 负例自测：检测器本身必须对 DOM/网络/存储写入报警，防止纯正则空跑（ADR-0067 双形态覆盖） */
const checkViewModelPurity = (src) => VIEW_MODEL_FORBIDDEN.filter(([re]) => re.test(src)).map(([, why]) => why);
for (const [snippet, mustHit] of [
  ['export function vm() { document.getElementById("x").innerHTML = "y"; }', 1],
  ['export function vm() { return window.location.href; }', 1],
  ['export function vm() { return fetch("/api"); }', 1],
  ['export function vm() { return localStorage.getItem("k"); }', 1],
  ['export function vm(items) { return { rows: items.map((x) => ({ id: x.id })) }; }', 0],
]) {
  const hits = checkViewModelPurity(snippet).length;
  if ((hits > 0 ? 1 : 0) !== mustHit) {
    console.error(`✗ 3b 视图模型纯函数检测器负例自测失败：${snippet.slice(0, 60)}（期望 ${mustHit ? '报警' : '放行'}，实际 ${hits} 条）`);
    process.exit(1);
  }
}
const walkViews = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'tests', 'assets', 'out', '.local', 'dist'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkViews(p, out);
    else if (e.name === 'view.mjs' && p.includes(`${path.sep}modules${path.sep}`)) out.push(p);
  }
  return out;
};
let viewFiles = 0;
let pageModelViews = 0;
const viewViolations = [];
for (const file of walkViews(path.join(repoRoot, 'projects'))) {
  viewFiles++;
  const rel = path.relative(repoRoot, file);
  const src = fs.readFileSync(file, 'utf8');
  const ok = PAGE_MODEL_TOKEN.test(src) && !RAW_VNODE_RETURN.test(src);
  if (ok) pageModelViews++;
  else viewViolations.push(`${rel}：页面视图未返回页面模型（必须使用创建页面模型 / 声明式页面模型助手）${RAW_VNODE_RETURN.test(src) ? '，且存在裸 return h(...)' : ''}`);
}
for (const v of viewViolations.slice(0, 20)) errors.push(`${v}（R-CN-24・S45 页面模型覆盖）`);

const projectDirs = fs.existsSync(path.join(repoRoot, 'projects'))
  ? fs.readdirSync(path.join(repoRoot, 'projects'), { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name)
  : [];
let viewModelPairs = 0;
for (const proj of projectDirs) {
  const frontend = path.join(repoRoot, 'projects', proj, 'frontend');
  if (!fs.existsSync(frontend)) { errors.push(`项目 ${proj} 缺 frontend 目录（R-CN-24・视图模型覆盖）`); continue; }
  const files = fs.readdirSync(frontend).filter((f) => f.endsWith('.ts') || f.endsWith('.mjs'));
  const models = files.filter((f) => /view-model(\.d)?\.(ts|mjs)$/.test(f));
  const renders = files.filter((f) => /render(\.d)?\.(ts|mjs)$/.test(f));
  if (!models.length) errors.push(`项目 ${proj} 缺视图模型模块（frontend/*view-model.ts）：页面结构必须由纯函数视图模型产出（R-CN-24・视图模型覆盖）`);
  if (!renders.length) errors.push(`项目 ${proj} 缺渲染模块（frontend/*render.ts）：DOM 组装只允许出现在渲染层（R-CN-24・视图模型覆盖）`);
  for (const m of models) {
    if (m.endsWith('.d.ts')) continue;
    viewModelPairs++;
    const rel = path.join('projects', proj, 'frontend', m);
    const src = fs.readFileSync(path.join(frontend, m), 'utf8');
    for (const why of checkViewModelPurity(src)) errors.push(`${rel}：${why}（R-CN-24・视图模型纯函数）`);
  }
}
if (!viewFiles && !viewModelPairs) errors.push('未扫描到任何页面视图或视图模型（页面模型覆盖检查异常）');

/* 4) A01 页面模型契约 schema 在位 */
const pmSchema = readJson(pageModelSchemaPath, 'A01 page-model.schema.json');
if (pmSchema) {
  if (pmSchema.$schema !== 'https://json-schema.org/draft/2020-12/schema') errors.push('page-model.schema.json：$schema 非 JSON Schema 2020-12');
  for (const k of ['id', 'title', 'content']) if (!(pmSchema.required || []).includes(k)) errors.push(`page-model.schema.json：required 缺 ${k}`);
  if (pmSchema.additionalProperties !== false) errors.push('page-model.schema.json：顶层必须 additionalProperties:false（禁止夹带壳私有字段）');
  if ('chrome' in (pmSchema.properties || {})) errors.push('page-model.schema.json：残留已废弃的 chrome 过渡字段（S45 清除）');
  if ((pmSchema.required || []).includes('chrome')) errors.push('page-model.schema.json：required 不得再包含 chrome');
}

/* 5) S46 容器适配器类型契约（Web Component / iframe 仅保留类型空位，生产启用须过接入规程） */
const containerContractPath = path.join(A10, 'shells/contract/container-adapter.contract.json');
const containerContract = readJson(containerContractPath, 'container-adapter.contract.json');
const CONFORMANCE_IDS = ['route-sync', 'focus-management', 'a11y-semantics', 'theme-token-bridge', 'overlay-stacking', 'lifecycle-destroy', 'error-isolation'];
if (containerContract) {
  if (containerContract.$schema !== 'a10/container-adapter-contract@1') errors.push('container-adapter.contract.json：$schema 须为 a10/container-adapter-contract@1');
  if (!/^\d+\.\d+\.\d+$/.test(String(containerContract.version ?? ''))) errors.push('container-adapter.contract.json：version 须为语义化版本 x.y.z');
  const declaredKinds = (contract?.adapterKinds || []).filter((k) => k !== 'native').sort();
  const containerKinds = Array.isArray(containerContract.adapterKinds) ? [...containerContract.adapterKinds].sort() : [];
  if (JSON.stringify(containerKinds) !== JSON.stringify(declaredKinds)) errors.push('container-adapter.contract.json：adapterKinds 必须与 shell-contract 的非 native 适配器类型一一对应');
  if (!Array.isArray(containerContract.productionEnabled)) errors.push('container-adapter.contract.json：productionEnabled 须为数组');
  else for (const k of containerContract.productionEnabled) if (!containerKinds.includes(k)) errors.push(`container-adapter.contract.json：productionEnabled 含未知类型 ${k}`);
  const p = containerContract.protocol || {};
  if (p.channel !== 'kaiwu:shell') errors.push('container-adapter.contract.json：protocol.channel 须为 kaiwu:shell');
  if (!/^\d+\.\d+\.\d+$/.test(String(p.version ?? ''))) errors.push('container-adapter.contract.json：protocol.version 须为语义化版本');
  for (const f of ['channel', 'protocolVersion', 'direction', 'type', 'payload']) if (!(p.requiredFields || []).includes(f)) errors.push(`container-adapter.contract.json：protocol.requiredFields 缺 ${f}`);
  const hostTypes = Array.isArray(p.hostToContainer) ? p.hostToContainer : [];
  const containerTypes = Array.isArray(p.containerToHost) ? p.containerToHost : [];
  for (const t of ['init', 'route.sync', 'theme.sync', 'a11y.sync', 'focus.request', 'overlay.sync', 'destroy']) if (!hostTypes.includes(t)) errors.push(`container-adapter.contract.json：hostToContainer 缺 ${t}`);
  for (const t of ['ready', 'route.change', 'error']) if (!containerTypes.includes(t)) errors.push(`container-adapter.contract.json：containerToHost 缺 ${t}`);
  const overlap = hostTypes.filter((t) => containerTypes.includes(t));
  if (overlap.length) errors.push(`container-adapter.contract.json：双向消息类型冲突（${overlap.join(', ')}）`);
  const conf = Array.isArray(containerContract.conformance) ? containerContract.conformance : [];
  const confIds = conf.map((c) => c?.id);
  for (const id of CONFORMANCE_IDS) if (!confIds.includes(id)) errors.push(`container-adapter.contract.json：conformance 缺必测项 ${id}`);
  if (confIds.length !== CONFORMANCE_IDS.length) errors.push(`container-adapter.contract.json：conformance 须恰好 ${CONFORMANCE_IDS.length} 项（实际 ${confIds.length}）`);
  for (const c of conf) if (!c?.label || !c?.requirement) errors.push(`container-adapter.contract.json：conformance ${String(c?.id)} 缺 label/requirement`);
  const bridgeFile = path.join(skeletonRoot, 'host/C05_composition_root/src/app/container-adapter.mjs');
  if (!fs.existsSync(bridgeFile)) errors.push('C05 容器桥接端口 container-adapter.mjs 不存在');
  else if (!/export\s+function\s+createContainerBridge\b/.test(fs.readFileSync(bridgeFile, 'utf8'))) errors.push('C05 container-adapter.mjs 未导出 createContainerBridge');
  const protoFile = path.join(skeletonRoot, 'app-shell/A01_view/src/container-adapter.mjs');
  if (!fs.existsSync(protoFile)) errors.push('A01 容器协议模块 container-adapter.mjs 不存在');
  else if (!/export\s+function\s+validateContainerEnvelope\b/.test(fs.readFileSync(protoFile, 'utf8'))) errors.push('A01 container-adapter.mjs 未导出 validateContainerEnvelope');
  const sampleTest = path.join(skeletonRoot, 'quality/I03_test/tests/container-adapter-contract.test.mjs');
  if (!fs.existsSync(sampleTest)) errors.push('I03 缺容器适配器契约测试骨架 container-adapter-contract.test.mjs');
  else {
    const testSrc = fs.readFileSync(sampleTest, 'utf8');
    for (const id of CONFORMANCE_IDS) if (!testSrc.includes(id)) errors.push(`I03 容器适配器契约测试未覆盖必测项 ${id}`);
  }
  if (Array.isArray(containerContract.productionEnabled) && containerContract.productionEnabled.length === 0) {
    for (const name of shells) {
      const capPath = path.join(shellsDir, name, 'capabilities.json');
      if (!fs.existsSync(capPath)) continue;
      const caps = readJson(capPath, `shells/${name}/capabilities.json`);
      if (caps && containerKinds.includes(caps.adapter)) errors.push(`shells/${name}：声明容器适配器 ${caps.adapter}，但 productionEnabled 为空（禁止未验收的容器适配器上线）`);
    }
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  if (errors.length) {
    console.error('✗ R-CN-24 壳槽位契约门禁未通过：');
    for (const e of errors.slice(0, 30)) console.error(' - ' + e);
    if (errors.length > 30) console.error(` - …另有 ${errors.length - 30} 项`);
    process.exit(1);
  }
  const maxBudget = budgetChecks.slice().sort((a, b) => b.bytes / b.limit - a.bytes / a.limit)[0];
  const budgetSummary = maxBudget ? `${(maxBudget.bytes / maxBudget.limit * 100).toFixed(1)}%（${maxBudget.rel}）` : '—';
  console.log(`✓ R-CN-24 壳槽位契约：契约 v${contract?.version ?? '?'}（${ids.size} 槽）· 壳清单 ${shells.join('、')} · 底线槽位 ${baselineSlots.length} · ${declared} 套壳能力声明完整 · ${implementedAdapters} 个 native 适配器已注册实现 · 容器适配器契约 v${containerContract?.version ?? '?'}（7 项必测，生产启用 ${containerContract?.productionEnabled?.length ?? 0} 类）· 页面侧壳耦合扫描 ${scannedFiles} 文件 0 处 · platform 运行时壳耦合扫描 ${platformCouplingHits.length} 处 · 预算最大占用 ${budgetSummary} · 静态预检 ${preflightFiles} 文件 ${preflightHits} 处 · 页面模型覆盖 ${pageModelViews}/${viewFiles}${viewFiles ? '' : '（历史形态已迁移）'} · 视图模型 ${viewModelPairs} 个（纯函数 0 违规）`);
}

export { errors as shellContractErrors };
