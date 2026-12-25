// I01 组件展台生成器 · 纯渲染内核（被 build.mjs 与验收台共用，读源码不读 dist）
// 唯一数据源：A10 组件清单（components/<component>/<recipe>/manifest.json；分类与中文名读同目录 passport.json）
// 形态对齐成熟 UI 组件库官方文档站：组件树归宿主壳（验收台统一侧栏），文档主区不放第二套侧栏导航；
// 画廊 = 可搜索的视觉组件索引（真实组件小样 + 中文名/英文名/一句话用途）；
// 组件详情 = 精简页眉 + 交互体验舞台（真实控件轴 + 代码联动/复制）+ 精选场景示例（真实预览 + 可复制代码）
//            + API 属性表 + 简短使用与无障碍 + 默认折叠的「质量与来源」。
// 真实预览路径：A01 声明式 API → A08 VNode 字符串渲染器（与生产同源）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WORKBENCH_RUNTIME } from './runtime.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../../..');

/** 展台主题 id：取 shell.config.mjs 的 design.theme（缺省 standard）；不在模板/渲染里写死主题名 */
export async function loadConfigTheme() {
  try {
    const cfg = (await import(pathToFileURL(path.join(repoRoot, 'shell.config.mjs')).href)).default ?? {};
    return String(cfg?.design?.theme || 'standard');
  } catch { return 'standard'; }
}

const esc = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const read = (file) => fs.readFileSync(file, 'utf8');
const readJson = (file) => JSON.parse(read(file));

export const WORKBENCH_CATALOG_PATH = 'platform/design-system/A10_design_system/~组件展台';
export const WORKBENCH_QUICK_LABEL = '组件展台 · 文档与预览';

/* 组件分类与中文名唯一事实源：A10_design_system/registry/component-taxonomy.json */
const FALLBACK_CATEGORIES = [{ id: 'other', title: '其他' }];
function loadTaxonomy(skeleton) {
  const file = path.join(skeleton, 'design-system/A10_design_system/registry/component-taxonomy.json');
  if (!fs.existsSync(file)) return { categories: FALLBACK_CATEGORIES, components: {} };
  const tax = readJson(file);
  const categories = Array.isArray(tax.categories) && tax.categories.length ? tax.categories : FALLBACK_CATEGORIES;
  return { categories, components: tax.components || {} };
}

const pascal = (name) =>
  String(name || '')
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');

export function discoverManifestEntries(skeleton) {
  const compRoot = path.join(skeleton, 'design-system/A10_design_system/components');
  const entries = [];
  if (!fs.existsSync(compRoot)) return entries;
  for (const component of fs.readdirSync(compRoot).sort()) {
    const compDir = path.join(compRoot, component);
    if (!fs.statSync(compDir).isDirectory()) continue;
    for (const recipe of fs.readdirSync(compDir).sort()) {
      const dir = path.join(compDir, recipe);
      const file = path.join(dir, 'manifest.json');
      if (!fs.existsSync(file)) continue;
      entries.push({
        component,
        recipe,
        dir,
        manifestFile: file,
        manifestPath: path.relative(skeleton, file).replaceAll(path.sep, '/'),
        manifest: readJson(file),
      });
    }
  }
  return entries;
}

/* 文档树/总览只收有完整清单的组件；只有护照与外观的组件列入「筹备中」清单，不进导航、不出半成品文档页 */
export function discoverComponents(skeleton) {
  const compRoot = path.join(skeleton, 'design-system/A10_design_system/components');
  const documented = [];
  const pending = [];
  const tax = loadTaxonomy(skeleton);
  const categoryTitle = new Map(tax.categories.map((c) => [c.id, c.title]));
  const fallbackCategory = categoryTitle.has('other') ? 'other' : tax.categories[0].id;
  if (!fs.existsSync(compRoot)) return { documented, pending, categories: tax.categories };
  const metaOf = (component) => {
    const meta = tax.components[component] || {};
    const cat = categoryTitle.has(meta.category) ? meta.category : fallbackCategory;
    return { cn: meta.cn || component, category: cat, categoryTitle: categoryTitle.get(cat) };
  };
  for (const component of fs.readdirSync(compRoot).sort()) {
    const compDir = path.join(compRoot, component);
    if (!fs.statSync(compDir).isDirectory()) continue;
    for (const recipe of fs.readdirSync(compDir).sort()) {
      const dir = path.join(compDir, recipe);
      if (!fs.statSync(dir).isDirectory()) continue;
      const manifestFile = path.join(dir, 'manifest.json');
      if (!fs.existsSync(manifestFile)) {
        pending.push({ component, recipe, key: `${component}/${recipe}`, en: pascal(component), ...metaOf(component) });
        continue;
      }
      const base = {
        component,
        recipe,
        key: `${component}/${recipe}`,
        en: pascal(component),
        ...metaOf(component),
      };
      documented.push({
        ...base,
        dir,
        manifestFile,
        manifestPath: path.relative(skeleton, manifestFile).replaceAll(path.sep, '/'),
        manifest: readJson(manifestFile),
      });
    }
  }
  return { documented, pending, categories: tax.categories };
}

function groupByCategory(entries, categories) {
  const map = new Map(categories.map((c) => [c.id, []]));
  for (const e of entries) {
    if (!map.has(e.category)) map.set(e.category, []);
    map.get(e.category).push(e);
  }
  for (const list of map.values()) list.sort((a, b) => a.component.localeCompare(b.component));
  return categories.map((c) => ({ ...c, entries: map.get(c.id) || [] })).filter((c) => c.entries.length);
}

