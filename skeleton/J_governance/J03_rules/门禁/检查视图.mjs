#!/usr/bin/env node
/**
 * 检查视图层（A01 层内结构门禁）
 * 用法：node 检查视图.mjs [--target=<A01 目录>] [--strict]
 *
 * 规则（见 规则清单.md R-VW-01..06）：
 *   R-VW-01 组件集合与 A10 一致，每个组件有结构契约
 *   R-VW-02 语义正确：根元素/角色在白名单，必需属性与槽位出现在外壳里
 *   R-VW-03 意图对齐：引用的意图必须在 A02 契约里，且 owner 与组件一致
 *   R-VW-04 纯视图：外壳不含脚本、事件属性、内联样式、颜色/像素字面量
 *   R-VW-05 不复制外观：契约里不得出现 states/anatomy 等 A10 职责字段
 *   R-VW-06 生成物一致：shells/文档/分发包/预览页必须与契约同步
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const getArg = (n, fb = '') => {
  const hit = args.find((a) => a.startsWith(`--${n}=`));
  return hit ? hit.slice(n.length + 3) : fb;
};
const strict = args.includes('--strict');
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const target = path.resolve(getArg('target', path.join(rootDir, 'A_client/A01_view')));
const A10 = path.join(rootDir, 'A_client/A10_design_system');
const A02 = path.join(rootDir, 'A_client/A02_interaction');
const errors = [];

if (!fs.existsSync(target)) {
  console.log('未启用视图层，跳过');
  process.exit(0);
}
const cf = path.join(target, 'contracts/components.json');
if (!fs.existsSync(cf)) {
  console.log('视图层暂无结构契约（空层）：这次检查不能当作通过');
  process.exit(strict ? 1 : 0);
}
const contract = JSON.parse(fs.readFileSync(cf, 'utf8'));
const comps = contract.components || {};
const intentsDoc = JSON.parse(fs.readFileSync(path.join(A02, 'contracts/intents.json'), 'utf8'));
const intents = new Map(intentsDoc.intents.map((i) => [i.id, i]));

// R-VW-01
const designComps = fs.readdirSync(path.join(A10, 'components')).filter((d) => fs.statSync(path.join(A10, 'components', d)).isDirectory());
for (const d of designComps) if (!comps[d]) errors.push(`A10 有组件 ${d}，视图层缺结构契约`);
for (const n of Object.keys(comps)) if (!designComps.includes(n)) errors.push(`视图层多出 A10 不存在的组件：${n}`);

const ELEMENTS = new Set(['button', 'input', 'div', 'span', 'table', 'a', 'ul', 'li']);
const ROLES = new Set(['', 'dialog', 'combobox', 'listbox', 'grid', 'status', 'alert']);
const shellDir = path.join(target, 'shells');
for (const [name, c] of Object.entries(comps)) {
  // R-VW-02
  if (!ELEMENTS.has(c.element)) errors.push(`${name}: 根元素不在语义白名单：${c.element}`);
  if (!ROLES.has(c.role || '')) errors.push(`${name}: 角色不在白名单：${c.role}`);
  const shellPath = path.join(shellDir, `${name}.html`);
  if (!fs.existsSync(shellPath)) { errors.push(`${name}: 缺少 shells/${name}.html`); continue; }
  const html = fs.readFileSync(shellPath, 'utf8');
  if (!html.includes(`<${c.element}`)) errors.push(`${name}: 外壳里找不到根元素 <${c.element}>`);
  for (const [k, v] of Object.entries(c.attrs || {})) {
    if (!html.includes(`${k}="${v.split('{{')[0]}`) && !html.includes(`${k}=`)) errors.push(`${name}: 外壳缺少必需属性 ${k}`);
  }
  if (c.role && !new RegExp(`role="${c.role}"`).test(html)) errors.push(`${name}: 外壳缺少 role="${c.role}"`);
  for (const d of c.dataAttributes || []) if (!html.includes(d + '=')) errors.push(`${name}: 外壳缺少状态属性 ${d}`);
  for (const slot of c.slots || []) if (!new RegExp(`(class="[^"]*${slot}|\\{\\{${slot}\\}\\})`).test(html)) errors.push(`${name}: 外壳缺槽位 ${slot}`);

  // R-VW-03
  for (const id of c.intents || []) {
    const it = intents.get(id);
    if (!it) errors.push(`${name}: 引用了 A02 不存在的意图 ${id}`);
    else if (it.owner !== name) errors.push(`${name}: 意图 ${id} 的 owner 是 ${it.owner}，与组件不符`);
  }

  // R-VW-04
  if (/<script/i.test(html)) errors.push(`${name}: 外壳含 <script>`);
  if (/\son[a-z]+\s*=/i.test(html)) errors.push(`${name}: 外壳含内联事件属性`);
  if (/\sstyle\s*=/.test(html)) errors.push(`${name}: 外壳含 style 属性`);
  if (/javascript:/i.test(html)) errors.push(`${name}: 外壳含 javascript: 链接`);
  if (/#[0-9a-f]{3,8}\b/i.test(html)) errors.push(`${name}: 外壳含颜色字面量`);
  if (/\b\d+px\b/.test(html)) errors.push(`${name}: 外壳含像素字面量`);

  // R-VW-05
  for (const banned of ['states', 'anatomy', 'look', 'tokens']) {
    if (banned in c) errors.push(`${name}: 契约重复声明了 A10 职责字段 ${banned}`);
  }
}

// R-VW-06
const build = spawnSync(process.execPath, [path.join(rootDir, 'I_delivery/I01_build/generators/view/build.mjs'), '--check'], { encoding: 'utf8' });
if (build.status !== 0) {
  errors.push('视图生成物与契约不一致（跑 build-view.mjs 重生成）');
  if (build.stdout) process.stdout.write(build.stdout);
}

console.log(`视图层检查：${Object.keys(comps).length} 个组件 / ${designComps.length} 个设计组件`);
if (errors.length) {
  console.log(`\n不合规 ${errors.length} 项：`);
  errors.forEach((e) => console.log(`- ${e}`));
  if (strict) process.exit(1);
} else {
  console.log('✓ 结构、语义、意图对齐、纯视图、生成物一致');
}
