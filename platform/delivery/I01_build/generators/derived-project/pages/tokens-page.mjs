/* 设计系统视图生成器：颜色 / 排版 / 尺度 / 组件实例，全部读令牌与契约，不写死任何色值。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';
import { loadPrimitives, loadSemanticBase, resolveValue } from '../../tokens/resolver.mjs';

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

const varName = (role) => role.replaceAll('.', '-');

function demoMarkup(comp, brandRoot) {
  const fx = brandRoot.fixtures[comp] || {};
  let html = fill(brandRoot.contracts[comp].markup, fx);
  if (comp === 'table') {
    // 契约只给一行示例结构，这里按同一结构铺三列两行，仍不引入新结构
    html = html
      .replace(/<th scope="col">([\s\S]*?)<\/th>/, (m) => m.repeat(3))
      .replace(/<tr tabindex="0" aria-selected="false">([\s\S]*?)<\/tr>/, (m) => m + m);
  }
  return html;
}

/* 用组件契约的 markup 填槽：契约给结构，这里只给示例文案 */
function fill(markup, slots) {
  return markup.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in slots ? slots[k] : ''));
}

function variants(comp, base) {
  const put = (attrs) => base.replace(/^(<[a-z]+)/i, `$1 ${attrs}`);
  if (comp === 'button' || comp === 'tag') {
    return ['default', 'danger', 'success', 'warning', 'info'].map((tone) => ({
      label: tone,
      html: tone === 'default' ? base : put(`data-tone="${tone}"`),
    }));
  }
  if (comp === 'table') {
    return ['comfortable', 'compact'].map((d) => ({ label: d, html: put(`data-density="${d}"`) }));
  }
  return [{ label: 'default', html: base }];
}

export function tokensPage({ repoRoot, dark, fixtures, contracts, catalog }) {
  const a10 = path.join(repoRoot, 'platform/design-system/A10_design_system');
  const prim = loadPrimitives();
  const base = loadSemanticBase();
  const theme = readJson(path.join(a10, 'themes/cockpit/theme.json'));

  const resolve = (entry) => resolveValue(entry.value, { base, primitives: prim });
  const byGroup = (g) => [...base.roles.entries()].filter(([, e]) => e.group === g);
  const toRow = ([role, e]) => ({ name: varName(role), value: resolve(e), desc: e.description || '' });

  const colors = byGroup('color').map(toRow);
  const typo = byGroup('text').map(toRow);
  const scales = [...byGroup('space'), ...byGroup('radius'), ...byGroup('size')].map(toRow);
  const elev = byGroup('elevation').map(toRow);

  const swatch = (c) => `<figure class="sw"><span class="sw__chip" style="background:var(--${c.name})"></span>
      <figcaption><code>--${c.name}</code><span>${esc(c.desc)}</span><span class="sw__val">${esc(String(c.value))}</span></figcaption></figure>`;

  const colorGroups = [...new Set(colors.map((c) => c.name.split('-')[1]))]
    .map((g) => {
      const items = colors.filter((c) => c.name.startsWith(`color-${g}-`));
      if (!items.length) return '';
      return `<h3>${esc(g)}</h3><div class="sw-grid">${items.map(swatch).join('')}</div>`;
    })
    .join('');

  const typoRows = typo
    .map((t) => `<tr><td><code>--${t.name}</code></td><td style="font:var(--${t.name})">${esc(t.desc || '示例文本 Aa 123')}</td><td class="dim">${esc(t.desc)}</td></tr>`)
    .join('');

  const scaleRows = scales
    .map((s) => {
      const isSpace = s.name.startsWith('space-');
      const visual = isSpace
        ? `<span class="bar" style="inline-size:var(--${s.name})"></span>`
        : `<span class="box" style="border-radius:var(--${s.name});inline-size:100%;block-size:100%"></span>`;
      return `<tr><td><code>--${s.name}</code></td><td class="dim">${esc(String(s.value))}</td><td>${visual}</td></tr>`;
    })
    .join('');

  const elevRows = elev
    .map((e) => `<div class="elev"><span style="box-shadow:var(--${e.name})"></span><code>--${e.name}</code><small>${esc(e.desc)}</small></div>`)
    .join('');

  const primGroupCount = [...prim.keys()].filter((r) => r.startsWith('space.') || r.startsWith('color.')).length;

  const comps = Object.keys(contracts)
    .map((name) => {
      const baseMarkup = demoMarkup(name, { fixtures, contracts });
      const list = variants(name, baseMarkup);
      const states = (catalog.components.find((c) => c.component === name)?.states || [])
        .filter((s) => s.defined)
        .map((s) => `<span class="chip">${esc(s.state)}</span>`)
        .join('');
      return `<section class="card">
        <header class="card__head"><h3>${esc(name)}</h3><div class="chips">${states}</div></header>
        <div class="demo">${list.map((v) => `<div class="demo__slot"><span class="demo__tag">${esc(v.label)}</span>${v.html}</div>`).join('')}</div>
        <details><summary>结构（来自 A01 契约 markup）</summary><pre class="code"><code>${esc(contracts[name].markup)}</code></pre></details>
      </section>`;
    })
    .join('');

  return `<article class="page">
  <header class="page__head">
    <h1>设计系统 · ${dark ? '暗色' : '亮色'}</h1>
    <p>主题 <b>${esc(theme.name)}</b> · ${esc(theme.description)}</p>
  </header>

  <section><h2>颜色 <small>语义 ${colors.length} 项</small></h2>${colorGroups}</section>
  <section><h2>排版 <small>${typo.length} 档</small></h2>
    <div class="table-wrap"><table><thead><tr><th>令牌</th><th>效果</th><th>用途</th></tr></thead><tbody>${typoRows}</tbody></table></div>
  </section>
  <section><h2>尺度 <small>间距 / 圆角 / 尺寸 ${scales.length} 项 · 原始刻度 ${primGroupCount} 组</small></h2>
    <div class="table-wrap"><table><thead><tr><th>令牌</th><th>值</th><th>示意</th></tr></thead><tbody>${scaleRows}</tbody></table></div>
  </section>
  <section><h2>阴影</h2><div class="elevs">${elevRows}</div></section>
  <section><h2>组件 <small>结构来自契约，槽位填示例文案</small></h2>${comps}
    <p class="note">组件只演示外观：交互行为（点击、键盘、焦点）归 A02，本次不在此页验证。</p>
  </section>
</article>`;
}