function iconSprite(skeleton, iconNames) {
  const iconDir = path.join(skeleton, 'design-system/A10_design_system/icons');
  const indexFile = path.join(iconDir, 'index.json');
  const names = new Set(iconNames);
  if (!fs.existsSync(indexFile) || !names.size) return '';
  const symbols = [];
  for (const name of [...names].sort()) {
    const svgFile = path.join(iconDir, 'svg', `${name}.svg`);
    if (!fs.existsSync(svgFile)) continue;
    const raw = read(svgFile).trim();
    const viewBox = (raw.match(/viewBox="([^"]+)"/) || [])[1] || '0 0 24 24';
    const inner = raw.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
    symbols.push(
      `<symbol id="icon-${esc(name)}" viewBox="${esc(viewBox)}"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</g></symbol>`,
    );
  }
  if (!symbols.length) return '';
  return `<svg class="wb-sprite" aria-hidden="true" focusable="false">${symbols.join('')}</svg>`;
}

const WORKBENCH_CSS = `
.wb-sprite { position: absolute; inline-size: 0; block-size: 0; overflow: hidden; }
.wb-app [hidden] { display: none !important; }
.wb-body { margin: 0; padding: 0; background: var(--color-bg-canvas); }
.wb-app { display: block; min-block-size: 100vh; color: var(--color-text-primary); font: var(--text-body); }
.wb-app * { box-sizing: border-box; }
.wb-main { min-inline-size: 0; padding: var(--space-inset-lg) var(--space-inset-xl, 32px) 64px; }
.wb { display: flex; flex-direction: column; gap: var(--space-stack-lg); min-inline-size: 0; max-inline-size: 1080px; margin-inline: auto; color: var(--color-text-primary); font: var(--text-body); }
.wb h1, .wb h2, .wb h3 { margin: 0; color: var(--color-text-primary); }
.wb h1 { font: var(--text-title); }
.wb h2 { font: var(--text-heading); }
.wb h3 { font: var(--text-body-strong); }
.wb p { margin: 0; color: var(--color-text-secondary); }
.wb a { color: var(--color-text-link, var(--color-brand-text)); text-decoration: none; }
.wb a:hover { text-decoration: none; }
.wb code { font: var(--text-code); }
.wb-hero { display: flex; flex-direction: column; gap: 8px; min-inline-size: 0; }
.wb-hero__crumb { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--color-text-tertiary); font: var(--text-caption); }
.wb-hero__crumb a { color: var(--color-text-secondary); }
.wb-hero__desc { color: var(--color-text-secondary); font: var(--text-body); max-inline-size: 72ch; }
.wb-tag { display: inline-flex; align-items: center; padding-inline: var(--space-inset-xs); border: 1px solid var(--color-border-hairline); border-radius: var(--radius-pill); background: var(--color-bg-sunken); color: var(--color-text-secondary); font: var(--text-caption); white-space: nowrap; }
.wb-note { display: flex; flex-direction: column; gap: 6px; padding: var(--space-inset-md); border: 1px solid var(--color-border-hairline); border-radius: var(--radius-surface); background: var(--color-bg-raised); color: var(--color-text-secondary); font: var(--text-control); }
.wb-note--danger { border-color: var(--color-border-danger); color: var(--color-danger-text); }
.wb-toc { position: sticky; top: 0; z-index: 2; display: flex; gap: 4px; overflow-x: auto; padding: 8px 0; background: var(--color-bg-canvas); border-block-end: 1px solid var(--color-border-hairline); }
.wb-toc button { flex: none; padding: 4px 10px; border: 0; border-radius: var(--radius-pill); background: transparent; color: var(--color-text-secondary); font: var(--text-caption); font-family: inherit; cursor: pointer; white-space: nowrap; }
.wb-toc button:hover { background: var(--color-bg-hover); color: var(--color-text-primary); }
.wb-toc button.is-active { background: var(--color-bg-selected, var(--color-bg-sunken)); color: var(--color-brand-text, var(--color-text-primary)); font-weight: 600; }
.wb-section { display: flex; flex-direction: column; gap: var(--space-stack-md); min-inline-size: 0; scroll-margin-block-start: 56px; }
.wb-section > h2 { padding-block-end: 6px; border-block-end: 1px solid var(--color-border-hairline); }
.wb-section__lead { color: var(--color-text-secondary); font: var(--text-caption); }
.wb-gallery-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-inline-md); }
.wb-search { display: flex; align-items: center; gap: 8px; min-inline-size: min(100%, 320px); flex: 1 1 260px; max-inline-size: 420px; padding: 0 var(--space-inset-sm); min-block-size: var(--size-control-md, 36px); border: 1px solid var(--color-border-hairline); border-radius: var(--radius-control); background: var(--color-bg-raised); }
.wb-search:focus-within { border-color: var(--color-border-focus, var(--color-brand-text)); }
.wb-search input { inline-size: 100%; border: 0; outline: 0; background: transparent; color: var(--color-text-primary); font: var(--text-control); }
.wb-search__count { color: var(--color-text-tertiary); font: var(--text-caption); white-space: nowrap; }
.wb-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: var(--space-stack-md); }
.wb-card { display: flex; flex-direction: column; min-inline-size: 0; border: 1px solid var(--color-border-hairline); border-radius: var(--radius-surface); background: var(--color-bg-raised); color: inherit; overflow: hidden; transition: border-color .15s ease, box-shadow .15s ease; }
.wb-card:hover { border-color: var(--color-border-focus, var(--color-border-hairline)); box-shadow: var(--shadow-card, 0 2px 8px rgba(0,0,0,.06)); }
.wb-card__preview { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; min-block-size: 116px; max-block-size: 150px; padding: var(--space-inset-md); overflow: hidden; border-block-end: 1px solid var(--color-border-hairline); background: var(--color-bg-canvas); }
.wb-card__preview > * { max-inline-size: 100%; }
.wb-card__preview > table, .wb-card__preview > [role="table"] { transform: scale(.86); transform-origin: top left; }
.wb-card__preview > .counter-badge { position: static; }
.wb-card__body { display: flex; flex-direction: column; gap: 6px; padding: var(--space-inset-md); flex: 1; }
.wb-card__top { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; }
.wb-card__name { color: var(--color-text-primary); font: var(--text-body-strong); }
.wb-card__en { color: var(--color-text-tertiary); font: var(--text-caption); }
.wb-card__desc { color: var(--color-text-secondary); font: var(--text-caption); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.wb-card__more { margin-block-start: auto; padding-block-start: 6px; color: var(--color-brand-text, var(--color-text-link)); font: var(--text-caption); }
.wb-playground { display: flex; flex-direction: column; gap: var(--space-stack-sm); min-inline-size: 0; }
.wb-playground__bar { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--space-inline-md); }
.wb-playground__hint { color: var(--color-text-tertiary); font: var(--text-caption); }
.wb-controls { display: flex; flex-wrap: wrap; gap: var(--space-inline-md); }
.wb-control { display: flex; flex-direction: column; gap: 4px; color: var(--color-text-secondary); font: var(--text-caption); }
.wb-control select { min-block-size: var(--size-control-md, 36px); padding-inline: var(--space-inset-sm); border: 1px solid var(--color-border-hairline); border-radius: var(--radius-control); background: var(--color-bg-surface, var(--color-bg-raised)); color: var(--color-text-primary); font: var(--text-control); }
.wb-playground__stage { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-inline-md); min-block-size: 112px; padding: var(--space-inset-lg); overflow-x: auto; border: 1px solid var(--color-border-hairline); border-radius: var(--radius-surface); background: var(--color-bg-raised); }
.wb-playground__stage > * { flex: none; max-inline-size: 100%; }
.wb-playground__item { display: contents; }
.wb-playground__stage > .counter-badge, .wb-playground__item > .counter-badge { position: static; }
.wb-codebar { position: relative; display: flex; flex-direction: column; min-inline-size: 0; border: 1px solid var(--color-border-hairline); border-radius: var(--radius-control); background: var(--color-bg-sunken); overflow: hidden; }
.wb-codebar__bar { display: flex; justify-content: flex-end; padding: 6px 8px 0; }
.wb-copy { border: 1px solid var(--color-border-hairline); border-radius: var(--radius-control); background: var(--color-bg-raised); color: var(--color-text-secondary); font: var(--text-caption); font-family: inherit; padding: 3px 8px; cursor: pointer; }
.wb-copy:hover { color: var(--color-text-primary); background: var(--color-bg-hover); }
.wb-code { margin: 0; max-inline-size: 100%; padding: var(--space-inset-sm) var(--space-inset-md, 16px); overflow: auto; background: transparent; color: var(--color-text-primary); font: var(--text-code); white-space: pre; tab-size: 2; }
.wb-examples { display: flex; flex-direction: column; gap: var(--space-stack-md); }
.wb-example { display: flex; flex-direction: column; gap: 0; min-inline-size: 0; border: 1px solid var(--color-border-hairline); border-radius: var(--radius-surface); background: var(--color-bg-raised); overflow: hidden; }
.wb-example__head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; padding: var(--space-inset-md) var(--space-inset-md) 0; }
.wb-example__desc { color: var(--color-text-secondary); font: var(--text-caption); }
.wb-example__stage { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-inline-md); min-block-size: 88px; padding: var(--space-inset-md); margin: var(--space-inset-sm) var(--space-inset-md) var(--space-inset-md); overflow-x: auto; border-radius: var(--radius-control); background: var(--color-bg-canvas); }
.wb-example__stage > * { flex: none; max-inline-size: 100%; }
.wb-example__stage > table, .wb-example__stage > [role="table"] { flex: 1 1 100%; }
.wb-example__stage > .counter-badge { position: static; }
.wb-example .wb-codebar { border-inline: 0; border-block-end: 0; border-radius: 0; }
.wb-table-wrap { max-inline-size: 100%; overflow-x: auto; border: 1px solid var(--color-border-hairline); border-radius: var(--radius-surface); background: var(--color-bg-raised); }
.wb-table { inline-size: 100%; min-inline-size: 40rem; border-collapse: collapse; font: var(--text-control); }
.wb-table th, .wb-table td { padding: var(--space-inset-sm); border-block-end: 1px solid var(--color-border-hairline); text-align: start; vertical-align: top; }
.wb-table tr:last-child td { border-block-end: 0; }
.wb-table th { color: var(--color-text-secondary); font: var(--text-caption); white-space: nowrap; }
.wb-table td { color: var(--color-text-primary); overflow-wrap: anywhere; }
.wb-list { margin: 0; padding-inline-start: var(--space-inset-md); color: var(--color-text-secondary); }
.wb-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-inline-sm); color: var(--color-text-secondary); font: var(--text-caption); }
.wb-governance { border: 1px solid var(--color-border-hairline); border-radius: var(--radius-surface); background: var(--color-bg-raised); }
.wb-governance > summary { padding: var(--space-inset-md); cursor: pointer; color: var(--color-text-secondary); font: var(--text-control); user-select: none; }
.wb-governance > summary:hover { color: var(--color-text-primary); }
.wb-governance__body { display: flex; flex-direction: column; gap: var(--space-stack-md); padding: 0 var(--space-inset-md) var(--space-inset-md); }
.wb-badge { display: inline-flex; align-items: center; padding-inline: var(--space-inset-xs); border-radius: var(--radius-pill); font: var(--text-caption); white-space: nowrap; }
.wb-badge--supported { background: var(--color-success-bg-soft); color: var(--color-success-text); }
.wb-badge--planned { background: var(--color-warning-bg-soft); color: var(--color-warning-text); }
.wb-badge--unsupported { background: var(--color-bg-sunken); color: var(--color-text-secondary); }
.wb-missing { padding: var(--space-inset-sm); border: 1px dashed var(--color-border-danger); border-radius: var(--radius-control); color: var(--color-danger-text); }
@media (max-width: 860px) {
  .wb-main { padding: 16px 16px 48px; }
  .wb-cards { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); }
}
`;

