#!/usr/bin/env node
// R-CN-24 壳槽位契约与能力声明（App Shell 契约）
//   1) A10 壳槽位契约唯一源合法：版本语义化、槽位 id 唯一 kebab-case、requiredSlots ⊆ slots；
//   2) 每套已登记壳（shells/<name>/passport.json）必须有 capabilities.json，过 schema，覆盖全部槽位、
//      无未知槽位、版本一致、adapter 合法；requiredSlots 必须 provided；degraded 必须显式指向 provided 目标槽；
//   3) 页面侧不得出现壳布局类 / 壳指令属性 / 壳节点查询（零容忍）；
//   3b) S45 完整形态：页面必须返回页面模型（覆盖率 100%），不得裸 VNode 直返；C05 不得残留 VNode/chrome 过渡分支；
//   3c) 壳声明的适配器必须在 C05 真实实现（native → ADAPTERS 注册 + 文件存在；未实现容器适配器禁止声明可用）；
//   4) A01 页面模型契约 schema 在位且无过渡字段 chrome。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from './lib/schema-lite.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../..');
const repoRoot = path.resolve(skeletonRoot, '..');
const A10 = path.join(skeletonRoot, 'A_client/A10_design_system');
const contractPath = path.join(A10, 'shells/contract/shell-contract.json');
const schemaPath = path.join(A10, 'shells/contract/shell-capabilities.schema.json');
const pageModelSchemaPath = path.join(skeletonRoot, 'A_client/A01_view/contracts/page-model.schema.json');
const errors = [];

const readJson = (p, label) => {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { errors.push(`${label}: JSON 解析失败（${e.message}）`); return null; }
};

/* 1) 槽位契约 */
const contract = readJson(contractPath, 'shell-contract.json');
const schema = readJson(schemaPath, 'shell-capabilities.schema.json');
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
}


/* 2b) 壳适配器必须声明并实现能力（S45：禁止只声明不实现或静默回落） */
const portPath = path.join(skeletonRoot, 'C_application/C05_composition_root/src/app/shell-port.mjs');
const portSrc = fs.existsSync(portPath) ? fs.readFileSync(portPath, 'utf8') : '';
if (!portSrc) errors.push('C05 shell-port.mjs 不存在');
const adaptersBlock = portSrc.match(/const ADAPTERS = \{([\s\S]*?)\};/)?.[1] ?? '';
let implementedAdapters = 0;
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
  const adapterSrc = fs.readFileSync(adapterFile, 'utf8');
  if (!new RegExp(`export\\s+(?:function|const)\\s+${binding}\\b`).test(adapterSrc)) { errors.push(`shells/${name}：适配器模块 ${path.relative(repoRoot, adapterFile)} 未导出 ${binding}`); continue; }
  implementedAdapters++;
}
// 禁止过渡分支回潮（S45）：C05/A01 不得恢复裸 VNode 适配或 chrome 过渡字段
for (const rel of ['C_application/C05_composition_root/src/app/shell-port.mjs', 'C_application/C05_composition_root/src/app/shell.mjs', 'C_application/C05_composition_root/src/app/shell-cooladmin.mjs']) {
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


/* 3b) 页面模型覆盖率 100%：每个页面视图必须返回页面模型，不得裸 VNode 直返 */
const PAGE_MODEL_TOKEN = /\b(?:createPageModel|pageModel|renderDesignPage|renderHelpPage|listPageModel)\b/;
const RAW_VNODE_RETURN = /(?:^|\s)return\s+h\s*\(/m;
let viewFiles = 0;
let pageModelViews = 0;
const viewViolations = [];
const walkViews = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'tests', 'assets', 'out', '.local'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkViews(p, out);
    else if (e.name === 'view.mjs' && p.includes(`${path.sep}modules${path.sep}`)) out.push(p);
  }
  return out;
};
for (const file of walkViews(path.join(repoRoot, 'projects'))) {
  viewFiles++;
  const rel = path.relative(repoRoot, file);
  const src = fs.readFileSync(file, 'utf8');
  const ok = PAGE_MODEL_TOKEN.test(src) && !RAW_VNODE_RETURN.test(src);
  if (ok) pageModelViews++;
  else viewViolations.push(`${rel}：页面视图未返回页面模型（必须使用创建页面模型 / 声明式页面模型助手）${RAW_VNODE_RETURN.test(src) ? '，且存在裸 return h(...)' : ''}`);
}
for (const v of viewViolations.slice(0, 20)) errors.push(`${v}（R-CN-24・S45 页面模型覆盖）`);
if (viewFiles === 0) errors.push('未扫描到任何页面视图（页面模型覆盖检查异常）');

/* 4) A01 页面模型契约 schema 在位 */
const pmSchema = readJson(pageModelSchemaPath, 'A01 page-model.schema.json');
if (pmSchema) {
  if (pmSchema.$schema !== 'https://json-schema.org/draft/2020-12/schema') errors.push('page-model.schema.json：$schema 非 JSON Schema 2020-12');
  for (const k of ['id', 'title', 'content']) if (!(pmSchema.required || []).includes(k)) errors.push(`page-model.schema.json：required 缺 ${k}`);
  if (pmSchema.additionalProperties !== false) errors.push('page-model.schema.json：顶层必须 additionalProperties:false（禁止夹带壳私有字段）');
  if ('chrome' in (pmSchema.properties || {})) errors.push('page-model.schema.json：残留已废弃的 chrome 过渡字段（S45 清除）');
  if ((pmSchema.required || []).includes('chrome')) errors.push('page-model.schema.json：required 不得再包含 chrome');
}

if (errors.length) {
  console.error('✗ R-CN-24 壳槽位契约门禁未通过：');
  for (const e of errors.slice(0, 30)) console.error(' - ' + e);
  if (errors.length > 30) console.error(` - …另有 ${errors.length - 30} 项`);
  process.exit(1);
}
console.log(`✓ R-CN-24 壳槽位契约：契约 v${contract.version}（${ids.size} 槽）· ${declared} 套壳能力声明完整 · ${implementedAdapters} 个 native 适配器已注册实现 · 页面侧壳耦合扫描 ${scannedFiles} 文件 0 处 · 页面模型覆盖 ${pageModelViews}/${viewFiles}（100%）`);
