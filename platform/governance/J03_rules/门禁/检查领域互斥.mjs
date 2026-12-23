#!/usr/bin/env node
// 门禁 R-DOM-01 / R-CFG-01：设计领域互斥 + 项目配置边界（A10 / 项目）
//   1) 主题（themes/<主题>/theme.json）只覆盖语义令牌值（color/radius/text/size/elevation），
//      不得含布局 / 槽位 / 组件结构 / 动效字段；
//   2) 壳样式（A10 shells/*/look.css 与 J10 验收台手写壳 shell.css、view.css）：
//      不得写死色值 / 实名字体 / raw 圆角数值，不得按主题名分支（[data-brand|data-theme|data-appearance=…]）；
//   3) 组件样式（components/<组件>/<方案>/look.css）：不得写死色值、不得按主题名分支；
//   4) 页面（projects/*/modules 与 A01_view/src）：不得内联主题色（壳布局类由 检查壳契约 守）；
//   5) 项目配置（projects/*/project.json）：不得出现 appearance 字段；shell / theme 若写必须指向真实存在；
//      项目源码不得出现 data-appearance 属性。
// 用法：node governance/J03_rules/门禁/检查领域互斥.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.dirname(platformRoot);
const A10 = path.join(platformRoot, 'design-system/A10_design_system');
const errors = [];

const read = (p) => fs.readFileSync(p, 'utf8');
const rel = (p) => path.relative(repoRoot, p);
const stripCss = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const stripJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');

/* 允许主题覆盖的语义令牌组（色/字体·字号·行高/控件尺寸/圆角/阴影）；layout/sh/ca/space/motion 及其它一律禁 */
const THEME_GROUPS = new Set(['color', 'radius', 'text', 'size', 'elevation']);
const THEME_TOP = new Set(['$schema', 'name', 'description', 'overrides', 'overridesDark']);
const TOKEN_META = new Set(['$value', '$type', '$description', '$extensions']);
const FORBIDDEN_KEYS = /^(?:layout|sh|ca|space|motion|slots?|anatomy|regions?|components?|shell|geometry|breakpoint|row-h|rail-w|duration|ease|gutters?|inset|stack|inline)$/;