function jsLiteral(value) {
  return JSON.stringify(value);
}

function formatValue(value, indent = 2) {
  const raw = JSON.stringify(value);
  if (raw === undefined) return 'undefined';
  if (raw.length <= 64) return raw;
  return JSON.stringify(value, null, 2).replace(/\n/g, `\n${' '.repeat(indent)}`);
}

function exampleCode(manifest, preview, apiName) {
  const props = { ...(preview.props || {}) };
  if (preview.id === 'base') {
    if (manifest.props?.variant) props.variant = manifest.props.variant.default ?? manifest.variants?.[0] ?? 'solid';
    if (manifest.props?.tone) props.tone = manifest.props.tone.default ?? 'brand';
    if (manifest.props?.size) props.size = manifest.props.size.default ?? 'md';
  }
  const orderedKeys = Object.keys(manifest.props || {}).filter((k) => k in props);
  const lines = orderedKeys.map((k) => {
    const key = /^[A-Za-z_$][\\w$]*$/.test(k) ? k : jsLiteral(k);
    return `  ${key}: ${formatValue(props[k], 2)},`;
  });
  const body = lines.length ? `{\n${lines.join('\n')}\n}` : '{}';
  const content = preview.content === null || preview.content === undefined ? '' : `, ${jsLiteral(preview.content)}`;
  return `${apiName}(${body}${content})`;
}

