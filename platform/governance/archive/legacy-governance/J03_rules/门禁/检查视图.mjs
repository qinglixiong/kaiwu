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
 *   R-VW-06 生成物一致：templates/文档/分发包/预览页必须与契约同步
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validate } from './lib/schema-lite.mjs';

const args = process.argv.slice(2);
const getArg = (n, fb = '') => {
  const hit = args.find((a) => a.startsWith(`--${n}=`));
  return hit ? hit.slice(n.length + 3) : fb;
};
const strict = args.includes('--strict');
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const target = path.resolve(getArg('target', path.join(rootDir, 'app-shell/A01_view')));
const A10 = path.join(rootDir, 'design-system/A10_design_system');
const A02 = path.join(rootDir, 'design-system/A02_interaction');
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
const compSchema = JSON.parse(fs.readFileSync(path.join(target, 'contracts/components.schema.json'), 'utf8'));
const apgDoc = JSON.parse(fs.readFileSync(path.join(target, 'contracts/apg.json'), 'utf8'));
const pagesSchema = JSON.parse(fs.readFileSync(path.join(target, 'contracts/pages.schema.json'), 'utf8'));
const pagesFile = path.join(target, 'contracts/pages.json');
const pagesDoc = fs.existsSync(pagesFile) ? JSON.parse(fs.readFileSync(pagesFile, 'utf8')) : { pages: {} };
const intentsDoc = JSON.parse(fs.readFileSync(path.join(A02, 'contracts/intents.json'), 'utf8'));
const intents = new Map(intentsDoc.intents.map((i) => [i.id, i]));

// R-VW-01
const designComps = fs.readdirSync(path.join(A10, 'components')).filter((d) => fs.statSync(path.join(A10, 'components', d)).isDirectory());
for (const d of designComps) if (!comps[d]) errors.push(`A10 有组件 ${d}，视图层缺结构契约`);
for (const n of Object.keys(comps)) if (!designComps.includes(n)) errors.push(`视图层多出 A10 不存在的组件：${n}`);

