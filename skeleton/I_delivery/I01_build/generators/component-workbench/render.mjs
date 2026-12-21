// I01 组件展台生成器 · 纯渲染内核（被 build.mjs 与 J10 验收台共用，读源码不读 dist）
// 唯一数据源：A10 组件清单（components/<component>/<recipe>/manifest.json）
// 真实预览路径：A01 声明式 API → A08 VNode 字符串渲染器（与生产同源）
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

export const WORKBENCH_CATALOG_PATH = 'skeleton/A_client/A10_design_system/~组件展台';
export const WORKBENCH_QUICK_LABEL = '组件展台 · 清单/预览';

export function discoverManifestEntries(skeleton) {
  const a10 = path.join(skeleton, 'A_client/A10_design_system');
  const compRoot = path.join(a10, 'components');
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
        manifest: JSON.parse(read(file)),
      });
    }
  }
  return entries;
}

function iconSprite(skeleton, iconNames) {
  const iconDir = path.join(skeleton, 'A_client/A10_design_system/icons');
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
.wb { display: flex; flex-direction: column; gap: var(--space-stack-lg); color: var(--color-text-primary); font: var(--text-body); }
.wb * { box-sizing: border-box; }
.wb h1, .wb h2, .wb h3 { margin: 0; color: var(--color-text-primary); }
.wb h1 { font: var(--text-title); }
.wb h2 { font: var(--text-heading); }
.wb h3 { font: var(--text-body-strong); }
.wb p { margin: 0; color: var(--color-text-secondary); }
.wb a { color: var(--color-text-link, var(--color-brand-text)); text-decoration: none; }
.wb a:hover { text-decoration: underline; }
.wb-card { display: flex; flex-direction: column; gap: var(--space-stack-sm); padding: var(--space-inset-md); border: var(--border-hairline) solid var(--color-border-hairline); border-radius: var(--radius-surface); background: var(--color-bg-raised); }
.wb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); gap: var(--space-stack-md); }
.wb-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-inline-sm); }
.wb-meta { display: flex; flex-wrap: wrap; gap: var(--space-inline-sm); color: var(--color-text-secondary); font: var(--text-caption); }
.wb-tag { display: inline-flex; align-items: center; padding-inline: var(--space-inset-xs); border: var(--border-hairline) solid var(--color-border-hairline); border-radius: var(--radius-pill); background: var(--color-bg-sunken); color: var(--color-text-secondary); font: var(--text-caption); }
.wb-badge { display: inline-flex; align-items: center; padding-inline: var(--space-inset-xs); border-radius: var(--radius-pill); font: var(--text-caption); white-space: nowrap; }
.wb-badge--supported { background: var(--color-success-bg-soft); color: var(--color-success-text); }
.wb-badge--planned { background: var(--color-warning-bg-soft); color: var(--color-warning-text); }
.wb-badge--unsupported { background: var(--color-bg-sunken); color: var(--color-text-secondary); }
.wb-stage { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-inline-md); min-block-size: var(--size-control-lg); padding: var(--space-inset-md); border-radius: var(--radius-control); background: var(--color-bg-canvas); }
.wb-preview__label { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-inline-sm); font: var(--text-caption); color: var(--color-text-secondary); }
.wb-playground { display: flex; flex-direction: column; gap: var(--space-stack-sm); }
.wb-controls { display: flex; flex-wrap: wrap; gap: var(--space-inline-md); }
.wb-control { display: flex; flex-direction: column; gap: var(--space-stack-xs); font: var(--text-caption); color: var(--color-text-secondary); }
.wb-control select { min-block-size: var(--size-control-md); padding-inline: var(--space-inset-sm); border: var(--border-hairline) solid var(--color-border-hairline); border-radius: var(--radius-control); background: var(--color-bg-surface); color: var(--color-text-primary); font: var(--text-control); }
.wb-code { margin: 0; padding: var(--space-inset-sm); overflow: auto; border-radius: var(--radius-control); background: var(--color-bg-sunken); color: var(--color-text-primary); font: var(--text-code); white-space: pre; }
.wb-table-wrap { overflow: auto; }
.wb-table { inline-size: 100%; border-collapse: collapse; font: var(--text-control); }
.wb-table th, .wb-table td { padding: var(--space-inset-sm); border-block-end: var(--border-hairline) solid var(--color-border-hairline); text-align: start; vertical-align: top; }
.wb-table th { color: var(--color-text-secondary); font: var(--text-caption); white-space: nowrap; }
.wb-list { margin: 0; padding-inline-start: var(--space-inset-md); color: var(--color-text-secondary); }
.wb-missing { padding: var(--space-inset-sm); border: var(--border-hairline) dashed var(--color-border-danger); border-radius: var(--radius-control); color: var(--color-danger-text); }
.wb-body { margin: 0; padding: var(--space-inset-lg); background: var(--color-bg-canvas); color: var(--color-text-primary); font: var(--text-body); }
.wb-back { font: var(--text-caption); }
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