function renderPreview(manifest, preview, entry, api) {
  const Comp = api[manifest.component];
  if (!Comp) return `<div class="wb-missing">组件 ${esc(manifest.component)} 尚未在 A01 注册声明式 API</div>`;
  try {
    const props = preview.props || {};
    const content = preview.content === null ? undefined : preview.content;
    return renderVNodeToStringRef(Comp(props, content));
  } catch (err) {
    return `<div class="wb-missing">预览渲染失败（${esc(preview.id)}）：${esc(err.message)}</div>`;
  }
}

let renderVNodeToStringRef = () => '';
function bindRenderer(fn) { renderVNodeToStringRef = fn; }

/* 示例标题：把机器能力键翻成开发者/设计者看得懂的中文场景名，不把 capability 键直接当标题 */
const CAP_LABEL = {
  base: '基础用法', variant: '样式变体', tone: '语义色调', size: '尺寸', state: '交互状态',
  data: '数据模式', column: '列管理', sort: '排序', filter: '筛选', pagination: '分页',
  selection: '行选择', layout: '布局', slots: '图标与插槽', icon: '图标', a11y: '无障碍',
  keyboard: '键盘操作', placement: '弹出位置', overflow: '数量上限', empty: '空状态',
};
const VALUE_LABEL = {
  solid: '实底', plain: '描边/浅底', text: '文字', brand: '品牌', danger: '危险', success: '成功',
  warning: '警告', info: '信息', action: '操作', default: '默认', sm: '小号', md: '中号', lg: '大号',
  disabled: '禁用', loading: '加载中', invalid: '校验失败', selected: '已选中', open: '展开', closed: '收起',
  top: '上方', right: '右侧', bottom: '下方', left: '左侧', cap: '封顶', hidden: '自动隐藏',
  bordered: '边框', striped: '斑马纹', compact: '紧凑', standard: '标准', comfortable: '宽松',
};

function humanCapability(manifest, preview) {
  const cap = preview.capability || '';
  if (!cap || cap === 'base') return { title: '基础用法', desc: preview.description || '' };
  const [prefix, ...rest] = cap.split('.');
  const label = CAP_LABEL[prefix] || '能力示例';
  const rawValue = rest.join('.');
  const value = VALUE_LABEL[rawValue] || VALUE_LABEL[rawValue.split('-')[0]] || rawValue;
  const title = rawValue && prefix !== 'state' ? `${label} · ${value}` : rawValue && prefix === 'state' ? `${label} · ${value}` : label;
  return { title, desc: preview.description || '' };
}

const STATE_AXIS_VALUES = new Set(['default', 'disabled', 'loading', 'invalid', 'readonly', 'open', 'closed', 'selected']);

export function stateToProps(component, state, baseProps = {}) {
  switch (state) {
    case 'disabled': return { disabled: true };
    case 'loading': return { loading: true };
    case 'invalid': return component === 'field' ? { error: '校验失败：请检查填写内容' } : { invalid: true };
    case 'readonly': return { readonly: true };
    case 'open': return { open: true };
    case 'closed': return { open: false };
    case 'selected':
      if (component === 'tag') return { selected: true };
      if (component === 'table') {
        const firstRow = (baseProps.rows || [])[0];
        const key = firstRow?.id ?? firstRow?.key ?? Object.values(firstRow || {})[0] ?? 'row-1';
        return { selectable: true, rowSelection: { mode: 'multiple', selectedKeys: [key] } };
      }
      return {};
    case 'default':
    default:
      return {};
  }
}

