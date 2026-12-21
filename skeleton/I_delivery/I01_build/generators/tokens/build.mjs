#!/usr/bin/env node
/**
 * 令牌生成器：tokens/*.json → generated/tokens.css、tokens.ts、令牌对照表.md、manifest.json
 *
 * 用法：
 *   node I_delivery/I01_build/generators/tokens/build.mjs            生成
 *   node I_delivery/I01_build/generators/tokens/build.mjs --check    只比对，不一致退出 1
 *
 * 约定：
 *   - 原始刻度住 primitives.json，语义角色住 semantic.json，暗色差异住 semantic.dark.json
 *   - 语义里的 {a.b.c} 解析成 var(--a-b-c)；值最终解析到字面量用于对照表
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const A10 = path.join(root, 'A_client/A10_design_system');
const SRC = path.join(A10, 'tokens');
const OUT = path.join(SRC, 'generated');
const checkOnly = process.argv.includes('--check');

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const primitives = readJson(path.join(SRC, 'primitives.json'));
const semantic = readJson(path.join(SRC, 'semantic.json'));
const dark = readJson(path.join(SRC, 'semantic.dark.json'));

const cssName = (p) => '--' + p.join('-');
const refToVar = (v) => String(v).replace(/\{([^}]+)\}/g, (_, ref) => `var(--${ref.replaceAll('.', '-')})`);

function flatten(node, pathArr = [], type = null, out = []) {
  const inheritedType = node.$type || type;
  for (const key of Object.keys(node)) {
    if (key.startsWith('$')) continue;
    const child = node[key];
    const next = [...pathArr, key];
    if (child && typeof child === 'object' && '$value' in child) {
      out.push({ path: next, type: child.$type || inheritedType, value: child.$value, description: child.$description || '' });
    } else if (child && typeof child === 'object') {
      flatten(child, next, inheritedType, out);
    }
  }
  return out;
}

const primList = flatten(primitives).map((t) => ({ ...t, tier: 'primitive' }));
const semList = flatten(semantic).map((t) => ({ ...t, tier: 'semantic' }));
const darkList = flatten(dark).map((t) => ({ ...t, tier: 'semantic' }));

const byName = new Map([...primList, ...semList, ...darkList].map((t) => [cssName(t.path), t]));

function resolveValue(token, seen = new Set()) {
  const key = cssName(token.path);
  if (seen.has(key)) throw new Error(`循环引用：${key}`);
  seen.add(key);
  const v = token.value;
  if (typeof v === 'string' && /^\{[^}]+\}$/.test(v.trim())) {
    const target = byName.get('--' + v.trim().slice(1, -1).replaceAll('.', '-'));
    if (!target) throw new Error(`${key} 指向了不存在的令牌：${v}`);
    return resolveValue(target, seen);
  }
  return v;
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
    const g = (k, fb) => (v[k] ? resolveValue({ path: [...token.path, k], value: v[k], type: null }) : fb);
    return `${g('fontWeight', 400)} ${g('fontSize', '14px')}/${g('lineHeight', '22px')} ${g('fontFamily', 'sans-serif')}`;
  }
  if (typeof v !== 'string') {
    const composite = fmtComposite(token.type, v);
    if (composite) return composite;
  }
  return refToVar(v);
}

const showValue = (t) => {
  const v = resolveValue(t);
  if (Array.isArray(v)) return `cubic-bezier(${v.join(',')})`;
  if (v && typeof v === 'object') {
    if (t.type === 'duration') return `${v.value}${v.unit}`;
    if (t.type === 'shadow') return `${v.offsetX} ${v.offsetY} ${v.blur} ${v.spread} ${v.color}`;
  }
  if (t.type === 'typography') {
    const g = (k) => resolveValue({ path: [...t.path, k], value: t.value[k], type: null });
    return `${g('fontWeight')} ${g('fontSize')}/${g('lineHeight')}`;
  }
  return typeof v === 'string' ? v : JSON.stringify(v);
};

const line = (t, i) => `    ${cssName(t.path)}: ${toCss(t)};${' '.repeat(Math.max(1, 34 - cssName(t.path).length))}/* ${t.description || '—'} */`;

const css = `/* 自动生成：node I_delivery/I01_build/generators/tokens/build.mjs，请勿手改 */
@layer tokens {
  :where(:root) {
${primList.map(line).join('\n')}

${semList.map(line).join('\n')}
  }

  :where([data-theme="dark"]) {
${darkList.map((t) => `    ${cssName(t.path)}: ${toCss(t)};`).join('\n')}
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
const all = [...primList, ...semList];
const ts = `/* 自动生成，请勿手改 */
export const tokens = {
${all.map((t) => `  ${toTsKey(cssName(t.path))}: 'var(${cssName(t.path)})',`).join('\n')}
} as const;
`;

const table = [
  '<!-- 自动生成，请勿手改 -->',
  '# 令牌对照表',
  '',
  `共 ${all.length} 个令牌（原始 ${primList.length} / 语义 ${semList.length}）。`,
  '',
  '| 中文名 | 令牌名 | 类型 | 值 |',
  '|---|---|---|---|',
  ...all.map((t) => `| ${t.description || '—'} | \`${cssName(t.path)}\` | ${t.tier} | \`${showValue(t)}\` |`),
  '',
].join('\n');

const manifest = {
  generatedAt: 'build',
  tokens: all.map((t) => {
    const resolved = resolveValue(t);
    let value = resolved;
    if (t.type === 'typography') {
      const g = (k) => resolveValue({ path: [...t.path, k], value: t.value[k], type: null });
      value = { fontFamily: g('fontFamily'), fontSize: g('fontSize'), lineHeight: g('lineHeight'), fontWeight: g('fontWeight') };
    } else if (Array.isArray(resolved) || (resolved && typeof resolved === 'object')) {
      value = resolved; // DTCG 复合值保持结构，供工具消费
    } else {
      value = String(resolved);
    }
    return { name: cssName(t.path), tier: t.tier, type: t.type, description: t.description, value };
  }),
  dark: darkList.map((t) => ({ name: cssName(t.path), tier: t.tier, value: showValue(t) })),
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
  console.log(`✓ 生成物与源一致：${Object.keys(outputs).length} 个文件，${all.length} 个令牌`);
} else {
  console.log(`✓ 已生成 ${Object.keys(outputs).length} 个文件 + registry/catalog.json，${all.length} 个令牌（原始 ${primList.length} / 语义 ${semList.length}），暗色覆盖 ${darkList.length} 个`);
}