function previewCard(manifest, preview, entry, api, renderVNodeToString) {
  const html = renderPreview(manifest, preview, entry, api, renderVNodeToString);
  return `<div class="wb-card" data-preview-id="${esc(preview.id)}" data-capability="${esc(preview.capability || '')}">
  <div class="wb-preview__label"><b>${esc(preview.id)}</b><span class="wb-tag">${esc(preview.capability || '—')}</span></div>
  <div class="wb-stage">${html}</div>
  <p>${esc(preview.description)}</p>
</div>`;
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
  <div class="wb-stage">${items.join('')}</div>
  <p>以上组合均由 A01 声明的 Table 入口真实渲染（${variants.length * densities.length * states.length} 组）；排序、筛选、分页、列宽拖拽/键盘与行选择的状态预览见下方全量能力预览。</p>
</div>
<script>
(function () {
  var root = document.querySelector('[data-wb-playground]');
  if (!root) return;
  function sync() {
    var sel = {};
    root.querySelectorAll('[data-wb-control]').forEach(function (el) { sel[el.getAttribute('data-wb-control')] = el.value; });
    root.querySelectorAll('.wb-playground__item').forEach(function (el) {
      var show = el.getAttribute('data-variant') === sel.variant && el.getAttribute('data-density') === sel.density && el.getAttribute('data-state') === sel.state;
      if (show) el.removeAttribute('hidden'); else el.setAttribute('hidden', '');
    });
  }
  root.querySelectorAll('[data-wb-control]').forEach(function (el) { el.addEventListener('change', sync); });
  sync();
})();
</script>`;
}

function renderPlayground(manifest, entry, api, renderVNodeToString) {
  if (manifest.component === 'table') return renderTablePlayground(manifest, entry, api, renderVNodeToString);
  const states = ['default', 'disabled', 'loading'];
  const items = [];
  let first = true;
  for (const variant of manifest.variants) {
    for (const tone of manifest.tones) {
      for (const size of manifest.sizes) {
        for (const state of states) {
          const props = { variant, tone, size };
          if (state === 'disabled') props.disabled = true;
          if (state === 'loading') props.loading = true;
          const html = renderPreview(manifest, { id: `pw-${variant}-${tone}-${size}-${state}`, props, content: state === 'loading' ? '处理中' : '保存' }, entry, api, renderVNodeToString);
          const hidden = first ? '' : ' hidden';
          first = false;
          items.push(`<div class="wb-playground__item" data-variant="${esc(variant)}" data-tone="${esc(tone)}" data-size="${esc(size)}" data-state="${esc(state)}"${hidden}>${html}</div>`);
        }
      }
    }
  }
  const opts = (values, label) => `<option value="${esc(values)}">${esc(label)}</option>`;
  const stateLabel = { default: '默认', disabled: '禁用', loading: '加载中' };
  return `<div class="wb-playground" data-wb-playground>
  <div class="wb-controls">
    <label class="wb-control">变体<select data-wb-control="variant">${manifest.variants.map((v) => opts(v, v)).join('')}</select></label>
    <label class="wb-control">色调<select data-wb-control="tone">${manifest.tones.map((v) => opts(v, v)).join('')}</select></label>
    <label class="wb-control">尺寸<select data-wb-control="size">${manifest.sizes.map((v) => opts(v, v)).join('')}</select></label>
    <label class="wb-control">状态<select data-wb-control="state">${states.map((v) => opts(v, stateLabel[v])).join('')}</select></label>
  </div>
  <div class="wb-stage">${items.join('')}</div>
  <p>以上组合均由 A01 声明的 Button 入口真实渲染；悬停、按下与键盘焦点请在预览按钮上直接交互查看。</p>
</div>
<script>
(function () {
  var root = document.querySelector('[data-wb-playground]');
  if (!root) return;
  function sync() {
    var sel = {};
    root.querySelectorAll('[data-wb-control]').forEach(function (el) { sel[el.getAttribute('data-wb-control')] = el.value; });
    root.querySelectorAll('.wb-playground__item').forEach(function (el) {
      var show = el.getAttribute('data-variant') === sel.variant && el.getAttribute('data-tone') === sel.tone && el.getAttribute('data-size') === sel.size && el.getAttribute('data-state') === sel.state;
      if (show) el.removeAttribute('hidden'); else el.setAttribute('hidden', '');
    });
  }
  root.querySelectorAll('[data-wb-control]').forEach(function (el) { el.addEventListener('change', sync); });
  sync();
})();
</script>`;
}

function renderComponentBody(entry, { api, renderVNodeToString }) {
  const m = entry.manifest;
  const isTable = m.component === 'table';
  const groupOrder = ['base', 'variant', 'tone', 'size', 'state', 'data', 'column', 'sort', 'filter', 'pagination', 'selection', 'layout', 'slots', 'a11y', 'icon', 'other'];
  const groupTitle = {
    base: '基础声明',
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
      return `<section class="wb-card"><h3>${esc(groupTitle[g])}</h3><div class="wb-grid">${cards}</div></section>`;
    })
    .join('\n');

  const exampleIds = isTable
    ? ['base', 'variant-bordered', 'variant-striped', 'density-compact', 'sort-multi', 'filter-column', 'pagination-client', 'selection-multiple', 'state-empty']
    : ['base', 'variant-plain', 'variant-text', 'tone-danger', 'size-sm', 'state-loading', 'icon-start', 'icon-end', 'icon-only'];
  const apiName = isTable ? 'Table' : 'Button';
  const examples = exampleIds
    .map((id) => (m.previews || []).find((p) => p.id === id))
    .filter(Boolean)
    .map((p) => exampleCode(m, p, apiName))
    .join('\n');
  const firstExample = (m.previews || [])[0];
  const canonical = firstExample ? exampleCode(m, firstExample, apiName) : `${apiName}({}, '保存')`;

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

  const key = `${m.component}/${m.recipe}`;
  const route = `skeleton/A_client/A10_design_system/~组件展台#component=${key}`;
  const a11y = m.a11y || {};
  const provenance = m.provenance || {};

  return `<article class="wb" data-workbench-component="${esc(m.component)}" data-workbench-recipe="${esc(m.recipe)}">
  <header class="wb-card">
    <div class="wb-row"><h1>${esc(m.component)} · 标准组件展台</h1><span class="wb-tag">${esc(key)}</span><span class="wb-tag">v${esc(m.version)}</span><span class="wb-tag">${esc(m.status)}</span></div>
    <p>${esc(m.description)}</p>
    <div class="wb-meta"><span>数据源：${esc(entry.manifestPath)}</span><span>验收台路径：<code>${esc(route)}</code></span><span>生成器：I_delivery/I01_build/generators/component-workbench</span></div>
    <div class="wb-row"><a class="wb-back" href="#catalog" data-wb-back>← 返回组件展台目录</a></div>
  </header>

  <section class="wb-card">
    <h2>交互式预览</h2>
    ${renderPlayground(m, entry, api, renderVNodeToString)}
  </section>

  <section class="wb-card">
    <h2>声明式 API 示例</h2>
    <p>唯一入口：A01 <code>${isTable ? 'Table(props)' : 'Button(props, label)'}</code>；禁止页面直接书写组件内部类名或自建同类${isTable ? '表格' : '按钮'}。</p>
    <pre class="wb-code">${esc(canonical)}</pre>
    <pre class="wb-code">${esc(examples)}</pre>
  </section>

  <section class="wb-card">
    <h2>全量维度真实预览</h2>
    <p>清单列出的变体、状态与能力均有真实渲染预览；${isTable ? '排序、筛选、分页、选择、列显隐/顺序/宽度/固定均可在预览与控制器测试中核查。' : '点击/悬停/键盘聚焦按钮可查看真实状态。'}</p>
    ${previewSections}
  </section>

  <section class="wb-card">
    <h2>属性（props）</h2>
    <div class="wb-table-wrap"><table class="wb-table">
      <thead><tr><th>属性</th><th>类型</th><th>默认值</th><th>必填</th><th>可选值</th><th>说明</th></tr></thead>
      <tbody>${propRows}</tbody>
    </table></div>
  </section>

  <section class="wb-card">
    <h2>能力矩阵</h2>
    <p>supported ${capCounts.supported} 项 · planned ${capCounts.planned} 项 · unsupported ${capCounts.unsupported} 项；supported 项必须同时有清单预览与 I03 一致性测试。</p>
    <div class="wb-table-wrap"><table class="wb-table">
      <thead><tr><th>能力键</th><th>状态</th></tr></thead>
      <tbody>${capRows}</tbody>
    </table></div>
  </section>

  <section class="wb-card">
    <h2>无障碍（a11y）</h2>
    <div class="wb-row"><span class="wb-tag">APG：${esc(a11y.apg || '—')}</span><span class="wb-tag">可读名称来源：${esc((a11y.nameFrom || []).join(' / '))}</span></div>
    <p>${esc(a11y.contrast || '')}</p>
    <ul class="wb-list">${(a11y.keyboard || []).map((k) => `<li>${esc(k)}</li>`).join('')}</ul>
    <p>${esc(a11y.notes || '')}</p>
  </section>

  <section class="wb-card">
    <h2>解剖、槽位与令牌</h2>
    <div class="wb-meta"><span>anatomy：${esc((m.anatomy || []).join(' / '))}</span><span>slots：${esc((m.slots || []).join(' / '))}</span></div>
    <p>令牌：${(m.tokens || []).map((t) => `<code>${esc(t)}</code>`).join('、')}</p>
  </section>

  <section class="wb-card">
    <h2>版本与来源</h2>
    <div class="wb-meta"><span>version：${esc(m.version)}</span><span>origin：${esc(provenance.origin || '—')}</span><span>license：${esc(provenance.license || '—')}</span></div>
    <p>${esc(provenance.source || '')}</p>
    <p>${esc(provenance.notes || '')}</p>
    <p>一致性测试：<code>I_delivery/I03_test/tests/components/${esc(m.component)}.conformance.test.mjs</code> · 视觉回归基线：<code>I_delivery/I03_test/tests/${esc(m.component)}.visual.baseline.json</code></p>
  </section>
</article>`;
}