function pickAxisValues(manifest) {
  const axes = [];
  if (Array.isArray(manifest.variants) && manifest.variants.length) axes.push(['variant', manifest.variants]);
  if (Array.isArray(manifest.tones) && manifest.tones.length) axes.push(['tone', manifest.tones]);
  if (Array.isArray(manifest.sizes) && manifest.sizes.length) axes.push(['size', manifest.sizes]);
  if (Array.isArray(manifest.props?.density?.enum) && manifest.props.density.enum.length) axes.push(['density', manifest.props.density.enum]);
  if (Array.isArray(manifest.props?.placement?.enum) && manifest.props.placement.enum.length) axes.push(['placement', manifest.props.placement.enum]);
  const states = (manifest.states || []).filter((s) => STATE_AXIS_VALUES.has(s));
  if (states.length > 1) axes.push(['state', states]);
  return axes;
}

const AXIS_LABEL = { variant: '样式', tone: '色调', size: '尺寸', state: '状态', density: '密度', placement: '位置' };
const STATE_LABEL = {
  default: '默认', disabled: '禁用', loading: '加载中', invalid: '校验失败', readonly: '只读',
  open: '展开', closed: '收起', selected: '已选中',
};

function axisValueLabel(axis, value) {
  if (axis === 'state') return STATE_LABEL[value] || value;
  return VALUE_LABEL[value] || value;
}

const PLAYGROUND_SCRIPT = `<script>
(function () {
  var root = document.querySelector('[data-wb-playground]');
  if (root) {
    var codesEl = root.querySelector('[data-wb-codes]');
    var codes = {};
    try { codes = JSON.parse(codesEl ? codesEl.textContent : '{}'); } catch (e) {}
    var items = root.querySelectorAll('.wb-playground__item');
    var codeEl = root.querySelector('[data-wb-live-code]');
    function currentKey() {
      var parts = [];
      root.querySelectorAll('[data-wb-control]').forEach(function (el) {
        parts.push(el.getAttribute('data-wb-control') + '=' + el.value);
      });
      return parts.join('&');
    }
    function sync() {
      var key = currentKey();
      items.forEach(function (el) {
        if (el.getAttribute('data-combo') === key) el.removeAttribute('hidden');
        else el.setAttribute('hidden', '');
      });
      if (codeEl && codes[key] != null) codeEl.textContent = codes[key];
    }
    root.querySelectorAll('[data-wb-control]').forEach(function (el) { el.addEventListener('change', sync); });
    sync();
  }
  document.querySelectorAll('[data-wb-copy]').forEach(function (btn) {
    if (btn.__wbCopy) return;
    btn.__wbCopy = true;
    btn.addEventListener('click', function () {
      var bar = btn.closest ? btn.closest('.wb-codebar') : null;
      var codeEl = bar ? bar.querySelector('.wb-code') : null;
      var text = codeEl ? codeEl.textContent : '';
      function done() {
        var old = btn.textContent;
        btn.textContent = '已复制';
        setTimeout(function () { btn.textContent = old; }, 1400);
      }
      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        ta.remove();
        done();
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
      else fallback();
    });
  });
})();
</script>`;

function codeBar(code, attrs = '') {
  return `<div class="wb-codebar">
  <div class="wb-codebar__bar"><button type="button" class="wb-copy" data-wb-copy>复制代码</button></div>
  <pre class="wb-code"${attrs}>${esc(code)}</pre>
</div>`;
}

function renderPlayground(manifest, entry, api) {
  const apiName = componentApiName(manifest.component);
  const basePreview = (manifest.previews || []).find((p) => p.id === 'base') || (manifest.previews || [])[0] || { props: {}, content: null };
  const baseContent = basePreview.content === null ? undefined : basePreview.content;
  const axes = pickAxisValues(manifest);
  const controls = [];
  const combos = [{ props: { ...structuredClone(basePreview.props || {}) }, data: {} }];
  for (const [axis, values] of axes) {
    controls.push([axis, values]);
    const next = [];
    for (const combo of combos) {
      for (const value of values) {
        const props = { ...combo.props };
        if (axis === 'state') Object.assign(props, stateToProps(manifest.component, value, combo.props));
        else props[axis] = value;
        next.push({ props, data: { ...combo.data, [axis]: value } });
      }
    }
    combos.splice(0, combos.length, ...next);
  }
  const limited = combos.length > 180 ? combos.slice(0, 180) : combos;
  if (axes.length) {
    // 防止极端组合爆炸：超出上限时给出提示，但所有控件仍真实联动
    if (combos.length > 180) controls.push(['_note', ['组合过多，已限制舞台预渲染数量']]);
  }
  const codes = {};
  const items = limited.map((combo, i) => {
    // 组合键需与 currentKey() 一致；仅包含真实存在的控件轴
    const key = controls.filter(([a]) => a !== '_note').map(([a]) => `${a}=${combo.data[a]}`).join('&');
    const html = renderPreview(manifest, { id: `pw-${i}`, props: combo.props, content: baseContent }, entry, api);
    const attrs = key ? ` data-combo="${esc(key)}"` : '';
    const codeProps = { props: combo.props, content: basePreview.content };
    codes[key] = exampleCode(manifest, { ...codeProps, id: `pw-${i}` }, apiName);
    return `<div class="wb-playground__item"${attrs}${i === 0 ? '' : ' hidden'}>${html}</div>`;
  });
  const controlsHtml = controls
    .filter(([axis]) => axis !== '_note')
    .map(([axis, values]) => {
      const opts = values.map((v) => `<option value="${esc(v)}">${esc(axisValueLabel(axis, v))}</option>`).join('');
      return `<label class="wb-control">${esc(AXIS_LABEL[axis] || axis)}<select data-wb-control="${esc(axis)}">${opts}</select></label>`;
    })
    .join('');
  const firstKey = limited.length ? controls.filter(([a]) => a !== '_note').map(([a]) => `${a}=${limited[0].data[a]}`).join('&') : '';
  const firstCode = codes[firstKey] ?? exampleCode(manifest, basePreview, apiName);
  return `<div class="wb-playground" data-wb-playground>
  <div class="wb-playground__bar">
    ${controlsHtml ? `<div class="wb-controls">${controlsHtml}</div>` : ''}
    <span class="wb-playground__hint">直接点击/悬停/聚焦舞台体验真实交互；状态变化会同步生成调用代码。</span>
  </div>
  <div class="wb-playground__stage">${items.join('')}</div>
  ${codeBar(firstCode, ' data-wb-live-code')}
  <script type="application/json" data-wb-codes>${scriptSafeJson(codes)}</script>
</div>`;
}

