#!/usr/bin/env node
// 门禁 R-DOM-01 / R-CFG-01：设计领域互斥 + 项目配置边界（A10 / 项目）
// 四层口径（规范正本 A10/docs/令牌与主题规范.md、ADR-0051）：
//   L1 primitives → L2 固定语义角色（tokens/semantic/<类别>.json）→ L3 壳/组件/页面只绑角色 → L4 主题同构填值
// 1) 旧结构退役：tokens/semantic.json、semantic.dark.json、semantic/_shell-legacy.json 不得存在；
// 2) 主题（经共享 resolver 解析全部 context）：theme.json 仅小清单字段，无 $value/overrides/overridesDark/内联 palette；
//    分片只允许 color/text/radius/elevation/space/size 组，叶子只允许引用 primitives 或本主题 palette，不写裸值；
// 3) 壳样式（shells/*/look.css 与验收台手写壳 shell.css/view.css）：无裸色值/实名字体/裸圆角/裸时长/主题名分支，
//    不直接引用 L1 基础刻度变量；壳私有几何变量（--sh-*/--ca-*/--cr-*）由壳自持，不属于语义层；
// 4) 组件样式（components/<组件>/<方案>/look.css、appearance.json）：无裸色值/主题名分支，不直接引用 L1 刻度变量；
// 5) 页面（projects/*/modules 与 A01_view/src）：不内联主题色；
// 6) 项目配置（projects/*/project.json）：只留 shell 与 theme；不得有 appearance/brand；源码不得出现 data-appearance。
// 用法：node governance/J03_rules/门禁/检查领域互斥.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveAll,
  listThemes,
  loadThemePackage,
  loadPrimitives,
  loadSemanticBase,
  THEMEABLE_GROUPS,
} from '../../../delivery/I01_build/generators/tokens/resolver.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.dirname(platformRoot);
const A10 = path.join(platformRoot, 'design-system/A10_design_system');
const errors = [];

const read = (p) => fs.readFileSync(p, 'utf8');
const rel = (p) => path.relative(repoRoot, p);
const stripCss = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const stripJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');

/* 小清单允许字段（规范 §3 / theme.schema.json） */
const MANIFEST_KEYS = new Set(['$schema', 'name', 'description', 'modes', 'files', 'extends']);
const MANIFEST_BANNED = ['$value', 'overrides', 'overridesDark', 'palette'];

/* L1 基础刻度变量名集合（--<组>-<键>，键按 primitives.json 实际层级派生）；消费方不得直接引用 */
const primitives = loadPrimitives();
const baseRoles = loadSemanticBase().roles;
const PRIMITIVE_VARS = new Set([...primitives.keys()].map((k) => `--${k.replaceAll('.', '-')}`));

/* ---------- 1) 旧结构退役（规范 §3.2） ---------- */
for (const retired of ['tokens/semantic.json', 'tokens/semantic.dark.json', 'tokens/semantic/_shell-legacy.json']) {
  if (fs.existsSync(path.join(A10, retired))) {
    errors.push(`旧结构退役：tokens/${retired} 不得存在（语义分片 + 单暗色路径）`);
  }
}

/* ---------- 2) 主题层（经 resolver 全量解析） ---------- */
let contexts = [];
try {
  contexts = resolveAll();
} catch (e) {
  errors.push(`主题 resolver 解析失败：${e.message}`);
}
const themes = listThemes();
if (contexts.length && contexts.length !== themes.length * 2) {
  errors.push(`主题 context 数 ${contexts.length} 不等于 主题数×2（${themes.length}×2），6 个 context 须完整同构`);
}

for (const name of themes) {
  const themeDir = path.join(A10, 'themes', name);
  const manifestFile = path.join(themeDir, 'theme.json');
  let doc;
  try {
    doc = JSON.parse(read(manifestFile));
  } catch (e) {
    errors.push(`${rel(manifestFile)}：JSON 解析失败：${e.message}`);
    continue;
  }
  for (const k of Object.keys(doc)) {
    if (!MANIFEST_KEYS.has(k)) errors.push(`${rel(manifestFile)}：theme.json 顶层含非法字段「${k}」（小清单只允许 $schema/name/description/modes/files/extends）`);
  }
  for (const banned of MANIFEST_BANNED) {
    if (banned in doc) errors.push(`${rel(manifestFile)}：theme.json 禁止内联 ${banned}（角色值放 light/dark 分片）`);
  }
  if (doc.name !== name) errors.push(`${rel(manifestFile)}：name「${doc.name}」与目录名「${name}」不一致`);

  let pkg;
  try {
    pkg = loadThemePackage(name);
  } catch (e) {
    errors.push(`${rel(manifestFile)}：主题包读取失败：${e.message}`);
    continue;
  }

  for (const mode of ['light', 'dark']) {
    for (const [role, raw] of pkg.shards[mode]) {
      const group = role.split('.')[0];
      if (!THEMEABLE_GROUPS.includes(group)) {
        errors.push(`${name}·${mode}：分片越界组 ${group}（角色 ${role}；主题只允许 ${THEMEABLE_GROUPS.join('/')}）`);
      }
      const walk = (v, p) => {
        if (typeof v === 'string') {
          const m = v.trim().match(/^\{([^}]+)\}$/);
          if (!m) {
            errors.push(`${name}·${mode}：${p} 分片禁止裸字面量「${v}」（只允许引用 primitives 或本主题 palette）`);
            return;
          }
          const key = m[1];
          if (key.startsWith('palette.')) {
            const paletteKey = key.slice('palette.'.length);
            if (!pkg.palette.has(paletteKey)) errors.push(`${name}·${mode}：${p} 引用了不存在的本主题色板 {${key}}`);
          } else if (!primitives.has(key) && !baseRoles.has(key)) {
            errors.push(`${name}·${mode}：${p} 引用了不存在的令牌 {${key}}（须指向 primitives、本主题 palette 或同层语义角色）`);
          }
        } else if (v && typeof v === 'object' && !Array.isArray(v)) {
          for (const [k, child] of Object.entries(v)) walk(child, `${p}.${k}`);
        }
      };
      walk(raw, role);
    }
  }
}