function renderCatalogBody(entries, { api, renderVNodeToString }) {
  const cards = entries
    .map((entry) => {
      const m = entry.manifest;
      const key = `${m.component}/${m.recipe}`;
      const first = (m.previews || [])[0];
      const sample = first ? renderPreview(m, first, entry, api, renderVNodeToString) : '';
      const cap = m.capabilityMatrix || {};
      const supported = Object.values(cap).filter((x) => x === 'supported').length;
      const planned = Object.values(cap).filter((x) => x === 'planned').length;
      const unsupported = Object.values(cap).filter((x) => x === 'unsupported').length;
      const href = `#component=${encodeURIComponent(key)}`;
      const route = `~组件展台#component=${key}`;
      return `<article class="wb-card" data-component="${esc(m.component)}" data-recipe="${esc(m.recipe)}">
  <div class="wb-row"><h3><a href="${esc(href)}" data-wb-key="${esc(key)}">${esc(m.component)}</a></h3><span class="wb-tag">${esc(key)}</span><span class="wb-tag">v${esc(m.version)}</span><span class="wb-tag">${esc(m.status)}</span></div>
  <p>${esc(m.description)}</p>
  <div class="wb-stage">${sample}</div>
  <div class="wb-meta"><span>变体 ${m.variants.length}</span><span>色调 ${m.tones.length}</span><span>尺寸 ${m.sizes.length}</span><span>状态 ${m.states.length}</span><span>supported ${supported}</span><span>planned ${planned}</span><span>unsupported ${unsupported}</span></div>
  <div class="wb-row"><a href="${esc(href)}" data-wb-key="${esc(key)}">打开组件展台 →</a><span class="wb-meta">${esc(route)}</span></div>
</article>`;
    })
    .join('\n');
  return `<article class="wb" data-workbench-catalog>
  <header class="wb-card">
    <div class="wb-row"><h1>组件展台 · 目录</h1><span class="wb-tag">A10 唯一清单</span></div>
    <p>本页由 I01 组件展台生成器读取 A10 组件清单自动生成，禁止手改；全展台共用一个壳与样式，组件详情按路由懒加载，不生成每组件独立 HTML。</p>
    <div class="wb-meta"><span>组件清单 ${entries.length} 个</span><span>生成器：I_delivery/I01_build/generators/component-workbench</span><span>路径：skeleton/A_client/A10_design_system/~组件展台</span></div>
  </header>
  <section class="wb-grid">
    ${cards || '<div class="wb-card"><p>暂无组件清单；请在 A10 components/<component>/<recipe>/manifest.json 登记。</p></div>'}
  </section>
</article>`;
}

