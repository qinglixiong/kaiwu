// 门禁共用：组件清单 / 项目手写组件扫描 / 展台覆盖校验（纯读，不写盘）
import fs from 'node:fs';
import path from 'node:path';
import { validate } from './schema-lite.mjs';

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function a10ComponentsRoot(skeleton) {
  return path.join(skeleton, 'design-system/A10_design_system/components');
}

/** 读取全部 A10 组件清单：components/<component>/<recipe>/manifest.json */
export function loadManifests(skeleton) {
  const root = a10ComponentsRoot(skeleton);
  const entries = [];
  if (!fs.existsSync(root)) return entries;
  for (const component of fs.readdirSync(root).sort()) {
    const compDir = path.join(root, component);
    if (!fs.statSync(compDir).isDirectory()) continue;
    for (const recipe of fs.readdirSync(compDir).sort()) {
      const dir = path.join(compDir, recipe);
      if (!fs.statSync(dir).isDirectory()) continue;
      const file = path.join(dir, 'manifest.json');
      if (!fs.existsSync(file)) continue;
      entries.push({
        component,
        recipe,
        dir,
        file,
        rel: path.relative(skeleton, file).replaceAll(path.sep, '/'),
        manifest: readJson(file),
        passport: fs.existsSync(path.join(dir, 'passport.json')) ? readJson(path.join(dir, 'passport.json')) : null,
        appearance: fs.existsSync(path.join(dir, 'appearance.json')) ? readJson(path.join(dir, 'appearance.json')) : null,
        lookCss: fs.existsSync(path.join(dir, 'look.css')) ? path.join(dir, 'look.css') : null,
      });
    }
  }
  return entries;
}

/** A10 下已有组件目录的组件名（缺任一清单即视为未登记） */
export function componentsWithoutManifest(skeleton) {
  const root = a10ComponentsRoot(skeleton);
  const withManifest = new Set(loadManifests(skeleton).map((e) => e.component));
  if (!fs.existsSync(root)) return [];
  return fs
    .readdirSync(root)
    .filter((name) => fs.statSync(path.join(root, name)).isDirectory())
    .filter((name) => !withManifest.has(name))
    .sort();
}

/** 清单语义校验：schema、维度↔能力矩阵、supported 能力预览覆盖、预览唯一/合法 */
export function validateManifestEntry(entry, schema) {
  const errors = [];
  const { manifest: m, rel } = entry;
  const push = (msg) => errors.push(`${rel}: ${msg}`);

  for (const e of validate(m, schema)) push(`schema ${e}`);
  if (m.component !== entry.component || m.recipe !== entry.recipe) push(`清单 component/recipe 与目录不一致（${m.component}/${m.recipe} vs ${entry.component}/${entry.recipe}）`);

  const dims = [
    ['variants', 'variant'],
    ['tones', 'tone'],
    ['sizes', 'size'],
    ['states', 'state'],
  ];
  const caps = m.capabilityMatrix || {};
  for (const [field, prefix] of dims) {
    const list = m[field] || [];
    for (const value of list) {
      const key = `${prefix}.${value}`;
      if (caps[key] !== 'supported') push(`标准维度 ${field}=${value} 必须在 capabilityMatrix 标记 supported（${key}）`);
    }
    for (const [key, status] of Object.entries(caps)) {
      if (!key.startsWith(prefix + '.')) continue;
      const value = key.slice(prefix.length + 1);
      if (status === 'supported' && !list.includes(value)) push(`能力矩阵 ${key} 为 supported，但 ${field} 未声明 ${value}`);
    }
    const prop = m.props?.[prefix];
    if (prop) {
      if (typeof prop.default !== 'string' || !list.includes(prop.default)) push(`props.${prefix}.default 必须落在 ${field} 列表内`);
      if (Array.isArray(prop.enum)) {
        const a = [...prop.enum].sort().join('|');
        const b = [...list].sort().join('|');
        if (a !== b) push(`props.${prefix}.enum（${prop.enum.join(' / ')}）与 ${field}（${list.join(' / ')}）不一致：两处各写一套必然漂移`);
      }
    }
  }

  const previewIds = new Set();
  const previewCaps = new Set();
  for (const p of m.previews || []) {
    if (previewIds.has(p.id)) push(`preview id 重复：${p.id}`);
    previewIds.add(p.id);
    if (!p.capability) {
      push(`preview ${p.id} 缺 capability：supported 能力必须可追溯到预览`);
      continue;
    }
    previewCaps.add(p.capability);
    if (!(p.capability in caps)) push(`preview ${p.id} 的 capability 未在 capabilityMatrix 登记：${p.capability}`);
    else if (caps[p.capability] !== 'supported') push(`preview ${p.id} 引用了非 supported 能力：${p.capability}（${caps[p.capability]}）`);
  }
  for (const [key, status] of Object.entries(caps)) {
    if (status !== 'supported') continue;
    if (!previewCaps.has(key)) push(`supported 能力缺清单预览：${key}`);
  }
  if (new Set(m.slots || []).size !== (m.slots || []).length) push('slots 存在重复项');
  if (!m.a11y?.keyboard?.length) push('a11y.keyboard 不能为空');
  for (const token of m.tokens || []) {
    if (!/^--[a-z0-9-]+$/.test(token)) push(`tokens 出现非法令牌名：${token}`);
  }
  return errors;
}

