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
  { domain: 'button', rule: 'legacy-class-hs-btn', re: /(?<![A-Za-z0-9_-])hs-btn(?![A-Za-z0-9_-])/g, zh: '手写旧按钮类 hs-btn' },
  { domain: 'button', rule: 'legacy-class-btn', re: /\bclass\s*=\s*["'`][^>]{0,200}?(?<![A-Za-z0-9_-])btn(?![A-Za-z0-9_])/g, zh: '手写旧按钮类 btn / btn-*' },
  { domain: 'button', rule: 'legacy-css-btn', cssOnly: true, re: /(?<![A-Za-z0-9_-])\.btn(?![A-Za-z0-9_])/g, zh: '项目样式自定义旧 .btn 选择器' },
  { domain: 'button', rule: 'component-class-button', re: /\bbutton__[a-z0-9-]+/g, zh: '手写 Button 内部 BEM 类' },
  { domain: 'button', rule: 'button-css-selector', cssOnly: true, re: /\.button(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .button 选择器' },
  { domain: 'button', rule: 'button-class-attr', re: /class\s*=\s*["'`][^"'`]*(?<![A-Za-z0-9_-])button(?![A-Za-z0-9_-])/g, zh: '页面直接书写 class="button"' },
  { domain: 'button', rule: 'private-button-symbol', re: /(?:function|const|let|var)\s+Button\b/g, zh: '项目自建 Button 符号' },
  { domain: 'table', rule: 'legacy-class-hs-table', re: /(?<![A-Za-z0-9_-])hs-table(?![A-Za-z0-9_-])/g, zh: '手写旧表格类 hs-table' },
  { domain: 'table', rule: 'component-class-table', re: /\btable__[a-z0-9-]+/g, zh: '手写 Table 内部 BEM 类' },
  { domain: 'table', rule: 'table-css-selector', cssOnly: true, re: /\.table(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .table 选择器' },
  { domain: 'table', rule: 'table-class-attr', re: /class\s*=\s*["'`][^"'`]*(?<![A-Za-z0-9_-])table(?![A-Za-z0-9_-])/g, zh: '页面直接书写 class="table"' },
  { domain: 'table', rule: 'private-table-symbol', re: /(?:function|const|let|var)\s+Table\b/g, zh: '项目自建 Table 符号' },
  { domain: 'table', rule: 'raw-table-element', re: /createElement\(\s*["'`]table["'`]\s*\)|<table\b/g, zh: '项目直接书写/创建原生 <table> DOM（应消费 A01 Table）' },
  { domain: 'input', rule: 'legacy-class-hs-input', re: /(?<![A-Za-z0-9_-])hs-input(?![A-Za-z0-9_-])/g, zh: '手写旧输入类 hs-input' },
  { domain: 'input', rule: 'legacy-class-app-input', re: /(?<![A-Za-z0-9_-])app-input(?![A-Za-z0-9_-])/g, zh: '项目自建 app-input 类' },
  { domain: 'input', rule: 'component-class-input', re: /\binput__[a-z0-9-]+/g, zh: '手写 Input 内部 BEM 类' },
  { domain: 'input', rule: 'input-css-selector', cssOnly: true, re: /\.input(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .input 选择器' },
  { domain: 'input', rule: 'input-class-attr', re: /class\s*=\s*["'`][^"'`]*(?<![A-Za-z0-9_-])input(?![A-Za-z0-9_-])/g, zh: '页面直接书写 class="input"' },
  { domain: 'input', rule: 'private-input-symbol', re: /(?:function|const|let|var)\s+Input\b/g, zh: '项目自建 Input 符号' },
  { domain: 'input', rule: 'raw-input-element', re: /createElement\(\s*["'`]input["'`]\s*\)|<input\b(?![^>]*\btype\s*=\s*["'`]?(?:hidden|checkbox|radio|file)\b)/g, zh: '项目直接书写/创建原生文本 <input> DOM（应消费 A01 Input）' },
  { domain: 'select', rule: 'legacy-class-hs-select', re: /(?<![A-Za-z0-9_-])hs-select(?![A-Za-z0-9_-])/g, zh: '手写旧下拉类 hs-select' },
  { domain: 'select', rule: 'legacy-class-app-select', re: /(?<![A-Za-z0-9_-])app-select(?![A-Za-z0-9_-])/g, zh: '项目自建 app-select 类' },
  { domain: 'select', rule: 'component-class-select', re: /\bselect__[a-z0-9-]+/g, zh: '手写 Select 内部 BEM 类' },
  { domain: 'select', rule: 'select-css-selector', cssOnly: true, re: /\.select(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .select 选择器' },
  { domain: 'select', rule: 'select-class-attr', re: /class\s*=\s*["'`][^"'`]*(?<![A-Za-z0-9_-])select(?![A-Za-z0-9_-])/g, zh: '页面直接书写 class="select"' },
  { domain: 'select', rule: 'private-select-symbol', re: /(?:function|const|let|var)\s+Select\b/g, zh: '项目自建 Select 符号' },
  { domain: 'select', rule: 'raw-select-element', re: /createElement\(\s*["'`]select["'`]\s*\)|(?<![A-Za-z0-9_-])<select\b/g, zh: '项目直接书写/创建原生 <select> DOM（应消费 A01 Select）' },
  { domain: 'field', rule: 'legacy-class-hs-field', re: /(?<![A-Za-z0-9_-])hs-field(?![A-Za-z0-9_-])/g, zh: '手写旧字段类 hs-field' },
  { domain: 'field', rule: 'legacy-class-app-field', re: /(?<![A-Za-z0-9_-])app-field(?![A-Za-z0-9_-])/g, zh: '项目自建 app-field 类' },
  { domain: 'field', rule: 'legacy-class-form-field', re: /(?<![A-Za-z0-9_-])form-field(?![A-Za-z0-9_-])/g, zh: '项目自建 form-field 类' },
  { domain: 'field', rule: 'component-class-field', re: /(?<![A-Za-z0-9_-])field__[a-z0-9-]+/g, zh: '手写 Field 内部 BEM 类' },
  { domain: 'field', rule: 'field-css-selector', cssOnly: true, re: /\.field(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .field 选择器' },
  { domain: 'field', rule: 'field-class-attr', re: /class\s*=\s*["'`][^"'`]*(?<![A-Za-z0-9_-])field(?![A-Za-z0-9_-])/g, zh: '页面直接书写 class="field"' },
  { domain: 'field', rule: 'private-field-symbol', re: /(?:function|const|let|var)\s+Field\b/g, zh: '项目自建 Field 符号' },
  { domain: 'dialog', rule: 'legacy-class-hs-dialog', re: /(?<![A-Za-z0-9_-])hs-dialog(?![A-Za-z0-9_-])/g, zh: '手写旧弹窗类 hs-dialog' },
  { domain: 'dialog', rule: 'component-class-dialog', re: /(?<![A-Za-z0-9_-])dialog__[a-z0-9-]+/g, zh: '手写 Dialog 内部 BEM 类' },
  { domain: 'dialog', rule: 'dialog-css-selector', cssOnly: true, re: /\.dialog(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .dialog 选择器' },
  { domain: 'dialog', rule: 'dialog-class-attr', re: /class\s*=\s*["'`][^"'`]*(?<![A-Za-z0-9_-])dialog(?![A-Za-z0-9_-])/g, zh: '页面直接书写 class="dialog"' },
  { domain: 'dialog', rule: 'private-dialog-symbol', re: /(?:function|const|let|var)\s+Dialog\b/g, zh: '项目自建 Dialog 符号' },
  { domain: 'dialog', rule: 'raw-dialog-element', re: /createElement\(\s*["'`]dialog["'`]\s*\)|<dialog\b/g, zh: '项目直接书写/创建原生 <dialog> DOM（应消费 A01 Dialog）' },
  { domain: 'tabs', rule: 'legacy-class-hs-tabs', re: /(?<![A-Za-z0-9_-])hs-tabs?(?![A-Za-z0-9_-])/g, zh: '手写旧标签页类 hs-tabs' },
  { domain: 'tabs', rule: 'component-class-tabs', re: /(?<![A-Za-z0-9_-])tabs?__[a-z0-9-]+/g, zh: '手写 Tabs 内部 BEM 类' },
  { domain: 'tabs', rule: 'tabs-css-selector', cssOnly: true, re: /\.tabs?(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .tabs 选择器' },
  { domain: 'tabs', rule: 'tabs-class-attr', re: /class\s*=\s*["'`][^"'`]*(?<![A-Za-z0-9_-])tabs?(?![A-Za-z0-9_-])/g, zh: '页面直接书写 class="tabs"' },
  { domain: 'tabs', rule: 'private-tabs-symbol', re: /(?:function|const|let|var)\s+Tabs\b/g, zh: '项目自建 Tabs 符号' },
  { domain: 'tag', rule: 'legacy-class-hs-badge', re: /(?<![A-Za-z0-9_-])hs-badge(?![A-Za-z0-9_-])/g, zh: '手写旧徽标类 hs-badge' },
  { domain: 'tag', rule: 'legacy-class-app-tag', re: /(?<![A-Za-z0-9_-])app-tag(?![A-Za-z0-9_-])/g, zh: '项目自建 app-tag 类' },
  { domain: 'tag', rule: 'component-class-tag', re: /\btag__[a-z0-9-]+/g, zh: '手写 Tag 内部 BEM 类' },
  { domain: 'tag', rule: 'tag-css-selector', cssOnly: true, re: /\.tag(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .tag 选择器' },
  { domain: 'tag', rule: 'tag-class-attr', re: /class\s*=\s*["'`][^"'`]*(?<![A-Za-z0-9_-])tag(?![A-Za-z0-9_-])/g, zh: '页面直接书写 class="tag"' },
  { domain: 'tag', rule: 'private-tag-symbol', re: /(?:function|const|let|var)\s+Tag\b/g, zh: '项目自建 Tag 符号' },
  { domain: 'tooltip', rule: 'legacy-class-hs-tooltip', re: /(?<![A-Za-z0-9_-])hs-tooltip(?![A-Za-z0-9_-])/g, zh: '手写旧提示类 hs-tooltip' },
  { domain: 'tooltip', rule: 'component-class-tooltip', re: /\btooltip__[a-z0-9-]+/g, zh: '手写 Tooltip 内部 BEM 类' },
  { domain: 'tooltip', rule: 'tooltip-css-selector', cssOnly: true, re: /\.tooltip(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .tooltip 选择器' },
  { domain: 'tooltip', rule: 'tooltip-class-attr', re: /class\s*=\s*["'`][^"'`]*(?<![A-Za-z0-9_-])tooltip(?![A-Za-z0-9_-])/g, zh: '页面直接书写 class="tooltip"' },
  { domain: 'tooltip', rule: 'private-tooltip-symbol', re: /(?:function|const|let|var)\s+Tooltip\b/g, zh: '项目自建 Tooltip 符号' },
  { domain: 'toast', rule: 'legacy-class-hs-toast', re: /(?<![A-Za-z0-9_-])hs-toast(?![A-Za-z0-9_-])/g, zh: '手写旧轻提示类 hs-toast' },
  { domain: 'toast', rule: 'component-class-toast', re: /\btoast__[a-z0-9-]+/g, zh: '手写 Toast 内部 BEM 类' },
  { domain: 'toast', rule: 'toast-css-selector', cssOnly: true, re: /\.toast(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .toast 选择器' },
  { domain: 'toast', rule: 'toast-class-name', re: /className\s*=\s*["'`][^"'`]*(?<![A-Za-z0-9_-])toast(?![A-Za-z0-9_-])/g, zh: '脚本直接设置 className=toast' },
  { domain: 'toast', rule: 'toast-class-attr', re: /class\s*=\s*["'`][^"'`]*(?<![A-Za-z0-9_-])toast(?![A-Za-z0-9_-])/g, zh: '页面直接书写 class="toast"' },
  { domain: 'toast', rule: 'private-toast-symbol', re: /(?:function|const|let|var)\s+Toast\b/g, zh: '项目自建 Toast 符号' },
  { domain: 'counter-badge', rule: 'legacy-class-hs-counter-badge', re: /(?<![A-Za-z0-9_-])hs-counter-badge(?![A-Za-z0-9_-])/g, zh: '手写旧计数徽标类 hs-counter-badge' },
  { domain: 'counter-badge', rule: 'component-class-counter-badge', re: /(?<![A-Za-z0-9_-])(?:counter-badge|counterBadge)__[a-z0-9-]+/g, zh: '手写 CounterBadge 内部 BEM 类' },
  { domain: 'counter-badge', rule: 'counter-badge-css-selector', cssOnly: true, re: /\.counter-badge(?![A-Za-z0-9_-])/g, zh: '项目样式自定义 .counter-badge 选择器' },
  { domain: 'counter-badge', rule: 'counter-badge-class-attr', re: /class\s*=\s*["'`][^"'`]*(?<![A-Za-z0-9_-])counter-badge(?![A-Za-z0-9_-])/g, zh: '页面直接书写 class="counter-badge"' },
  { domain: 'counter-badge', rule: 'private-counter-badge-symbol', re: /(?:function|const|let|var)\s+CounterBadge\b/g, zh: '项目自建 CounterBadge 符号' },
];

export function scanProjectViolations(repoRoot, domain = 'all') {
  const dir = path.join(repoRoot, 'projects');
  const skipDirs = new Set(['node_modules', 'data', 'dist', 'dist_build', 'output', 'out', '.git']);
  const grouped = new Map();
  const walk = (d) => {
    if (!fs.existsSync(d)) return;
    // 已安装的能力资产包（带 .provenance.json）是平台源码的项目内副本，不是项目手写代码。
    if (fs.existsSync(path.join(d, '.provenance.json'))) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        if (!skipDirs.has(e.name)) walk(p);
        continue;
      }
      if (!/\.(mjs|js|ts|tsx|css|html)$/.test(e.name)) continue;
      const text = fs.readFileSync(p, 'utf8');
      for (const { rule, re, domain: ruleDomain, cssOnly } of PROJECT_RULES) {
        if (domain !== 'all' && ruleDomain !== domain) continue;
        if (cssOnly && !/\.(css|html)$/.test(e.name)) continue;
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
