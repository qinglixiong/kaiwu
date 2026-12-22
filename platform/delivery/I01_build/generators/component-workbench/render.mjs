// I01 组件展台生成器 · 纯渲染内核（被 build.mjs 与验收台共用，读源码不读 dist）
// 唯一数据源：A10 组件清单（components/<component>/<recipe>/manifest.json；分类与中文名读同目录 passport.json）
// 形态对齐成熟 UI 组件库官方文档站：组件树归宿主壳（验收台统一侧栏）或总览页，文档主区不放自带导航；
// 组件文档页 = 标题/描述 + 页内目录 + 交互预览 + 分组示例 + API 属性表 + 能力矩阵 + 无障碍 + 设计规范 + 版本来源。
// 真实预览路径：A01 声明式 API → A08 VNode 字符串渲染器（与生产同源）。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { WORKBENCH_RUNTIME } from './runtime.mjs';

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
/* 文档主区：不自带导航（组件树归验收台侧栏或总览页），只做单栏文档排版 */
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
.wb a:hover { text-decoration: underline; }
.wb code { font: var(--text-code); }
.wb-hero { display: flex; flex-direction: column; gap: 8px; min-inline-size: 0; }
.wb-hero__crumb { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--color-text-tertiary); font: var(--text-caption); }
.wb-hero__crumb a { color: var(--color-text-secondary); }
.wb-hero__desc { color: var(--color-text-secondary); font: var(--text-body); max-inline-size: 72ch; }
.wb-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-inline-sm); color: var(--color-text-secondary); font: var(--text-caption); }
.wb-tag { display: inline-flex; align-items: center; padding-inline: var(--space-inset-xs); border: 1px solid var(--color-border-hairline); border-radius: var(--radius-pill); background: var(--color-bg-sunken); color: var(--color-text-secondary); font: var(--text-caption); white-space: nowrap; }
.wb-tag--ok { background: var(--color-success-bg-soft); color: var(--color-success-text); border-color: transparent; }
.wb-tag--warn { background: var(--color-warning-bg-soft); color: var(--color-warning-text); border-color: transparent; }
.wb-note { display: flex; flex-direction: column; gap: 6px; padding: var(--space-inset-md); border: 1px solid var(--color-border-hairline); border-radius: var(--radius-surface); background: var(--color-bg-raised); color: var(--color-text-secondary); font: var(--text-control); }
.wb-note--danger { border-color: var(--color-border-danger); color: var(--color-danger-text); }
.wb-toc { position: sticky; top: 0; z-index: 2; display: flex; gap: 4px; overflow-x: auto; padding: 8px 0; background: var(--color-bg-canvas); border-block-end: 1px solid var(--color-border-hairline); }
.wb-toc button { flex: none; padding: 4px 10px; border: 0; border-radius: var(--radius-pill); background: transparent; color: var(--color-text-secondary); font: var(--text-caption); font-family: inherit; cursor: pointer; white-space: nowrap; }
.wb-toc button:hover { background: var(--color-bg-hover); color: var(--color-text-primary); }
.wb-toc button.is-active { background: var(--color-bg-selected, var(--color-bg-sunken)); color: var(--color-brand-text, var(--color-text-primary)); font-weight: 600; }
.wb-section { display: flex; flex-direction: column; gap: var(--space-stack-md); min-inline-size: 0; scroll-margin-block-start: 56px; }
.wb-section > h2 { padding-block-end: 6px; border-block-end: 1px solid var(--color-border-hairline); }
.wb-sub { display: flex; flex-direction: column; gap: var(--space-stack-sm); min-inline-size: 0; }
.wb-sub > h3 { color: var(--color-text-secondary); }
/* 示例框：每格一张独立文档卡，内容自适应换行；宽内容（表格等）在舞台内横向滚动，绝不溢出/遮挡邻格 */
.wb-demos { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: var(--space-stack-md); align-items: start; }
.wb-demo { display: flex; flex-direction: column; gap: 8px; min-inline-size: 0; padding: var(--space-inset-md); border: 1px solid var(--color-border-hairline); border-radius: var(--radius-surface); background: var(--color-bg-raised); overflow: hidden; }
.wb-demo[data-wide] { grid-column: 1 / -1; }
.wb-demo__cap { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0; color: var(--color-text-secondary); font: var(--text-caption); }
.wb-demo__stage { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-inline-md); min-block-size: var(--size-control-lg, 48px); max-inline-size: 100%; padding: var(--space-inset-md); overflow-x: auto; border-radius: var(--radius-control); background: var(--color-bg-canvas); }
.wb-demo__stage > * { flex: none; max-inline-size: 100%; }
.wb-demo__stage > table, .wb-demo__stage > [role="table"] { flex: 1 1 100%; }
/* 预览舞台隔离：绝对定位型组件（计数角标）在文档卡里按常规位置展示，不逃逸到卡片外 */
.wb-demo__stage > .counter-badge, .wb-playground__stage > .counter-badge, .wb-playground__item > .counter-badge { position: static; flex: none; }
.wb-demo__desc { color: var(--color-text-secondary); font: var(--text-caption); }
.wb-playground { display: flex; flex-direction: column; gap: var(--space-stack-sm); min-inline-size: 0; }
.wb-controls { display: flex; flex-wrap: wrap; gap: var(--space-inline-md); }
.wb-control { display: flex; flex-direction: column; gap: var(--space-stack-xs); color: var(--color-text-secondary); font: var(--text-caption); }
.wb-control select { min-block-size: var(--size-control-md); padding-inline: var(--space-inset-sm); border: 1px solid var(--color-border-hairline); border-radius: var(--radius-control); background: var(--color-bg-surface); color: var(--color-text-primary); font: var(--text-control); }
.wb-playground__stage { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-inline-md); min-block-size: var(--size-control-lg, 48px); padding: var(--space-inset-md); overflow-x: auto; border: 1px solid var(--color-border-hairline); border-radius: var(--radius-surface); background: var(--color-bg-raised); }
.wb-playground__stage > * { flex: none; max-inline-size: 100%; }
.wb-code { margin: 0; max-inline-size: 100%; padding: var(--space-inset-sm); overflow: auto; border-radius: var(--radius-control); background: var(--color-bg-sunken); color: var(--color-text-primary); font: var(--text-code); white-space: pre; }
.wb-table-wrap { max-inline-size: 100%; overflow-x: auto; border: 1px solid var(--color-border-hairline); border-radius: var(--radius-surface); background: var(--color-bg-raised); }
.wb-table { inline-size: 100%; min-inline-size: 40rem; border-collapse: collapse; font: var(--text-control); }
.wb-table th, .wb-table td { padding: var(--space-inset-sm); border-block-end: 1px solid var(--color-border-hairline); text-align: start; vertical-align: top; }
.wb-table tr:last-child td { border-block-end: 0; }
.wb-table th { color: var(--color-text-secondary); font: var(--text-caption); white-space: nowrap; }
.wb-table td { color: var(--color-text-primary); overflow-wrap: anywhere; }
.wb-list { margin: 0; padding-inline-start: var(--space-inset-md); color: var(--color-text-secondary); }
.wb-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: var(--space-stack-md); }
.wb-card { display: flex; flex-direction: column; gap: 8px; min-inline-size: 0; padding: var(--space-inset-md); border: 1px solid var(--color-border-hairline); border-radius: var(--radius-surface); background: var(--color-bg-raised); color: inherit; text-decoration: none; }
.wb-card:hover { border-color: var(--color-border-focus, var(--color-border-hairline)); text-decoration: none; }
.wb-card__top { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; }
.wb-card__name { color: var(--color-text-primary); font: var(--text-body-strong); }
.wb-card__en { color: var(--color-text-tertiary); font: var(--text-caption); }
.wb-card__desc { color: var(--color-text-secondary); font: var(--text-caption); }
.wb-card__more { margin-block-start: auto; color: var(--color-brand-text, var(--color-text-link)); font: var(--text-caption); }
.wb-badge { display: inline-flex; align-items: center; padding-inline: var(--space-inset-xs); border-radius: var(--radius-pill); font: var(--text-caption); white-space: nowrap; }
.wb-badge--supported { background: var(--color-success-bg-soft); color: var(--color-success-text); }
.wb-badge--planned { background: var(--color-warning-bg-soft); color: var(--color-warning-text); }
.wb-badge--unsupported { background: var(--color-bg-sunken); color: var(--color-text-secondary); }
.wb-missing { padding: var(--space-inset-sm); border: 1px dashed var(--color-border-danger); border-radius: var(--radius-control); color: var(--color-danger-text); }
@media (max-width: 860px) {
  .wb-main { padding: 16px 16px 48px; }
  .wb-demos { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
}
`;

function jsLiteral(value) {
  if (typeof value === 'string') return `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
  return JSON.stringify(value);
}