/* 语义白名单 = HTML 语义元素全集（不是自造标签），角色白名单 = APG 用到的角色 */
// P1-B 收紧：select/textarea 不再作为视图契约根元素白名单（原生控件由 检查原生控件残留.mjs 门禁；
// Select 标准组件根元素为 div[role=combobox]，见 contracts/components.json）。
const ELEMENTS = new Set(['a','article','aside','button','caption','dialog','div','fieldset','footer','form','h1','h2','h3','h4','h5','h6','header','input','label','legend','li','main','nav','ol','p','section','span','table','tbody','td','tfoot','th','thead','tr','ul']);
const ROLES = new Set(['', 'alert', 'banner', 'combobox', 'contentinfo', 'dialog', 'grid', 'group', 'listbox', 'main', 'menu', 'navigation', 'status', 'tab', 'tablist', 'tabpanel', 'tooltip']);
const templateDir = path.join(target, 'templates');
for (const [name, c] of Object.entries(comps)) {
  // R-VW-02
  if (!ELEMENTS.has(c.element)) errors.push(`${name}: 根元素不在语义白名单：${c.element}`);
  if (!ROLES.has(c.role || '')) errors.push(`${name}: 角色不在白名单：${c.role}`);
  if (c.role === 'button' && c.element !== 'button') errors.push(`${name}: 用 <${c.element} role="button"> 冒充按钮，直接改用 <button>`);
  const templatePath = path.join(templateDir, `${name}.html`);
  if (!fs.existsSync(templatePath)) { errors.push(`${name}: 缺少 templates/${name}.html`); continue; }
  const html = fs.readFileSync(templatePath, 'utf8');
  if (!html.includes(`<${c.element}`)) errors.push(`${name}: 模板里找不到根元素 <${c.element}>`);
  for (const [k, v] of Object.entries(c.attrs || {})) {
    if (!html.includes(`${k}="${v.split('{{')[0]}`) && !html.includes(`${k}=`)) errors.push(`${name}: 模板缺少必需属性 ${k}`);
  }
  if (c.role && !new RegExp(`role="${c.role}"`).test(html)) errors.push(`${name}: 模板缺少 role="${c.role}"`);
  for (const d of c.dataAttributes || []) if (!html.includes(d + '=')) errors.push(`${name}: 模板缺少状态属性 ${d}`);
  for (const slot of c.slots || []) if (!new RegExp(`(class="[^"]*${slot}|\\{\\{${slot}\\}\\}|<!--\\s*slot:\\s*${slot}\\s*-->)`).test(html)) errors.push(`${name}: 模板缺槽位 ${slot}`);

  // R-VW-03
  for (const id of c.intents || []) {
    const it = intents.get(id);
    if (!it) errors.push(`${name}: 引用了 A02 不存在的意图 ${id}`);
    else if (it.owner !== name) errors.push(`${name}: 意图 ${id} 的 owner 是 ${it.owner}，与组件不符`);
  }

  // R-VW-04
  if (/<script/i.test(html)) errors.push(`${name}: 模板含 <script>`);
  if (/\son[a-z]+\s*=/i.test(html)) errors.push(`${name}: 模板含内联事件属性`);
  if (/\sstyle\s*=/.test(html)) errors.push(`${name}: 模板含 style 属性`);
  if (/javascript:/i.test(html)) errors.push(`${name}: 模板含 javascript: 链接`);
  if (/#[0-9a-f]{3,8}\b/i.test(html)) errors.push(`${name}: 模板含颜色字面量`);
  if (/\b\d+px\b/.test(html)) errors.push(`${name}: 模板含像素字面量`);

  // R-VW-05
  for (const banned of ['states', 'anatomy', 'look', 'tokens']) {
    if (banned in c) errors.push(`${name}: 契约重复声明了 A10 职责字段 ${banned}`);
  }
}

// R-VW-07 契约自身能被 schema 校验
for (const e of validate(contract, compSchema)) errors.push(`components.json schema 不合规：${e}`);
for (const e of validate(pagesDoc, pagesSchema)) errors.push(`pages.json schema 不合规：${e}`);

// R-VW-08 APG 模式必须登记在 apg.json（不自造模式名）
for (const [name, c] of Object.entries(comps)) {
  if (!apgDoc.patterns[c.apg]) errors.push(`${name}: apg「${c.apg}」未在 contracts/apg.json 登记`);
}

// R-VW-09 页面骨架：跳转主内容、唯一 main、单一 h1、三态槽、纯结构
for (const [pname, pg] of Object.entries(pagesDoc.pages || {})) {
  const f = path.join(templateDir, `page.${pname}.html`);
  if (!fs.existsSync(f)) { errors.push(`页面 ${pname}: 缺少 templates/page.${pname}.html`); continue; }
  const h = fs.readFileSync(f, 'utf8');
  if (!new RegExp(`<a[^>]+class="skip-link"[^>]+href="#${pg.skipLink.target}"`).test(h)) errors.push(`页面 ${pname}: 缺跳到主内容的链接（href=#${pg.skipLink.target}）`);
  const mains = h.match(/<main\b/g) || [];
  if (mains.length !== 1) errors.push(`页面 ${pname}: <main> 必须恰好一个（当前 ${mains.length}）`);
  if (!new RegExp(`<main[^>]+id="${pg.skipLink.target}"`).test(h)) errors.push(`页面 ${pname}: <main> 缺 id="${pg.skipLink.target}"，跳转链接会落空`);
  const h1s = h.match(/<h1\b/g) || [];
  if (h1s.length !== 1) errors.push(`页面 ${pname}: 必须有且只有一个 h1（当前 ${h1s.length}）`);
  for (const l of pg.landmarks) if (!new RegExp(`<${l.tag}[^>]*role="${l.role}"`).test(h)) errors.push(`页面 ${pname}: 缺 landmark <${l.tag} role="${l.role}">`);
  for (const st of pg.states) if (!new RegExp(`data-state="${st.id}"`).test(h)) errors.push(`页面 ${pname}: 缺 ${st.id} 态槽`);
  if (/\sstyle\s*=/.test(h)) errors.push(`页面 ${pname}: 骨架含 style 属性`);
  if (/\b\d+px\b/.test(h)) errors.push(`页面 ${pname}: 骨架含像素字面量`);
}

// R-VW-06
const build = spawnSync(process.execPath, [path.join(rootDir, 'delivery/I01_build/generators/view/build.mjs'), '--check'], { encoding: 'utf8' });
if (build.status !== 0) {
  errors.push('视图生成物与契约不一致（跑 platform/delivery/I01_build/generators/view/build.mjs 重生成）');
  if (build.stdout) process.stdout.write(build.stdout);
}

// R-VW-10 真实界面遵循页面骨架：验收台由 projects/console 自包含应用提供（ADR-0066 退役派生产物后），
// 骨架直接校验项目自己的壳与渲染源；不再读 projects/<id>/out/index.html
const repoRoot = path.resolve(rootDir, '..');
const consoleDir = path.join(repoRoot, 'projects/console/frontend');
const consoleShell = path.join(consoleDir, 'index.html');
const consoleRender = path.join(consoleDir, 'render.ts');
if (fs.existsSync(consoleShell) && fs.existsSync(consoleRender)) {
  const shell = fs.readFileSync(consoleShell, 'utf8');
  const render = fs.readFileSync(consoleRender, 'utf8');
  const targetId = pagesDoc.pages?.console?.skipLink?.target || 'main';
  if (!/<html[^>]+lang="/.test(shell)) errors.push('验收台：<html> 缺 lang（读屏按错误语言发音）');
  if (!/<meta[^>]+name="viewport"/.test(shell)) errors.push('验收台：缺 viewport（移动端会按 980px 缩放）');
  if (!/<title>[^<]+<\/title>/.test(shell)) errors.push('验收台：缺 <title>（标签页与读屏都拿不到页面名）');
  if (!new RegExp(`<a[^>]+class="skip-link"[^>]+href="#${targetId}"`).test(render)) errors.push('验收台：渲染源缺跳到主内容的链接（键盘用户要跳过整列导航）');
  if (!new RegExp(`<main[^>]+id="${targetId}"`).test(render)) errors.push(`验收台：<main> 缺 id="${targetId}"，跳转链接会落空`);
  if (!/<h1\b/.test(render)) errors.push('验收台：渲染源没有 h1（页面没有可读标题层级）');
  if (!/<nav[^>]+aria-label="/.test(render)) errors.push('验收台：导航缺 aria-label（多个导航时读屏分不清）');
}

console.log(`视图层检查：${Object.keys(comps).length} 个组件 / ${designComps.length} 个设计组件 / ${Object.keys(pagesDoc.pages || {}).length} 个页面骨架`);
if (errors.length) {
  console.log(`\n不合规 ${errors.length} 项：`);
  errors.forEach((e) => console.log(`- ${e}`));
  if (strict) process.exit(1);
} else {
  console.log('✓ 结构、语义、意图对齐、纯视图、生成物一致');
}
