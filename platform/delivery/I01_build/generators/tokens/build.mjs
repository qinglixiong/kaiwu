#!/usr/bin/env node
/**
 * 令牌生成器：primitives + semantic（tokens/semantic/<类别>.json）→ generated/
 *
 * 用法：
 *   node delivery/I01_build/generators/tokens/build.mjs            生成
 *   node delivery/I01_build/generators/tokens/build.mjs --check    只比对，不一致退出 1
 *
 * 约定（四层单向依赖）：
 *   - L1 原始刻度住 primitives.json；L2 固定语义角色住 tokens/semantic/<类别>.json，只引用不落值
 *   - 无全局暗色路径：暗色只由主题 context（themes/<id>/dark 分片）提供，见 themes/build.mjs
 *   - 语义 {a.b.c} 解析到确定值用于对照表/manifest；CSS 输出 var(--a-b-c)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadPrimitives,
  loadSemanticBase,
  resolveContext,
  resolveValue,
  listThemes,
  MODES,
} from './resolver.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const A10 = path.join(root, 'design-system/A10_design_system');
const SRC = path.join(A10, 'tokens');
const OUT = path.join(SRC, 'generated');
const checkOnly = process.argv.includes('--check');

const primitives = loadPrimitives();
const base = loadSemanticBase();

const cssName = (p) => '--' + p.join('-');

function flattenRoles(roleMap) {
  return [...roleMap.entries()].map(([path, entry]) => ({
    path: path.split('.'),
    type: entry.type,
    value: entry.value,
    description: entry.description || '',
  }));
}

const primList = flattenRoles(primitives).map((t) => ({ ...t, tier: 'primitive' }));
const semList = flattenRoles(base.roles).map((t) => ({ ...t, tier: 'semantic' }));
/* 迁移期暂存：壳私有几何/外观组（sh/ca/layout），B 包删除 legacy 后此块一并移除 */
const legacyList = flattenRoles(base.legacy).map((t) => ({ ...t, tier: 'legacy' }));

function resolveToken(token) {
  return resolveValue(token.value, { base, primitives, palette: new Map() });
}

const fmtComposite = (type, v) => {
  if (Array.isArray(v)) return `cubic-bezier(${v.join(',')})`;
  if (v && typeof v === 'object') {
    if (type === 'duration') return `${v.value}${v.unit}`;
    if (type === 'shadow') return `${v.offsetX} ${v.offsetY} ${v.blur} ${v.spread} ${v.color}`;
  }
  return null;
};

function toCss(token) {
  const v = token.value;
  if (token.type === 'typography') {
    const g = (k) => resolveToken({ path: [...token.path, k], value: v[k], type: null });
    return `${g('fontWeight')} ${g('fontSize')}/${g('lineHeight')} ${g('fontFamily')}`;
  }
  if (typeof v !== 'string') {
    const composite = fmtComposite(token.type, v);
    if (composite) return composite;
  }
  return String(v).replace(/\{([^}]+)\}/g, (_, ref) => `var(--${ref.replaceAll('.', '-')})`);
}

const showValue = (t) => {
  const v = resolveToken(t);
  if (Array.isArray(v)) return `cubic-bezier(${v.join(',')})`;
  if (v && typeof v === 'object') {
    if (t.type === 'duration') return `${v.value}${v.unit}`;
    if (t.type === 'shadow') return `${v.offsetX} ${v.offsetY} ${v.blur} ${v.spread} ${v.color}`;
  }
  if (t.type === 'typography') {
    const g = (k) => resolveToken({ path: [...t.path, k], value: t.value[k], type: null });
    return `${g('fontWeight')} ${g('fontSize')}/${g('lineHeight')}`;
  }
  return typeof v === 'string' ? v : JSON.stringify(v);
};

const line = (t) => `    ${cssName(t.path)}: ${toCss(t)};${' '.repeat(Math.max(1, 34 - cssName(t.path).length))}/* ${t.description || '—'} */`;

const css = `/* 自动生成：node delivery/I01_build/generators/tokens/build.mjs，请勿手改 */
@layer tokens {
  :where(:root) {
${primList.map(line).join('\n')}

${semList.map(line).join('\n')}

/* ↓ 迁移期壳私有几何/外观（sh/ca/layout），B 包删除 legacy 后移除，勿新增依赖 */
${legacyList.map(line).join('\n')}
  }
}

/* 尊重系统“减少动效”：非必要动效时长归零（WCAG 2.3.3 / prefers-reduced-motion） */
@media (prefers-reduced-motion: reduce) {
  :where(:root) {
    --motion-duration-fast: 0ms;
    --motion-duration-base: 0ms;
    --motion-duration-slow: 0ms;
  }
}
`;

const toTsKey = (name) => name.slice(2).replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
const all = [...primList, ...semList, ...legacyList];
const ts = `/* 自动生成，请勿手改 */
export const tokens = {
${all.map((t) => `  ${toTsKey(cssName(t.path))}: 'var(${cssName(t.path)})',`).join('\n')}
} as const;
`;