/* ---------- 3)/4) 样式纯度扫描 ---------- */
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\s*\(/;
const THEME_BRANCH = /\[\s*data-(?:brand|theme|appearance)\b/;
const L1_VAR_REF = new RegExp(`var\\(\\s*(${[...PRIMITIVE_VARS].map((v) => v.replaceAll('-', '\\-')).join('|')})\\b`);
/* 裸时长：transition/animation/delay 声明里出现不带 var() 的时间值 */
const TIME_PROP = /(?:^|;)\s*(?:-webkit-)?(?:transition|animation|transition-delay|animation-delay)\s*:/;
const BARE_TIME = /\d+(?:\.\d+)?(?:ms|s)\b/;

function checkStylePurity(file, { radius = true, font = true, component = false } = {}) {
  const raw = read(file);
  const css = stripCss(raw);
  const tag = rel(file);

  const colorHit = css.match(COLOR_LITERAL);
  if (colorHit) errors.push(`${tag}：写死色值「${colorHit[0]}」（颜色只经语义/主题令牌）`);
  if (THEME_BRANCH.test(css)) errors.push(`${tag}：按主题名分支（不得出现 [data-brand/data-theme/data-appearance=…]）`);

  const l1Hit = css.match(L1_VAR_REF);
  if (l1Hit) errors.push(`${tag}：直接引用 L1 基础刻度变量 ${l1Hit[1]}（消费方只绑 L2 语义角色）`);

  if (font) {
    for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/gi)) {
      const v = m[1].trim();
      if (!/^(?:inherit|initial|unset|var\(--font-family-)/i.test(v)) errors.push(`${tag}：写死字体「${v}」（字体只经 --font-family-* 令牌）`);
    }
  }
  if (radius) {
    for (const m of css.matchAll(/border(?:-(?:start|end)-(?:start|end))?-radius\s*:\s*([^;}]+)/gi)) {
      for (const tk of m[1].trim().split(/\s+/)) {
        if (!tk || tk === '/' || tk === '0' || tk === '0px' || tk === '50%' || /^var\(--(?:radius|sh|ca|cr)-/.test(tk)) continue;
        errors.push(`${tag}：写死圆角「${m[1].trim()}」（圆角只经 --radius-* 令牌；0/50%/var 允许）`);
        break;
      }
    }
  }
  /* 裸时长（壳/组件样式统一禁用；动效只消费 --motion-duration-* / --motion-ease-*） */
  for (const line of css.split('\n')) {
    if (!TIME_PROP.test(line)) continue;
    const decl = line.split(':').slice(1).join(':');
    for (const tk of decl.trim().split(/\s+/)) {
      if (/^var\(/.test(tk)) continue;
      if (BARE_TIME.test(tk)) {
        errors.push(`${tag}：写死时长「${tk}」（动效只经 --motion-duration-* / --motion-ease-*）`);
        break;
      }
    }
  }
}

/* 全局基础选择器边界（R-DS-24）：html/body 基础排版只归宿主 C05 assets/app.css；
   壳 look.css / 组件 look.css / 迁入投影 headless-console.css / 桥接 shell-bridge.css 不得声明裸 html/body。 */
const BARE_ROOT_SELECTOR = /(?:^|[};{\n])\s*(?:html|body)(?=\s*[,{])/;
function checkGlobalBoundary(file) {
  const css = stripCss(read(file));
  const m = css.match(BARE_ROOT_SELECTOR);
  if (m) errors.push(`${rel(file)}：不得声明裸 html/body 全局基础选择器（全局 html/body 只归宿主 C05 assets/app.css，R-DS-24）`);
}

/* 壳样式 */
const shellsDir = path.join(A10, 'shells');
const shellDirs = fs.existsSync(shellsDir)
  ? fs.readdirSync(shellsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
  : [];
for (const name of shellDirs) {
  const look = path.join(shellsDir, name, 'look.css');
  if (fs.existsSync(look)) { checkStylePurity(look); checkGlobalBoundary(look); }
}
const derivedShell = path.join(platformRoot, 'delivery/I01_build/generators/derived-project/shell');
for (const f of ['shell.css', 'view.css']) {
  const p = path.join(derivedShell, f);
  if (fs.existsSync(p)) checkStylePurity(p);
}

/* 组件样式（圆角/字体属组件配方，不在此限；禁裸色/主题分支/L1 刻度引用） */
const compDir = path.join(A10, 'components');
if (fs.existsSync(compDir)) {
  for (const comp of fs.readdirSync(compDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
    const variantRoot = path.join(compDir, comp);
    for (const variant of fs.readdirSync(variantRoot, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
      const dir = path.join(variantRoot, variant);
      const look = path.join(dir, 'look.css');
      if (fs.existsSync(look)) { checkStylePurity(look, { radius: false, font: false, component: true }); checkGlobalBoundary(look); }
      const appearance = path.join(dir, 'appearance.json');
      if (fs.existsSync(appearance)) {
        const txt = read(appearance);
        if (COLOR_LITERAL.test(txt)) errors.push(`${rel(appearance)}：外观契约写死色值（颜色只经语义/主题令牌）`);
        if (THEME_BRANCH.test(txt)) errors.push(`${rel(appearance)}：外观契约按主题名分支`);
        for (const m of txt.matchAll(/var\(\s*(--[a-z0-9-]+)/g)) {
          if (PRIMITIVE_VARS.has(m[1])) errors.push(`${rel(appearance)}：外观契约直接引用 L1 基础刻度变量 ${m[1]}`);
        }
      }
    }
  }
}

/* ---------- 4b) 宿主样式所有权与共享表面排版密度（R-DS-24） ---------- */
const hostAssets = path.join(platformRoot, 'host/C05_composition_root/src/app/assets');
for (const f of ['headless-console.css', 'shell-bridge.css']) {
  const p = path.join(hostAssets, f);
  if (fs.existsSync(p)) checkGlobalBoundary(p);
}
const hostAppCss = path.join(hostAssets, 'app.css');
if (fs.existsSync(hostAppCss)) {
  const appCss = stripCss(read(hostAppCss));
  if (!/body\s*\{[^}]*font\s*:\s*var\(--text-body/.test(appCss)) {
    errors.push(`${rel(hostAppCss)}：宿主基础样式必须声明 body{font:var(--text-body)}（正文排版唯一源，R-DS-24）`);
  }
  for (const m of appCss.matchAll(/(\.settings-[^{]+)\{([^}]*)\}/g)) {
    if (/--text-(?:heading|control)/.test(m[2])) {
      errors.push(`${rel(hostAppCss)}：共享设置中心 ${m[1].trim()} 使用页面级 --text-heading/--text-control，须按内容密度用 --text-title/--text-body/--text-caption（R-DS-24）`);
    }
  }
  if (!/\.settings-dialog\s*\{[^}]*font\s*:\s*var\(--text-body/.test(appCss)) {
    errors.push(`${rel(hostAppCss)}：.settings-dialog 须声明 font:var(--text-body)（共享表面与项目正文同密度）`);
  }
  if (!/\.settings-title\s*\{[^}]*font\s*:\s*var\(--text-title/.test(appCss)) {
    errors.push(`${rel(hostAppCss)}：.settings-title 须声明 font:var(--text-title)（对齐项目页标题密度）`);
  }
}

/* ---------- 5) 页面纯度：内联主题色 ---------- */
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

/* ---------- 6) 项目配置：只留 shell 与 theme；取消 appearance/brand ---------- */
const allowedShells = new Set(
  shellDirs.filter((n) => fs.existsSync(path.join(shellsDir, n, 'passport.json'))),
);
const allowedThemes = new Set(themes);
for (const proj of fs.existsSync(projectsDir) ? fs.readdirSync(projectsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []) {
  const pj = path.join(projectsDir, proj, 'project.json');
  if (!fs.existsSync(pj)) continue;
  let doc;
  try {
    doc = JSON.parse(read(pj));
  } catch (e) {
    errors.push(`${rel(pj)}：JSON 解析失败：${e.message}`);
    continue;
  }
  for (const banned of ['appearance', 'brand']) {
    if (banned in doc) errors.push(`${rel(pj)}：不得再出现 ${banned} 字段（设计字段只用 shell + theme）`);
  }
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
console.log(`✓ 设计领域互斥通过：主题 ${themes.length} 套经 resolver 解析、分片只覆语义角色且无裸值；壳/组件/页面样式无写死色值·字体·圆角·时长·主题分支且不引 L1 刻度；全局 html/body 只归宿主 app.css、共享表面按内容密度排版；项目配置只用 shell+theme（无 appearance/brand）`);