function componentApiName(component) {
  return String(component).split(/[-_]/).filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
}

function tocHtml(items) {
  return `<nav class="wb-toc" aria-label="本页目录">${items.map(([id, label]) => `<button type="button" data-wb-toc="${esc(id)}">${esc(label)}</button>`).join('')}</nav>`;
}

function capabilityGroup(cap) {
  if (!cap) return 'other';
  if (cap === 'base') return 'base';
  for (const prefix of ['variant', 'tone', 'size', 'state', 'data', 'column', 'sort', 'filter', 'pagination', 'selection', 'layout', 'slots', 'placement']) {
    if (cap.startsWith(prefix + '.')) return prefix;
  }
  if (cap.startsWith('icon')) return 'icon';
  if (cap.startsWith('a11y') || cap.startsWith('keyboard')) return 'a11y';
  if (cap.startsWith('overflow')) return 'overflow';
  if (cap.startsWith('empty')) return 'empty';
  return 'other';
}

function pickExamplePreviews(manifest) {
  const previews = manifest.previews || [];
  if (!previews.length) return [];
  const byId = new Map(previews.map((p) => [p.id, p]));
  if (manifest.component === 'table') {
    const ids = ['base', 'variant-bordered', 'density-compact', 'sort-multi', 'filter-column', 'pagination-client', 'selection-multiple', 'state-empty'];
    const picked = ids.map((id) => byId.get(id)).filter(Boolean);
    for (const p of previews) {
      if (picked.length >= 8) break;
      if (!picked.includes(p)) picked.push(p);
    }
    return picked.slice(0, 8);
  }
  const base = byId.get('base') || previews[0];
  const picked = [base];
  const seenGroups = new Set(['base']);
  const skippedDefaults = new Set(['variant.solid', 'tone.brand', 'size.md', 'state.default', 'state.hover', 'state.active', 'state.focus-visible']);
  const skip = (p) => skippedDefaults.has(p.capability) || /^state\\.(hover|active|focus-visible)$/.test(p.capability || '');
  for (const p of previews) {
    if (picked.length >= 6) break;
    if (skip(p) || picked.includes(p)) continue;
    const group = capabilityGroup(p.capability);
    if (!seenGroups.has(group)) { picked.push(p); seenGroups.add(group); }
  }
  for (const p of previews) {
    if (picked.length >= 6) break;
    if (!skip(p) && !picked.includes(p)) picked.push(p);
  }
  return picked;
}

function renderExampleCard(manifest, preview, entry, api, apiName) {
  const html = renderPreview(manifest, preview, entry, api);
  const { title, desc } = humanCapability(manifest, preview);
  const code = exampleCode(manifest, preview, apiName);
  return `<article class="wb-example" data-example-id="${esc(preview.id)}">
  <header class="wb-example__head"><h3>${esc(title)}</h3><span class="wb-example__desc">${esc(desc)}</span></header>
  <div class="wb-example__stage">${html}</div>
  ${codeBar(code)}
</article>`;
}