const table = [
  '<!-- 自动生成，请勿手改 -->',
  '# 令牌对照表',
  '',
  `共 ${all.length} 个令牌（原始 ${primList.length} / 语义 ${semList.length} / 迁移期壳私有 ${legacyList.length}）。`,
  '',
  '| 中文名 | 令牌名 | 类型 | 值 |',
  '|---|---|---|---|',
  ...all.map((t) => `| ${t.description || '—'} | \`${cssName(t.path)}\` | ${t.tier} | \`${showValue(t)}\` |`),
  '',
].join('\n');

/* 主题 context 角色清单 + chunks 索引（供门禁/消费方读取；运行时只加载 CSS/TS，不加载大 JSON） */
const contexts = [];
const chunks = [];
for (const theme of listThemes()) {
  for (const mode of MODES) {
    const ctx = resolveContext(theme, mode);
    contexts.push({ theme, mode, roles: [...ctx.roles.keys()] });
    chunks.push({ theme, mode, file: `themes/${theme}-${mode}.css`, roles: ctx.roles.size });
  }
}

const manifest = {
  generatedAt: 'build',
  tokens: all.map((t) => ({ name: cssName(t.path), tier: t.tier, type: t.type, value: showValue(t) })),
  chunks,
  contexts,
};

/* 组件台账：由各方案的外观契约与护照汇总，不手写 */
const compRoot = path.join(A10, 'components');
const catalog = [];
if (fs.existsSync(compRoot)) {
  for (const comp of fs.readdirSync(compRoot)) {
    const compDir = path.join(compRoot, comp);
    if (!fs.statSync(compDir).isDirectory()) continue;
    for (const recipe of fs.readdirSync(compDir)) {
      const dir = path.join(compDir, recipe);
      const ap = path.join(dir, 'appearance.json');
      if (!fs.existsSync(ap)) continue;
      const a = JSON.parse(fs.readFileSync(ap, 'utf8'));
      const pp = path.join(dir, 'passport.json');
      const mp = path.join(dir, 'manifest.json');
      const m = fs.existsSync(mp) ? JSON.parse(fs.readFileSync(mp, 'utf8')) : null;
      const cap = m?.capabilityMatrix || {};
      const capSummary = m
        ? {
            supported: Object.values(cap).filter((v) => v === 'supported').length,
            planned: Object.values(cap).filter((v) => v === 'planned').length,
            unsupported: Object.values(cap).filter((v) => v === 'unsupported').length,
          }
        : null;
      catalog.push({
        component: comp,
        recipe,
        version: fs.existsSync(pp) ? JSON.parse(fs.readFileSync(pp, 'utf8')).version : null,
        manifestRef: m ? `${m.component}/${m.recipe}` : null,
        status: m?.status ?? null,
        capabilities: capSummary,
        states: Object.entries(a.states || {}).map(([k, v]) => ({ state: k, defined: v !== 'not-applicable' })),
        sizes: Object.entries(a.sizes || {}).map(([k, v]) => ({ size: k, defined: v !== 'not-applicable' })),
        tones: Object.keys(a.tone || {}).filter((k) => a.tone[k] !== 'not-applicable'),
        componentTokens: (a.tokens || []).length,
      });
    }
  }
}
const registryDir = path.join(A10, 'registry');
const registry = { generatedAt: 'build', components: catalog.sort((x, y) => x.component.localeCompare(y.component)) };

const outputs = {
  'tokens.css': css,
  'tokens.ts': ts,
  '令牌对照表.md': table,
  'manifest.json': JSON.stringify(manifest, null, 2) + '\n',
};

let drift0 = 0;
fs.mkdirSync(OUT, { recursive: true });
const registryFile = path.join(registryDir, 'catalog.json');
const registryText = JSON.stringify(registry, null, 2) + '\n';
if (checkOnly) {
  const before = fs.existsSync(registryFile) ? fs.readFileSync(registryFile, 'utf8') : '';
  if (before !== registryText) { console.error('✗ registry/catalog.json 与组件契约不一致，请重跑 build-tokens.mjs'); drift0++; }
} else {
  fs.mkdirSync(registryDir, { recursive: true });
  fs.writeFileSync(registryFile, registryText);
}
let drift = 0;
for (const [name, content] of Object.entries(outputs)) {
  const file = path.join(OUT, name);
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (checkOnly) {
    if (before !== content) {
      console.error(`✗ ${name} 与令牌源不一致，请重跑 build-tokens.mjs`);
      drift++;
    }
  } else {
    fs.writeFileSync(file, content);
  }
}
if (checkOnly) {
  if (drift || drift0) process.exit(1);
  console.log(`✓ 生成物与源一致：${Object.keys(outputs).length} 个文件，${all.length} 个令牌，${contexts.length} 个主题 context`);
} else {
  console.log(`✓ 已生成 ${Object.keys(outputs).length} 个文件 + registry/catalog.json，${all.length} 个令牌（原始 ${primList.length} / 语义 ${semList.length}），${contexts.length} 个主题 context`);
}
