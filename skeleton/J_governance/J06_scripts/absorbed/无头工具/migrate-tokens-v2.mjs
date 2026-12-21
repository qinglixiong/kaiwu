#!/usr/bin/env node
/**
 * 令牌命名迁移（一次性重建 v2）
 *
 * 把旧命名（static / scale / alias / q / 无前缀 / spec / 缩写）统一到三档：
 *   --hs-p-*  原始刻度
 *   --hs-s-*  语义角色
 *   --hs-c-*  组件私有（含契约投影 -contract-）
 *
 * 用法：
 *   node foundation/tools/migrate-tokens-v2.mjs            # 预演（只打印映射与冲突）
 *   node foundation/tools/migrate-tokens-v2.mjs --apply     # 落盘
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const APPLY = process.argv.includes('--apply');
const FORCE = process.argv.includes('--force');
const SCAN_DIRS = ['foundation', 'projects'];
const EXTS = new Set(['.css', '.ts', '.tsx', '.js', '.mjs', '.json']);
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'output', '.next', 'coverage']);

/* 组件目录名（用全称；流出的缩写按下面 aliases 展开） */
const COMPONENTS = [
  'alert', 'badge', 'button', 'checkbox', 'codeview', 'dialog', 'empty', 'field', 'icon', 'input',
  'menu', 'pagination', 'popover', 'progress', 'select', 'sheet', 'skeleton', 'stack', 'surface',
  'switch', 'table', 'tabs', 'text', 'toast', 'toolbar', 'tooltip', 'tree', 'shell', 'nav', 'tabbar',
  'topbar', 'rail', 'layout', 'page', 'list', 'form',
];
const ALIASES = { pag: 'pagination', btn: 'button', dlg: 'dialog', tbl: 'table' };

/* 语义词根展开：缩写 → 全称（只作用于令牌名，避免污染代码） */
const WORD = [
  ['-pad-h', '-padding-x'], ['-pad-v', '-padding-y'], ['-pad', '-padding'],
  ['-px', '-padding-x'], ['-py', '-padding-y'],
  ['-min-w', '-min-width'], ['-max-w', '-max-width'],
  ['-min-h', '-min-height'], ['-max-h', '-max-height'],
  ['-col-w', '-col-width'],
  ['-h', '-height'], ['-w', '-width'],
];

const expand = (body) =>
  WORD.reduce((acc, [from, to]) => (acc.endsWith(from) ? acc.slice(0, -from.length) + to : acc), body);

function mapName(name) {
  const body = name.replace(/^--hs-/, '');

  /* 0) 遗留命名直接展开缩写后再走规则 */
  const expanded = expand(body.replace(/^pag-/, 'pagination-'));

  /* 1) 原始刻度 */
  if (expanded.startsWith('scale-')) return `--hs-p-${expand(expanded.slice(6))}`;
  if (expanded.startsWith('static-')) {
    let rest = expanded.slice(7);
    if (!/^(neutral|brand|red|green|amber|yellow|sky|blue|slate|gray|white|black)-/.test(rest)) return null;
    return `--hs-p-color-${rest}`;
  }

  /* 2) 契约投影 */
  if (expanded.startsWith('spec-')) {
    const rest = expanded.slice(5);
    const comp = COMPONENTS.find((c) => rest === c || rest.startsWith(`${c}-`));
    if (!comp) return null;
    return `--hs-c-${comp}-contract-${rest.slice(comp.length + 1)}`;
  }

  /* 3) 语义层：别名色 */
  if (expanded.startsWith('alias-')) {
    let rest = expanded.slice(6);
    rest = rest.replace(/^bg-inverted$/, 'bg-inverse');
    if (rest.startsWith('shadow-')) return `--hs-s-shadow-${rest.slice(7)}`;
    if (rest === 'focus-ring') return '--hs-s-color-focus-ring';
    return `--hs-s-color-${rest}`;
  }

  /* 4) 语义层：类型化前缀 */
  const SEMANTIC = [
    ['text-', 'font-'],
    ['font-family-', 'font-family-'],
    ['weight-', 'weight-'],
    ['leading-', 'leading-'],
    ['space-', 'space-'],
    ['size-', 'size-'],
    ['radius-', 'radius-'],
    ['icon-', 'icon-'],
    ['duration-', 'motion-duration-'],
    ['ease-', 'motion-ease-'],
    ['surface-', 'color-surface-'],
    ['blur-', 'effect-blur-'],
    ['border-', 'border-'],
    ['z-', 'z-'],
  ];
  for (const [from, to] of SEMANTIC) {
    if (expanded.startsWith(from)) return `--hs-s-${to}${expand(expanded.slice(from.length))}`;
  }

  /* 5) 组件层 */
  const comp = COMPONENTS.find((c) => expanded === c || expanded.startsWith(`${c}-`));
  if (comp) {
    const rest = expanded.slice(comp.length + 1);
    return `--hs-c-${comp}${rest ? `-${expand(rest)}` : ''}`;
  }

  /* 6) 别名缩写组件 */
  for (const [short, full] of Object.entries(ALIASES)) {
    if (expanded.startsWith(`${short}-`)) return `--hs-c-${full}-${expand(expanded.slice(short.length + 1))}`;
  }

  /* 7) 外壳/布局几何（历史名）→ 组件层 shell */
  if (/^(row-height|col-width|content-(left|right|top|bottom)|reading-width|frame-rail-width|toolbar-float-reserve|right-width|right-panel-padding|right-overlay-min|right-edge-gap|edge-inset|content-inset|content-top-offset|bottombar-height|floating-(gap|min-height|max-height)|resizer-(hit|line)|view-toggle-(height|item-height)|elevation-[123])$/.test(expanded)) {
    return `--hs-c-shell-${expanded}`;
  }

  /* 8) 排版标题档 */
  if (/^heading-(\d|page)-(size|line)$/.test(expanded)) {
    const [, level, kind] = expanded.match(/^heading-(\d|page)-(size|line)$/);
    return kind === 'size' ? `--hs-s-font-heading-${level}` : `--hs-s-leading-heading-${level}`;
  }

  /* 9) 纹理与发丝线（效果轴） */
  if (/^hairline-\d$/.test(expanded)) return `--hs-s-border-${expanded}`;
  if (expanded.startsWith('glass-')) return `--hs-s-effect-${expanded}`;

  /* 10) 安全区与密度 */
  if (/^safe-(top|bottom|left|right)$/.test(expanded)) return `--hs-s-space-${expanded}`;
  if (expanded === 'density-gap') return '--hs-s-space-density-gap';
  if (expanded === 'density-row' || expanded === 'density-cell-x' || expanded === 'density-cell-y') return `--hs-s-${expanded}`;

  /* 10.5) 品牌原始色（去品牌前缀，进原始层） */
  if (expanded.startsWith('q-')) return `--hs-p-color-brand-${expand(expanded.slice(2))}`;

  /* 10.6) 散件：交互、页签、菜单、表格等历史名 */
  const FIXED = {
    'ring-focus': '--hs-s-color-focus-ring',
    'row-gap': '--hs-s-space-row-gap',
    'content-grid-gap': '--hs-s-space-content-grid-gap',
    'press-shift': '--hs-s-space-press-shift',
    'command-list-max-height': '--hs-c-menu-command-list-max-height',
    'bottom-sheet-max': '--hs-c-sheet-max-height',
    'indicator-h': '--hs-c-tabs-indicator-height',
    'indicator-height': '--hs-c-tabs-indicator-height',
    'row-pad-x': '--hs-c-shell-row-padding-x',
    'row-pad-y': '--hs-c-shell-row-padding-y',
    'settings-row-h': '--hs-c-shell-settings-row-height',
    'settings-row-height': '--hs-c-shell-settings-row-height',
    'tab-padding-x': '--hs-c-tabs-padding-x',
    'tab-close-size': '--hs-c-tabs-close-size',
    'tab-max-width': '--hs-c-tabs-max-width',
    'tab-max-width-compact': '--hs-c-tabs-max-width-compact',
  };
  if (FIXED[expanded]) return FIXED[expanded];

  /* 11) 卡片/页面等容器角色 */
  if (/^(card|page|section|field|stack|inline)-(padding|gap|radius|block|width)$/.test(expanded)) return `--hs-s-space-${expanded}`;

  return null;
}