/* 1) 主题纯度 */
function walkTheme(node, ctx, key) {
  if (key && FORBIDDEN_KEYS.test(key)) {
    errors.push(`${ctx}：出现布局/槽位/组件/动效字段「${key}」（主题只覆盖语义令牌值）`);
    return;
  }
  if (!node || typeof node !== 'object' || Array.isArray(node)) return;
  if ('$value' in node) {
    for (const k of Object.keys(node)) if (!TOKEN_META.has(k)) errors.push(`${ctx}：令牌叶节点含非法字段「${k}」`);
    return;
  }
  for (const [k, v] of Object.entries(node)) walkTheme(v, `${ctx}.${k}`, k);
}
const themesDir = path.join(A10, 'themes');
const themes = fs.existsSync(themesDir) ? fs.readdirSync(themesDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : [];
for (const name of themes) {
  const file = path.join(themesDir, name, 'theme.json');
  if (!fs.existsSync(file)) { errors.push(`${rel(file)}：主题目录缺 theme.json`); continue; }
  let doc;
  try { doc = JSON.parse(read(file)); } catch (e) { errors.push(`${rel(file)}：JSON 解析失败：${e.message}`); continue; }
  for (const k of Object.keys(doc)) if (!THEME_TOP.has(k)) errors.push(`${rel(file)}：顶层含非法字段「${k}」`);
  for (const key of ['overrides', 'overridesDark']) {
    const ov = doc[key];
    if (ov === undefined) continue;
    if (!ov || typeof ov !== 'object' || Array.isArray(ov)) { errors.push(`${rel(file)}：${key} 须为对象`); continue; }
    for (const [g, v] of Object.entries(ov)) {
      if (!THEME_GROUPS.has(g)) {
        errors.push(`${rel(file)}：${key}.${g} 不得覆盖（主题只允许 color/radius/text/size/elevation）`);
        continue;
      }
      walkTheme(v, `${rel(file)}:${key}.${g}`, g);
    }
  }
}

/* 2) 壳样式纯度 */
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\s*\(/;
const THEME_BRANCH = /\[\s*data-(?:brand|theme|appearance)\b/;
function checkStylePurity(file, { radius = true, font = true } = {}) {
  const raw = read(file);
  const css = stripCss(raw);
  const tag = rel(file);
  const colorHit = css.match(COLOR_LITERAL);
  if (colorHit) errors.push(`${tag}：写死色值「${colorHit[0]}」（颜色只经语义/主题令牌）`);
  if (THEME_BRANCH.test(css)) errors.push(`${tag}：按主题名分支（不得出现 [data-brand/data-theme/data-appearance=…]）`);
  if (font) {
    for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/gi)) {
      const v = m[1].trim();
      if (!/^(?:inherit|initial|unset|var\(--font-family-)/i.test(v)) errors.push(`${tag}：写死字体「${v}」（字体只经 --font-family-* 令牌）`);
    }
  }
  if (radius) {
    for (const m of css.matchAll(/border(?:-(?:start|end)-(?:start|end)-)?radius\s*:\s*([^;}]+)/gi)) {
      for (const tk of m[1].trim().split(/\s+/)) {
        if (!tk || tk === '/' || tk === '0' || tk === '0px' || tk === '50%' || /^var\(--(?:radius|sh)-/.test(tk)) continue;
        errors.push(`${tag}：写死圆角「${m[1].trim()}」（圆角只经 --radius-* 令牌；0/50%/var 允许）`);
        break;
      }
    }
  }
}
const shellsDir = path.join(A10, 'shells');
for (const name of fs.existsSync(shellsDir) ? fs.readdirSync(shellsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []) {
  const look = path.join(shellsDir, name, 'look.css');
  if (fs.existsSync(look)) checkStylePurity(look);
}
const derivedShell = path.join(platformRoot, 'delivery/I01_build/generators/derived-project/shell');
for (const f of ['shell.css', 'view.css']) {
  const p = path.join(derivedShell, f);
  if (fs.existsSync(p)) checkStylePurity(p);
}

/* 3) 组件样式纯度（只禁写死色值与主题分支；字体/圆角属组件配方，不在此限） */
const compDir = path.join(A10, 'components');
for (const comp of fs.existsSync(compDir) ? fs.readdirSync(compDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []) {
  const variantRoot = path.join(compDir, comp);
  for (const variant of fs.existsSync(variantRoot) ? fs.readdirSync(variantRoot, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []) {
    const look = path.join(variantRoot, variant, 'look.css');
    if (fs.existsSync(look)) checkStylePurity(look, { radius: false, font: false });
  }
}

/* 4) 页面纯度：内联主题色（style: / style= 里带 hex/rgb/hsl） */
const INLINE_COLOR = /\bstyle\s*[:=]\s*[`'"][^`'"\n]*(?:#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\()/;
function walk(dir, filter, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'out', 'dist', 'build', '.git'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, filter, out);
    else if (filter(p)) out.push(p);
  }
  return out;
}
const isPageFile = (p) => /\.(?:mjs|js|html)$/.test(p);
const pageFiles = [];
const projectsDir = path.join(repoRoot, 'projects');
for (const proj of fs.existsSync(projectsDir) ? fs.readdirSync(projectsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []) {
  walk(path.join(projectsDir, proj, 'modules'), isPageFile, pageFiles);
}
walk(path.join(platformRoot, 'app-shell/A01_view/src'), isPageFile, pageFiles);
for (const file of pageFiles) {
  const code = stripJs(read(file));
  const m = code.match(INLINE_COLOR);
  if (m) errors.push(`${rel(file)}：页面含内联主题色（${m[0].slice(0, 60)}…），颜色只经语义令牌/标准组件 data-variant`);
}

/* 5) 项目配置：只留 shell 与 theme 两个独立设计字段；取消 appearance */
const allowedShells = new Set(
  fs.existsSync(shellsDir)
    ? fs.readdirSync(shellsDir, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(shellsDir, e.name, 'passport.json'))).map((e) => e.name)
    : [],
);
const allowedThemes = new Set(themes);
for (const proj of fs.existsSync(projectsDir) ? fs.readdirSync(projectsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []) {
  const pj = path.join(projectsDir, proj, 'project.json');
  if (!fs.existsSync(pj)) continue;
  let doc;
  try { doc = JSON.parse(read(pj)); } catch (e) { errors.push(`${rel(pj)}：JSON 解析失败：${e.message}`); continue; }
  if ('appearance' in doc) errors.push(`${rel(pj)}：不得再出现 appearance 字段（改用 shell + theme 两个独立字段）`);
  if ('shell' in doc) {
    if (typeof doc.shell !== 'string' || !doc.shell.trim()) errors.push(`${rel(pj)}：shell 须为非空字符串`);
    else if (!allowedShells.has(doc.shell)) errors.push(`${rel(pj)}：shell「${doc.shell}」不存在（可选：${[...allowedShells].join('/')}）`);
  }
  if ('theme' in doc) {
    if (typeof doc.theme !== 'string' || !doc.theme.trim()) errors.push(`${rel(pj)}：theme 须为非空字符串`);
    else if (!allowedThemes.has(doc.theme)) errors.push(`${rel(pj)}：theme「${doc.theme}」不存在（可选：${[...allowedThemes].join('/')}）`);
  }
  for (const file of walk(path.join(projectsDir, proj), (p) => /\.(?:mjs|js|html)$/.test(p))) {
    const code = stripJs(read(file));
    if (/\bdata-appearance\b/.test(code)) errors.push(`${rel(file)}：项目源码不得再出现 data-appearance 属性`);
  }
}

if (errors.length) {
  console.error(`✗ 设计领域互斥 / 项目配置边界 未通过（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`✓ 设计领域互斥通过：主题 ${themes.length} 套只覆语义令牌值；壳/组件/页面样式无写死色值·字体·圆角与主题分支；项目配置只用 shell+theme（无 appearance）`);