function renderComponentBody(entry, { api }) {
  const m = entry.manifest;
  const apiName = componentApiName(m.component);
  const needsContent = Boolean((m.previews || []).some((p) => p.content !== null && p.content !== undefined) || ['field', 'tabs', 'dialog', 'toast', 'tag'].includes(m.component));
  const examples = pickExamplePreviews(m).map((p) => renderExampleCard(m, p, entry, api, apiName)).join('\n');
  const propRows = Object.entries(m.props || {})
    .map(([name, spec]) => {
      const def = spec.default === undefined ? '—' : Array.isArray(spec.default) || typeof spec.default === 'object' ? JSON.stringify(spec.default) : String(spec.default);
      const en = Array.isArray(spec.enum) ? spec.enum.join(' / ') : '—';
      return `<tr><td><code>${esc(name)}</code></td><td>${esc(spec.type)}</td><td>${esc(def)}</td><td>${spec.required ? '是' : '否'}</td><td>${esc(en)}</td><td>${esc(spec.description)}</td></tr>`;
    })
    .join('\n');
  const propTable = propRows
    ? `<div class="wb-table-wrap"><table class="wb-table"><thead><tr><th>属性</th><th>类型</th><th>默认值</th><th>必填</th><th>可选值</th><th>说明</th></tr></thead><tbody>${propRows}</tbody></table></div>`
    : `<div class="wb-note">该组件没有外部属性，直接通过内容或插槽使用。</div>`;
  const capRows = Object.entries(m.capabilityMatrix || {})
    .map(([key, status]) => `<tr><td><code>${esc(key)}</code></td><td><span class="wb-badge wb-badge--${esc(status)}">${esc(status)}</span></td></tr>`)
    .join('\n');
  const a11y = m.a11y || {};
  const provenance = m.provenance || {};
  const toc = [
    ['sec-demo', '交互体验'],
    ['sec-examples', '场景示例'],
    ['sec-api', 'API'],
    ['sec-guide', '使用与无障碍'],
    ['sec-governance', '质量与来源'],
  ];
  return `<article class="wb" data-workbench-component="${esc(m.component)}" data-workbench-recipe="${esc(m.recipe)}">
  <header class="wb-hero">
    <div class="wb-hero__crumb"><a href="#catalog" data-wb-back>组件画廊</a><span>/</span><span>${esc(entry.categoryTitle || entry.category)}</span><span>/</span><span>${esc(entry.cn)}</span></div>
    <h1>${esc(entry.en)} ${esc(entry.cn)}</h1>
    <p class="wb-hero__desc">${esc(m.description)}</p>
  </header>
${tocHtml(toc)}

  <section class="wb-section" id="sec-demo">
    <h2>交互体验</h2>
    ${renderPlayground(m, entry, api)}
  </section>

  <section class="wb-section" id="sec-examples">
    <h2>场景示例</h2>
    <p class="wb-section__lead">精选常用场景，每例都由 A01 的 <code>${esc(apiName)}</code> 声明式入口实时渲染，可直接复制调用代码。</p>
    <div class="wb-examples">${examples}</div>
  </section>

  <section class="wb-section" id="sec-api">
    <h2>API · 属性</h2>
    ${propTable}
  </section>

  <section class="wb-section" id="sec-guide">
    <h2>使用与无障碍</h2>
    <div class="wb-meta"><span class="wb-tag">APG：${esc(a11y.apg || '—')}</span><span class="wb-tag">可读名称：${esc((a11y.nameFrom || []).join(' / ') || '—')}</span><span class="wb-tag">入口：${esc(apiName)}(props${needsContent ? ', content' : ''})</span></div>
    ${a11y.contrast ? `<p>${esc(a11y.contrast)}</p>` : ''}
    ${(a11y.keyboard || []).length ? `<ul class="wb-list">${a11y.keyboard.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}
    ${a11y.notes ? `<p>${esc(a11y.notes)}</p>` : ''}
  </section>

  <details class="wb-governance" id="sec-governance">
    <summary>质量与来源（能力矩阵、设计令牌、版本与测试）</summary>
    <div class="wb-governance__body">
      <div class="wb-meta"><span class="wb-tag">${esc(entry.key)}</span><span class="wb-tag">v${esc(m.version)}</span><span class="wb-tag">${esc(m.status)}</span><span>来源：${esc(provenance.origin || '—')}</span><span>许可：${esc(provenance.license || '—')}</span></div>
      <p>${esc(provenance.source || '')}</p>
      <p>${esc(provenance.notes || '')}</p>
      <div class="wb-meta"><span>anatomy：${esc((m.anatomy || []).join(' / '))}</span><span>slots：${esc((m.slots || []).join(' / '))}</span></div>
      <div class="wb-meta"><span>令牌：${(m.tokens || []).map((t) => `<code>${esc(t)}</code>`).join('、')}</span></div>
      <div class="wb-table-wrap"><table class="wb-table"><thead><tr><th>能力键</th><th>状态</th></tr></thead><tbody>${capRows}</tbody></table></div>
      <div class="wb-meta"><span>清单：<code>${esc(entry.manifestPath)}</code></span><span>一致性测试：<code>quality/I03_test/tests/components/${esc(m.component)}.conformance.test.mjs</code></span><span>视觉基线：<code>quality/I03_test/tests/${esc(m.component)}.visual.baseline.json</code></span></div>
    </div>
  </details>
  ${PLAYGROUND_SCRIPT}
</article>`;
}

/* 总览页（组件画廊）：视觉优先、可搜索；不带第二套侧栏/导航，只做分类卡片与真实组件小样 */
function renderCatalogBody(documented, pending, categories, { api }) {
  const groups = groupByCategory(documented, categories);
  const sections = groups
    .map((cat) => {
      const cards = cat.entries
        .map((e) => {
          const m = e.manifest;
          const base = (m.previews || []).find((p) => p.id === 'base') || (m.previews || [])[0] || { props: {}, content: null };
          const previewHtml = renderPreview(m, base, e, api);
          const search = [e.cn, e.en, e.component, cat.title, m.description].join(' ').toLowerCase();
          return `<a class="wb-card" href="#component=${encodeURIComponent(e.key)}" data-wb-key="${esc(e.key)}" data-search="${esc(search)}" aria-label="查看 ${esc(e.cn)} ${esc(e.en)}">
  <div class="wb-card__preview" aria-hidden="true">${previewHtml}</div>
  <div class="wb-card__body">
    <div class="wb-card__top"><span class="wb-card__name">${esc(e.cn)}</span><span class="wb-card__en">${esc(e.en)}</span></div>
    <p class="wb-card__desc">${esc(m.description)}</p>
    <span class="wb-card__more">查看用法与代码 →</span>
  </div>
</a>`;
        })
        .join('\n');
      return `<section class="wb-section" id="cat-${esc(cat.id)}" data-wb-category>
    <h2>${esc(cat.title)} <span class="wb-tag">${cat.entries.length}</span></h2>
    <div class="wb-cards">${cards}</div>
  </section>`;
    })
    .join('\n');
  const pendingHtml = pending.length
    ? `<div class="wb-note"><span>筹备中（已登记外观与护照，交互清单待补）：${esc(pending.map((p) => `${p.cn} ${p.en}`).join('、'))}</span></div>`
    : '';
  return `<article class="wb" data-workbench-catalog>
  <header class="wb-hero">
    <h1>组件画廊</h1>
    <p class="wb-hero__desc">先看真实长什么样，再点开体验交互、查 API、复制调用代码。共 ${documented.length} 个标准组件。</p>
    <div class="wb-gallery-head">
      <label class="wb-search"><input type="search" placeholder="搜索组件：按钮 / Button / 表格 / 弹窗…" aria-label="搜索组件" data-wb-search autocomplete="off"><span class="wb-search__count" data-wb-search-count>${documented.length} 个组件</span></label>
    </div>
  </header>
  <div class="wb-note" data-wb-search-empty hidden>没有匹配的组件，换个关键词试试（例如“按钮”“表格”“弹窗”）。</div>
  <div data-wb-gallery>${sections}</div>
  ${pendingHtml}
</article>`;
}

async function loadProductionApi(skeleton) {
  const a01 = await import(pathToFileURL(path.join(skeleton, 'app-shell/A01_view/src/index.mjs')).href);
  const a08 = await import(pathToFileURL(path.join(skeleton, 'design-system/A08_rendering/src/string.mjs')).href);
  bindRenderer(a08.renderVNodeToString);
  return { api: a01.STANDARD_COMPONENTS || {}, renderVNodeToString: a08.renderVNodeToString };
}

function collectIcons(entries) {
  const names = new Set();
  for (const entry of entries) {
    for (const p of entry.manifest?.previews || []) {
      if (p.props && typeof p.props.icon === 'string') names.add(p.props.icon);
    }
  }
  return [...names];
}

/** 解析 A10 组件目录并生成单壳组件展台投影（不写盘；验收台与独立导出共用，纯函数可复现） */
export async function renderWorkbenchProjection({ skeleton }) {
  const { documented, pending, categories } = discoverComponents(skeleton);
  const { api } = await loadProductionApi(skeleton);
  const icons = collectIcons(documented);
  const catalogHtml = renderCatalogBody(documented, pending, categories, { api });
  const components = documented.map((entry) => ({
    key: entry.key,
    component: entry.component,
    recipe: entry.recipe,
    title: `${entry.en} ${entry.cn} · 组件展台`,
    route: `~组件展台#component=${entry.key}`,
    html: renderComponentBody(entry, { api }),
  }));
  /* 组件树供宿主壳（验收台侧栏）渲染：分类 → 组件；不在文档主区内再放一套导航 */
  const tree = groupByCategory(documented, categories).map((cat) => ({
    id: cat.id,
    title: cat.title,
    components: cat.entries.map((e) => ({ key: e.key, component: e.component, recipe: e.recipe, cn: e.cn, en: e.en })),
  }));
  return {
    schema: 'a10/workbench-projection/5',
    path: WORKBENCH_CATALOG_PATH,
    title: '组件展台',
    quickLabel: WORKBENCH_QUICK_LABEL,
    layer: 'A10',
    css: WORKBENCH_CSS,
    iconSprite: iconSprite(skeleton, icons),
    catalogHtml,
    tree,
    pending: pending.map((p) => ({ key: p.key, cn: p.cn, en: p.en })),
    runtime: WORKBENCH_RUNTIME,
    components,
  };
}