async function loadProductionApi(skeleton) {
  const a01 = await import(pathToFileURL(path.join(skeleton, 'A_client/A01_view/src/index.mjs')).href);
  const a08 = await import(pathToFileURL(path.join(skeleton, 'A_client/A08_rendering/src/string.mjs')).href);
  return { api: a01.STANDARD_COMPONENTS || {}, renderVNodeToString: a08.renderVNodeToString };
}

function collectIcons(entries) {
  const names = new Set();
  for (const entry of entries) {
    for (const p of entry.manifest.previews || []) {
      if (p.props && typeof p.props.icon === 'string') names.add(p.props.icon);
    }
  }
  return [...names];
}

/** 解析 A10 清单并生成单壳组件展台投影（不写盘；J10 与独立导出共用，纯函数可复现） */
export async function renderWorkbenchProjection({ skeleton }) {
  const entries = discoverManifestEntries(skeleton);
  const { api, renderVNodeToString } = await loadProductionApi(skeleton);
  const icons = collectIcons(entries);
  const catalogHtml = renderCatalogBody(entries, { api, renderVNodeToString });
  const components = entries.map((entry) => {
    const key = `${entry.component}/${entry.recipe}`;
    return {
      key,
      component: entry.component,
      recipe: entry.recipe,
      title: `${entry.manifest.component} 组件展台`,
      route: `~组件展台#component=${key}`,
      html: renderComponentBody(entry, { api, renderVNodeToString }),
    };
  });
  return {
    schema: 'a10/workbench-projection/2',
    path: WORKBENCH_CATALOG_PATH,
    title: '组件展台',
    quickLabel: WORKBENCH_QUICK_LABEL,
    layer: 'A10',
    css: WORKBENCH_CSS,
    iconSprite: iconSprite(skeleton, icons),
    catalogHtml,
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

/** J10 验收台片段：样式只注入一次，组件详情由分片懒加载 */
export function composeWorkbenchViewFragment(projection, { routes, base = 'chunks/' }) {
  const routesJson = scriptSafeJson(routes);
  return `<style>${projection.css}</style>
${projection.iconSprite}
<div id="wb-app" class="wb-app" data-wb-base="${esc(base)}">
  <div data-workbench-catalog>${projection.catalogHtml}</div>
  <div id="wb-detail" data-workbench-detail hidden></div>
</div>
<script>window.__WB_ROUTES__=${routesJson};</script>
<script>${projection.runtime}</script>`;
}

/** 独立导出用的完整 CSS：令牌/主题/全部组件外观 + 展台壳样式（全展台共享一份） */
export function collectWorkbenchStandaloneCss(skeleton, projection) {
  const tokensCss = read(path.join(skeleton, 'A_client/A10_design_system/tokens/generated/tokens.css'));
  const themesCss = read(path.join(skeleton, 'A_client/A10_design_system/tokens/generated/themes.css'));
  const a10 = path.join(skeleton, 'A_client/A10_design_system');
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
<title>${esc(projection.title)} · 目录</title>
<link rel="stylesheet" href="./assets/workbench.css">
</head>
<body class="wb-body">
${projection.iconSprite}
<div id="wb-app" class="wb-app" data-wb-base="./data/chunks/">
  <div data-workbench-catalog>${projection.catalogHtml}</div>
  <div id="wb-detail" data-workbench-detail hidden></div>
</div>
<script>window.__WB_ROUTES__=${routesJson};</script>
<script src="./assets/workbench.js"></script>
</body>
</html>
`;
}