function exampleCode(manifest, preview, apiName) {
  const props = { ...(preview.props || {}) };
  if (preview.id === 'base') {
    if (manifest.props?.variant) props.variant = manifest.props.variant.default ?? manifest.variants?.[0] ?? 'solid';
    if (manifest.props?.tone) props.tone = manifest.props.tone.default ?? 'brand';
    if (manifest.props?.size) props.size = manifest.props.size.default ?? 'md';
  }
  const orderedKeys = Object.keys(manifest.props || {}).filter((k) => k in props);
  const body = orderedKeys
    .map((k) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : jsLiteral(k)}: ${jsLiteral(props[k])}`)
    .join(', ');
  const content = preview.content === null || preview.content === undefined ? '' : `, ${jsLiteral(preview.content)}`;
  return `${apiName}({ ${body} }${content})`;
}

function renderPreview(manifest, preview, entry, api, renderVNodeToString) {
  const Comp = api[manifest.component];
  if (!Comp) return `<div class="wb-missing">组件 ${esc(manifest.component)} 尚未在 A01 注册声明式 API</div>`;
  try {
    const props = preview.props || {};
    const content = preview.content === null ? undefined : preview.content;
    return renderVNodeToString(Comp(props, content));
  } catch (err) {
    return `<div class="wb-missing">预览渲染失败（${esc(preview.id)}）：${esc(err.message)}</div>`;
  }
}

const WIDE_CAPABILITY = /^(data|column|sort|filter|pagination|selection|layout)\./;

function previewCard(manifest, preview, entry, api, renderVNodeToString) {
  const html = renderPreview(manifest, preview, entry, api, renderVNodeToString);
  const wide = manifest.component === 'table' || WIDE_CAPABILITY.test(preview.capability || '');
  return `<figure class="wb-demo" data-preview-id="${esc(preview.id)}" data-capability="${esc(preview.capability || '')}"${wide ? ' data-wide' : ''}>
  <figcaption class="wb-demo__cap"><b>${esc(preview.id)}</b><span class="wb-tag">${esc(preview.capability || '—')}</span></figcaption>
  <div class="wb-demo__stage">${html}</div>
  <p class="wb-demo__desc">${esc(preview.description)}</p>
</figure>`;
}

function capabilityGroup(cap) {
  if (!cap) return 'other';
  if (cap === 'base') return 'base';
  for (const prefix of ['variant', 'tone', 'size', 'state', 'data', 'column', 'sort', 'filter', 'pagination', 'selection', 'layout', 'slots']) {
    if (cap.startsWith(prefix + '.')) return prefix;
  }
  if (cap.startsWith('icon')) return 'icon';
  if (cap.startsWith('a11y') || cap.startsWith('keyboard')) return 'a11y';
  return 'other';
}

const PLAYGROUND_SCRIPT = `<script>
(function () {
  var root = document.querySelector('[data-wb-playground]');
  if (!root) return;
  function sync() {
    var sel = {};
    root.querySelectorAll('[data-wb-control]').forEach(function (el) { sel[el.getAttribute('data-wb-control')] = el.value; });
    root.querySelectorAll('.wb-playground__item').forEach(function (el) {
      var show = true;
      for (var k in sel) if (el.getAttribute('data-' + k) !== sel[k]) show = false;
      if (show) el.removeAttribute('hidden'); else el.setAttribute('hidden', '');
    });
  }
  root.querySelectorAll('[data-wb-control]').forEach(function (el) { el.addEventListener('change', sync); });
  sync();
})();
</script>`;

function renderTablePlayground(manifest, entry, api, renderVNodeToString) {
  const baseProps = structuredClone((manifest.previews || [])[0]?.props || {});
  const variants = manifest.variants || ['default'];
  const densities = manifest.props?.density?.enum || ['compact', 'standard', 'comfortable'];
  const states = ['default', 'selected', 'loading'];
  const items = [];
  let first = true;
  for (const variant of variants) {
    for (const density of densities) {
      for (const state of states) {
        const props = { ...structuredClone(baseProps), variant, density };
        if (state === 'selected') {
          props.selectable = true;
          props.rowSelection = { mode: 'multiple', selectedKeys: ['ORD-001'] };
        }
        if (state === 'loading') props.loading = true;
        const html = renderPreview(manifest, { id: `pw-${variant}-${density}-${state}`, props }, entry, api, renderVNodeToString);
        const hidden = first ? '' : ' hidden';
        first = false;
        items.push(`<div class="wb-playground__item" data-variant="${esc(variant)}" data-density="${esc(density)}" data-state="${esc(state)}"${hidden}>${html}</div>`);
      }
    }
  }
  const opts = (value, label) => `<option value="${esc(value)}">${esc(label)}</option>`;
  const stateLabel = { default: '默认', selected: '已选中', loading: '加载中' };
  return `<div class="wb-playground" data-wb-playground>
  <div class="wb-controls">
    <label class="wb-control">变体<select data-wb-control="variant">${variants.map((v) => opts(v, v)).join('')}</select></label>
    <label class="wb-control">密度<select data-wb-control="density">${densities.map((v) => opts(v, v)).join('')}</select></label>
    <label class="wb-control">状态<select data-wb-control="state">${states.map((v) => opts(v, stateLabel[v])).join('')}</select></label>
  </div>
  <div class="wb-playground__stage">${items.join('')}</div>
  <p>以上组合均由 A01 声明的 Table 入口真实渲染（${variants.length * densities.length * states.length} 组）；排序、筛选、分页、列宽拖拽/键盘与行选择的状态预览见下方全量能力预览。</p>
</div>
${PLAYGROUND_SCRIPT}`;
}

/* 状态→属性映射：把清单 states 维度映射成可渲染的声明式属性；CSS 伪类态（hover/active/focus-visible）保持默认结构 */
export function stateToProps(component, state) {
  switch (state) {
    case 'disabled': return { disabled: true };
    case 'loading': return { loading: true };
    case 'invalid': return component === 'field' ? { error: '校验失败：请检查填写内容' } : { invalid: true };
    case 'readonly': return { readonly: true };
    case 'open': return { open: true };
    case 'closed': return { open: false };
    case 'selected': return component === 'tag' ? { selected: true } : {};
    case 'default':
    case 'hover':
    case 'active':
    case 'focus-visible':
    default: return {};
  }
}

/* 通用交互预览：清单驱动（变体 × 色调 × 尺寸 × 状态），无维度组件（Tooltip/CounterBadge）按清单预览切换 */
function renderPlayground(manifest, entry, api, renderVNodeToString) {
  if (manifest.component === 'table') return renderTablePlayground(manifest, entry, api, renderVNodeToString);
  const apiName = componentApiName(manifest.component);
  const basePreview = (manifest.previews || []).find((p) => p.id === 'base') || (manifest.previews || [])[0] || { props: {} };
  const baseContent = basePreview.content === null ? undefined : basePreview.content;
  const axes = [
    ['variant', manifest.variants || []],
    ['tone', manifest.tones || []],
    ['size', manifest.sizes || []],
    ['state', manifest.states || []],
  ].filter(([, values]) => values.length > 0);

  if (!axes.length) {
    const previews = manifest.previews || [];
    const items = previews.map((p, i) => {
      const html = renderPreview(manifest, p, entry, api, renderVNodeToString);
      return `<div class="wb-playground__item" data-preview="${esc(p.id)}"${i === 0 ? '' : ' hidden'}>${html}</div>`;
    });
    return `<div class="wb-playground" data-wb-playground>
  <div class="wb-controls">
    <label class="wb-control">预览<select data-wb-control="preview">${previews.map((p) => `<option value="${esc(p.id)}">${esc(p.id)}</option>`).join('')}</select></label>
  </div>
  <div class="wb-playground__stage">${items.join('')}</div>
  <p>以上预览均由 A01 声明的 ${esc(apiName)} 入口真实渲染；具体能力与状态见下方示例。</p>
</div>
${PLAYGROUND_SCRIPT}`;
  }

  const combos = [{ props: {}, data: {} }];
  for (const [axis, values] of axes) {
    const next = [];
    for (const combo of combos) {
      for (const value of values) {
        const props = { ...combo.props };
        const data = { ...combo.data, [axis]: value };
        if (axis === 'state') Object.assign(props, stateToProps(manifest.component, value));
        else props[axis] = value;
        next.push({ props, data });
      }
    }
    combos.splice(0, combos.length, ...next);
  }
  const items = combos.map((combo, i) => {
    const props = { ...structuredClone(basePreview.props || {}), ...combo.props };
    const html = renderPreview(manifest, { id: `pw-${i}`, props, content: baseContent }, entry, api, renderVNodeToString);
    const attrs = Object.entries(combo.data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
    return `<div class="wb-playground__item"${attrs}${i === 0 ? '' : ' hidden'}>${html}</div>`;
  });
  const axisLabel = { variant: '变体', tone: '色调', size: '尺寸', state: '状态' };
  const stateLabel = {
    default: '默认', disabled: '禁用', loading: '加载中', invalid: '校验失败', readonly: '只读',
    open: '展开', closed: '关闭', selected: '已选中', hover: '悬停（CSS）', active: '激活（CSS）', 'focus-visible': '焦点可见（CSS）',
  };
  const controls = axes
    .map(([axis, values]) => `<label class="wb-control">${esc(axisLabel[axis] || axis)}<select data-wb-control="${esc(axis)}">${values.map((v) => `<option value="${esc(v)}">${esc(axis === 'state' ? stateLabel[v] || v : v)}</option>`).join('')}</select></label>`)
    .join('');
  return `<div class="wb-playground" data-wb-playground>
  <div class="wb-controls">${controls}</div>
  <div class="wb-playground__stage">${items.join('')}</div>
  <p>以上 ${combos.length} 组组合均由 A01 声明的 ${esc(apiName)} 入口真实渲染；悬停、按下与键盘焦点等 CSS 伪类态请在预览上直接交互查看。</p>
</div>
${PLAYGROUND_SCRIPT}`;
}

function componentApiName(component) {
  return String(component).split(/[-_]/).filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
}

function tocHtml(items) {
  return `<nav class="wb-toc" aria-label="本页目录">${items.map(([id, label]) => `<button type="button" data-wb-toc="${esc(id)}">${esc(label)}</button>`).join('')}</nav>`;
}

function renderComponentBody(entry, { api, renderVNodeToString }) {
  const m = entry.manifest;
  const isTable = m.component === 'table';
  const apiName = componentApiName(m.component);
  const basePreview = (m.previews || [])[0];
  const needsContent = Boolean(basePreview && basePreview.content !== null && basePreview.content !== undefined) || ['field', 'tabs', 'dialog', 'toast', 'tag'].includes(m.component);
  const groupOrder = ['base', 'variant', 'tone', 'size', 'state', 'data', 'column', 'sort', 'filter', 'pagination', 'selection', 'layout', 'slots', 'a11y', 'icon', 'other'];
  const groupTitle = {
    base: '基础用法',
    variant: '变体（variants）',
    tone: '色调（tones）',
    size: '尺寸（sizes）',
    state: '状态（states）',
    data: '数据模式（dataMode）',
    column: '列模型与列状态',
    sort: '排序',
    filter: '筛选',
    pagination: '分页',
    selection: '行选择',
    layout: '布局与粘性表头',
    slots: '槽位与自定义单元格',
    a11y: '无障碍与键盘',
    icon: '图标与特殊形态',
    other: '能力与行为预览',
  };
  const grouped = new Map(groupOrder.map((g) => [g, []]));
  for (const p of m.previews || []) grouped.get(capabilityGroup(p.capability)).push(p);
  const previewSections = groupOrder
    .filter((g) => grouped.get(g).length)
    .map((g) => {
      const cards = grouped
        .get(g)
        .map((p) => previewCard(m, p, entry, api, renderVNodeToString))
        .join('\n');
      return `<div class="wb-sub"><h3>${esc(groupTitle[g])} <span class="wb-tag">${grouped.get(g).length}</span></h3><div class="wb-demos">${cards}</div></div>`;
    })
    .join('\n');

  const exampleIds = isTable
    ? ['base', 'variant-bordered', 'variant-striped', 'density-compact', 'sort-multi', 'filter-column', 'pagination-client', 'selection-multiple', 'state-empty']
    : (m.previews || []).slice(0, 9).map((p) => p.id);
  const examples = exampleIds
    .map((id) => (m.previews || []).find((p) => p.id === id))
    .filter(Boolean)
    .map((p) => exampleCode(m, p, apiName))
    .join('\n');
  const firstExample = (m.previews || [])[0];
  const canonical = firstExample ? exampleCode(m, firstExample, apiName) : `${apiName}({})`;

  const propRows = Object.entries(m.props || {})
    .map(([name, spec]) => {
      const def = spec.default === undefined ? '—' : Array.isArray(spec.default) || typeof spec.default === 'object' ? JSON.stringify(spec.default) : String(spec.default);
      const en = Array.isArray(spec.enum) ? spec.enum.join(' / ') : '—';
      return `<tr><td><code>${esc(name)}</code></td><td>${esc(spec.type)}</td><td>${esc(def)}</td><td>${spec.required ? '是' : '否'}</td><td>${esc(en)}</td><td>${esc(spec.description)}</td></tr>`;
    })
    .join('\n');

  const capRows = Object.entries(m.capabilityMatrix || {})
    .map(([key, status]) => `<tr><td><code>${esc(key)}</code></td><td><span class="wb-badge wb-badge--${esc(status)}">${esc(status)}</span></td></tr>`)
    .join('\n');
  const capCounts = Object.values(m.capabilityMatrix || {}).reduce(
    (acc, s) => ({ ...acc, [s]: (acc[s] || 0) + 1 }),
    { supported: 0, planned: 0, unsupported: 0 },
  );

  const a11y = m.a11y || {};
  const provenance = m.provenance || {};
  const toc = [
    ['sec-demo', '交互预览'],
    ['sec-examples', '示例'],
    ['sec-api', 'API'],
    ['sec-matrix', '能力矩阵'],
    ['sec-a11y', '无障碍'],
    ['sec-design', '设计规范'],
    ['sec-source', '版本与来源'],
  ];

  return `<article class="wb" data-workbench-component="${esc(m.component)}" data-workbench-recipe="${esc(m.recipe)}">
  <header class="wb-hero">
    <div class="wb-hero__crumb"><a href="#catalog" data-wb-back>组件展台</a><span>/</span><span>${esc(entry.categoryTitle || entry.category)}</span><span>/</span><span>${esc(entry.cn)}</span></div>
    <h1>${esc(entry.en)} ${esc(entry.cn)}</h1>
    <p class="wb-hero__desc">${esc(m.description)}</p>
    <div class="wb-meta"><span class="wb-tag">${esc(entry.key)}</span><span class="wb-tag">v${esc(m.version)}</span><span class="wb-tag">${esc(m.status)}</span></div>
  </header>
${tocHtml(toc)}

  <section class="wb-section" id="sec-demo">
    <h2>交互预览</h2>
    ${renderPlayground(m, entry, api, renderVNodeToString)}
  </section>

  <section class="wb-section" id="sec-examples">
    <h2>示例</h2>
    <p>清单列出的变体、状态、尺寸、色调与能力均有真实渲染预览；交互行为由 A02 控制器与 I03 一致性测试核查。</p>
    ${previewSections}
    <div class="wb-sub">
      <h3>声明式 API 示例</h3>
      <p>唯一入口：A01 <code>${apiName}(props${needsContent ? ', content' : ''})</code>；禁止页面直接书写组件内部类名或自建同类组件。</p>
      <pre class="wb-code">${esc(canonical)}</pre>
      <pre class="wb-code">${esc(examples)}</pre>
    </div>
  </section>

  <section class="wb-section" id="sec-api">
    <h2>API · 属性（props）</h2>
    <div class="wb-table-wrap"><table class="wb-table">
      <thead><tr><th>属性</th><th>类型</th><th>默认值</th><th>必填</th><th>可选值</th><th>说明</th></tr></thead>
      <tbody>${propRows}</tbody>
    </table></div>
  </section>

  <section class="wb-section" id="sec-matrix">
    <h2>能力矩阵</h2>
    <p>supported ${capCounts.supported} 项 · planned ${capCounts.planned} 项 · unsupported ${capCounts.unsupported} 项；supported 项必须同时有清单预览与 I03 一致性测试。</p>
    <div class="wb-table-wrap"><table class="wb-table">
      <thead><tr><th>能力键</th><th>状态</th></tr></thead>
      <tbody>${capRows}</tbody>
    </table></div>
  </section>

  <section class="wb-section" id="sec-a11y">
    <h2>无障碍（a11y）</h2>
    <div class="wb-meta"><span class="wb-tag">APG：${esc(a11y.apg || '—')}</span><span class="wb-tag">可读名称来源：${esc((a11y.nameFrom || []).join(' / '))}</span></div>
    <p>${esc(a11y.contrast || '')}</p>
    <ul class="wb-list">${(a11y.keyboard || []).map((k) => `<li>${esc(k)}</li>`).join('')}</ul>
    <p>${esc(a11y.notes || '')}</p>
  </section>

  <section class="wb-section" id="sec-design">
    <h2>设计规范 · 解剖、槽位与令牌</h2>
    <div class="wb-meta"><span>anatomy：${esc((m.anatomy || []).join(' / '))}</span><span>slots：${esc((m.slots || []).join(' / '))}</span></div>
    <div class="wb-meta"><span>令牌：${(m.tokens || []).map((t) => `<code>${esc(t)}</code>`).join('、')}</span></div>
  </section>

  <section class="wb-section" id="sec-source">
    <h2>版本与来源</h2>
    <div class="wb-meta"><span>version：${esc(m.version)}</span><span>origin：${esc(provenance.origin || '—')}</span><span>license：${esc(provenance.license || '—')}</span></div>
    <p>${esc(provenance.source || '')}</p>
    <p>${esc(provenance.notes || '')}</p>
    <div class="wb-meta"><span>数据源：<code>${esc(entry.manifestPath)}</code></span><span>一致性测试：<code>quality/I03_test/tests/components/${esc(m.component)}.conformance.test.mjs</code></span><span>视觉基线：<code>quality/I03_test/tests/${esc(m.component)}.visual.baseline.json</code></span></div>
  </section>
</article>`;
}

/* 总览页（组件展台入口）：对齐成熟组件库的「组件总览」页——按类别列出全部已文档化组件卡片，点击进组件文档 */
function renderCatalogBody(documented, pending, categories) {
  const groups = groupByCategory(documented, categories);
  const sections = groups
    .map((cat) => {
      const cards = cat.entries
        .map((e) => {
          const m = e.manifest;
          const meta = `变体 ${(m.variants || []).length} · 色调 ${(m.tones || []).length} · 尺寸 ${(m.sizes || []).length} · 状态 ${(m.states || []).length}`;
          return `<a class="wb-card" href="#component=${encodeURIComponent(e.key)}" data-wb-key="${esc(e.key)}">
  <div class="wb-card__top"><span class="wb-card__name">${esc(e.cn)}</span><span class="wb-card__en">${esc(e.en)}</span></div>
  <p class="wb-card__desc">${esc(m.description)}</p>
  <div class="wb-meta"><span>${esc(meta)}</span></div>
  <span class="wb-card__more">查看文档 →</span>
</a>`;
        })
        .join('\n');
      return `<section class="wb-section" id="cat-${esc(cat.id)}">
    <h2>${esc(cat.title)} <span class="wb-tag">${cat.entries.length}</span></h2>
    <div class="wb-cards">${cards}</div>
  </section>`;
    })
    .join('\n');
  const pendingHtml = pending.length
    ? `<div class="wb-note"><span>筹备中（已登记外观与护照、交互清单待补，补齐后自动进入左侧组件树）：${esc(pending.map((p) => `${p.cn} ${p.en}`).join('、'))}</span></div>`
    : '';
  return `<article class="wb" data-workbench-catalog>
  <header class="wb-hero">
    <h1>组件总览</h1>
    <p class="wb-hero__desc">从 A10 组件清单自动生成的组件文档。选择组件查看交互预览、示例、API 与无障碍规范；组件清单是唯一事实源，本页禁止手改。</p>
    <div class="wb-meta"><span class="wb-tag">已文档化组件 ${documented.length}</span>${pending.length ? `<span class="wb-tag wb-tag--warn">筹备中 ${pending.length}</span>` : ''}</div>
  </header>
  ${sections}
  ${pendingHtml}
</article>`;
}

async function loadProductionApi(skeleton) {
  const a01 = await import(pathToFileURL(path.join(skeleton, 'app-shell/A01_view/src/index.mjs')).href);
  const a08 = await import(pathToFileURL(path.join(skeleton, 'design-system/A08_rendering/src/string.mjs')).href);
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
  const { api, renderVNodeToString } = await loadProductionApi(skeleton);
  const icons = collectIcons(documented);
  const catalogHtml = renderCatalogBody(documented, pending, categories);
  const components = documented.map((entry) => ({
    key: entry.key,
    component: entry.component,
    recipe: entry.recipe,
    title: `${entry.en} ${entry.cn} · 组件展台`,
    route: `~组件展台#component=${entry.key}`,
    html: renderComponentBody(entry, { api, renderVNodeToString }),
  }));
  /* 组件树供宿主壳（验收台侧栏）渲染：分类 → 组件；不在文档主区内再放一套导航 */
  const tree = groupByCategory(documented, categories).map((cat) => ({
    id: cat.id,
    title: cat.title,
    components: cat.entries.map((e) => ({ key: e.key, component: e.component, recipe: e.recipe, cn: e.cn, en: e.en })),
  }));
  return {
    schema: 'a10/workbench-projection/4',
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
        .map((f) => `/* ${path.relative(skeleton, f).replaceAll(path.sep, '/')} */\n${read(f)}`);
    })
    .join('\n');
  return `${tokensCss}\n${themesCss}\n${lookCss}\n${projection.css}`;
}

/** 独立导出的单壳入口：共享 CSS/JS + 按组件详情分片，不再生成每组件 HTML */
export function composeWorkbenchStandalonePage(projection, { routes }) {
  const routesJson = scriptSafeJson(routes);
  return `<!doctype html>
<html lang="zh-CN" data-brand="cockpit" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(projection.title)} · 组件文档</title>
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