/* 路由表只记录 key → 分片 id/title；详情正文在分片里按需加载 */
export function buildWorkbenchRoutes(components, chunks) {
  const routes = {};
  for (const c of components) routes[c.key] = { chunk: chunks.get(c.key), title: c.title };
  return routes;
}

function scriptSafeJson(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

/** 验收台片段：样式只注入一次，组件详情由分片懒加载；文档主区不自带导航 */
export function composeWorkbenchViewFragment(projection, { routes, base = 'chunks/' }) {
  const routesJson = scriptSafeJson(routes);
  return `<style>${projection.css}</style>
${projection.iconSprite}
<div id="wb-app" class="wb-app" data-wb-base="${esc(base)}">
  <main class="wb-main">
    <div data-workbench-catalog>${projection.catalogHtml}</div>
    <div id="wb-detail" data-workbench-detail hidden></div>
  </main>
</div>
<script>window.__WB_ROUTES__=${routesJson};</script>
<script>${projection.runtime}</script>`;
}

/** 独立导出用的完整 CSS：令牌/主题/全部组件外观 + 展台壳样式（全展台共享一份） */
export function collectWorkbenchStandaloneCss(skeleton, projection) {
  const tokensCss = read(path.join(skeleton, 'design-system/A10_design_system/tokens/generated/tokens.css'));
  const themesCss = read(path.join(skeleton, 'design-system/A10_design_system/tokens/generated/themes.css'));
  const a10 = path.join(skeleton, 'design-system/A10_design_system');
  const lookCss = fs
    .readdirSync(path.join(a10, 'components'))
    .sort()
    .flatMap((comp) => {
      const compDir = path.join(a10, 'components', comp);
      if (!fs.statSync(compDir).isDirectory()) return [];
      return fs
        .readdirSync(compDir)
        .sort()
        .map((recipe) => path.join(compDir, recipe, 'look.css'))
        .filter((f) => fs.existsSync(f))
        .map((f) => `/* ${path.relative(skeleton, f).replaceAll(path.sep, '/')} */\\n${read(f)}`);
    })
    .join('\n');
  return `${tokensCss}\\n${themesCss}\\n${lookCss}\\n${projection.css}`;
}

/** 独立导出的单壳入口：共享 CSS/JS + 按组件详情分片，不再生成每组件 HTML */
export function composeWorkbenchStandalonePage(projection, { routes, theme }) {
  const routesJson = scriptSafeJson(routes);
  const brand = theme || 'standard';
  return `<!doctype html>
<html lang="zh-CN" data-brand="${esc(brand)}" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(projection.title)} · 组件画廊</title>
<link rel="stylesheet" href="./assets/workbench.css">
</head>
<body class="wb-body">
${projection.iconSprite}
<div id="wb-app" class="wb-app" data-wb-base="./data/chunks/">
  <main class="wb-main">
    <div data-workbench-catalog>${projection.catalogHtml}</div>
    <div id="wb-detail" data-workbench-detail hidden></div>
  </main>
</div>
<script>window.__WB_ROUTES__=${routesJson};</script>
<script src="./assets/workbench.js"></script>
</body>
</html>
`;
}