/** 清单 ↔ A01 结构/语义契约对齐检查 */
export function checkManifestAgainstContract(entry, contracts, errors) {
  const m = entry.manifest;
  const ref = `${m.component}/${m.recipe}`;
  const contract = contracts?.[m.component];
  if (!contract) {
    errors.push(`${entry.rel}: A01 契约缺组件 ${m.component}`);
    return;
  }
  if (contract.manifestRef !== ref) errors.push(`${entry.rel}: A01 components.json 的 ${m.component}.manifestRef 应为 ${ref}，实际 ${contract.manifestRef || '（空）'}`);
  if (contract.apg !== m.a11y?.apg) errors.push(`${entry.rel}: A01 apg（${contract.apg}）与清单 a11y.apg（${m.a11y?.apg}）不一致`);
  const cs = [...(contract.slots || [])].sort().join(',');
  const ms = [...(m.slots || [])].sort().join(',');
  if (cs !== ms) errors.push(`${entry.rel}: A01 slots（${cs}）与清单 slots（${ms}）不一致`);
  for (const field of ['variants', 'tones', 'sizes']) {
    const attr = `data-${field === 'variants' ? 'variant' : field === 'tones' ? 'tone' : 'size'}`;
    if ((m[field] || []).length && !(contract.dataAttributes || []).includes(attr)) errors.push(`${entry.rel}: A01 dataAttributes 缺 ${attr}`);
  }
  if ((m.states || []).length && !(contract.dataAttributes || []).includes('data-state')) errors.push(`${entry.rel}: A01 dataAttributes 缺 data-state`);
  const cname = [...(contract.nameFrom || [])].sort().join(',');
  const mname = [...(m.a11y?.nameFrom || [])].sort().join(',');
  if (cname !== mname) errors.push(`${entry.rel}: A01 nameFrom（${cname}）与清单 a11y.nameFrom（${mname}）不一致`);
}

/* 项目手写标准组件类/自建 Button 扫描：存量基线只减不增，新增即红 */
const PROJECT_RULES = [
  { domain: 'button', rule: 'legacy-class-hs-btn', re: /\bhs-btn\b/g, zh: '手写旧按钮类 hs-btn' },
  { domain: 'button', rule: 'legacy-class-btn', re: /\bclass\s*=\s*["'`][^>]{0,200}?(?<![A-Za-z0-9_-])btn(?![A-Za-z0-9_])/g, zh: '手写旧按钮类 btn / btn-*' },
  { domain: 'button', rule: 'legacy-css-btn', re: /(?<![A-Za-z0-9_-])\.btn(?![A-Za-z0-9_])/g, zh: '项目样式自定义旧 .btn 选择器' },
  { domain: 'button', rule: 'component-class-button', re: /\bbutton__[a-z0-9-]+/g, zh: '手写 Button 内部 BEM 类' },
  { domain: 'button', rule: 'button-css-selector', re: /\.button(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .button 选择器' },
  { domain: 'button', rule: 'button-class-attr', re: /class\s*=\s*["'`][^"'`]*\bbutton\b/g, zh: '页面直接书写 class="button"' },
  { domain: 'button', rule: 'private-button-symbol', re: /(?:function|const|let|var)\s+Button\b/g, zh: '项目自建 Button 符号' },
  { domain: 'table', rule: 'legacy-class-hs-table', re: /\bhs-table\b/g, zh: '手写旧表格类 hs-table' },
  { domain: 'table', rule: 'component-class-table', re: /\btable__[a-z0-9-]+/g, zh: '手写 Table 内部 BEM 类' },
  { domain: 'table', rule: 'table-css-selector', re: /\.table(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .table 选择器' },
  { domain: 'table', rule: 'table-class-attr', re: /class\s*=\s*["'`][^"'`]*\btable\b/g, zh: '页面直接书写 class="table"' },
  { domain: 'table', rule: 'private-table-symbol', re: /(?:function|const|let|var)\s+Table\b/g, zh: '项目自建 Table 符号' },
  { domain: 'table', rule: 'raw-table-element', re: /createElement\(\s*["'`]table["'`]\s*\)|<table\b/g, zh: '项目直接书写/创建原生 <table> DOM（应消费 A01 Table）' },
];

export function scanProjectViolations(repoRoot, domain = 'all') {
  const dir = path.join(repoRoot, 'projects');
  const skipDirs = new Set(['node_modules', 'data', 'dist', 'dist_build', 'output', 'out', '.git']);
  const grouped = new Map();
  const walk = (d) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        if (!skipDirs.has(e.name)) walk(p);
        continue;
      }
      if (!/\.(mjs|js|ts|tsx|css|html)$/.test(e.name)) continue;
      const text = fs.readFileSync(p, 'utf8');
      for (const { rule, re, domain: ruleDomain } of PROJECT_RULES) {
        if (domain !== 'all' && ruleDomain !== domain) continue;
        const hits = text.match(re);
        if (!hits) continue;
        const key = `${path.relative(repoRoot, p).replaceAll(path.sep, '/')}||${rule}`;
        const prev = grouped.get(key);
        grouped.set(key, { file: path.relative(repoRoot, p).replaceAll(path.sep, '/'), rule, count: (prev?.count || 0) + hits.length });
      }
    }
  };
  walk(dir);
  return [...grouped.values()].sort((a, b) => a.file.localeCompare(b.file) || a.rule.localeCompare(b.rule));
}

export function projectRuleZh(rule) {
  return PROJECT_RULES.find((r) => r.rule === rule)?.zh || rule;
}