/* 收集 */
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (EXTS.has(path.extname(e.name))) out.push(p);
  }
  return out;
}
const SKIP_FILES = new Set([path.join(ROOT, 'foundation/tools/migrate-tokens-v2.mjs')]);
const files = SCAN_DIRS.flatMap((d) => walk(path.join(ROOT, d))).filter((f) => !SKIP_FILES.has(f));
const names = new Map(); // name -> Set(files)
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/--hs-[a-z0-9_-]+/g)) {
    if (!/^--hs-[a-z0-9_-]*[a-z0-9]$/.test(m[0])) continue;
    if (!names.has(m[0])) names.set(m[0], new Set());
    names.get(m[0]).add(path.relative(ROOT, file));
  }
}

const map = new Map();
const unmapped = [];
const collisions = new Map();
for (const name of names.keys()) {
  const next = mapName(name);
  if (!next) {
    unmapped.push(name);
    continue;
  }
  if (next === name) continue;
  map.set(name, next);
  if (!collisions.has(next)) collisions.set(next, []);
  collisions.get(next).push(name);
}
const dupTargets = [...collisions].filter(([, list]) => list.length > 1);

console.log(`扫描 ${files.length} 个文件，发现 ${names.size} 个令牌名`);
console.log(`可映射 ${map.size} 个，未映射 ${unmapped.length} 个，目标冲突 ${dupTargets.length} 组\n`);
if (unmapped.length) {
  console.log('未映射（需人工定档）:');
  for (const n of unmapped.slice(0, 60)) console.log(`  ${n}   ← ${[...names.get(n)].slice(0, 2).join(', ')}`);
  if (unmapped.length > 60) console.log(`  … 共 ${unmapped.length} 个`);
}
if (dupTargets.length) {
  console.log('\n多个旧名指向同一新名（需先合并）:');
  for (const [next, list] of dupTargets.slice(0, 30)) console.log(`  ${next} ← ${list.join(' , ')}`);
}

if (APPLY && (!dupTargets.length || FORCE)) {
  const ordered = [...map.keys()].sort((a, b) => b.length - a.length);
  let touched = 0;
  for (const file of files) {
    const original = fs.readFileSync(file, 'utf8');
    let text = original;
    for (const oldName of ordered) text = text.split(oldName).join(map.get(oldName));
    if (text !== original) {
      fs.writeFileSync(file, text);
      touched += 1;
    }
  }
  console.log(`\n已改写 ${touched} 个文件。`);
} else if (APPLY) {
  console.log('\n存在冲突，未落盘。先解决冲突再 --apply（或 --force 合并后由门禁 R1 收口）。');
  process.exitCode = 1;
}
