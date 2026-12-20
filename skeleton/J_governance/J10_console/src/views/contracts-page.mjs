/* 组件契约矩阵：状态/尺寸覆盖来自 registry/catalog.json，结构与约束来自 A01 contracts/components.json。 */
import { esc } from '../core/util.mjs';

export function contractsPage({ catalog, contracts }) {
  const names = catalog.components.map((c) => c.component);
  const states = [...new Set(catalog.components.flatMap((c) => c.states.map((s) => s.state)))];
  const sizes = [...new Set(catalog.components.flatMap((c) => c.sizes.map((s) => s.size)))];

  const mark = (defined) => (defined ? '<span class="ok">●</span>' : '<span class="no">○</span>');

  const head = (cols) => `<tr><th>组件</th>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}<th>覆盖率</th></tr>`;
  const body = (key, cols) =>
    catalog.components
      .map((c) => {
        const cells = cols.map((col) => c[key].find((x) => (key === 'states' ? x.state : x.size) === col)?.defined ?? false);
        const on = c[key].filter((x) => x.defined).length;
        return `<tr><th scope="row"><code>${esc(c.component)}</code></th>${cells.map((d) => `<td>${mark(d)}</td>`).join('')}<td class="dim">${on}/${c[key].length}</td></tr>`;
      })
      .join('');

  const detail = names
    .map((n) => {
      const ct = contracts[n];
      return `<section class="card">
        <header class="card__head"><h3>${esc(n)}</h3><span class="dim">${esc(ct.element)}${ct.role ? ' · role=' + esc(ct.role) : ''} · ${ct.slots.length} 槽位 · ${ct.constraints.length} 条约束</span></header>
        <dl class="defs">
          <dt>槽位</dt><dd>${ct.slots.map((s) => `<code>${esc(s)}</code>`).join(' ')}</dd>
          <dt>数据属性</dt><dd>${ct.dataAttributes.map((s) => `<code>${esc(s)}</code>`).join(' ')}</dd>
          <dt>意图</dt><dd>${ct.intents.map((s) => `<code>${esc(s)}</code>`).join(' ')}</dd>
        </dl>
        <ul class="rules">${ct.constraints.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
      </section>`;
    })
    .join('');

  return `<article class="page">
  <header class="page__head">
    <h1>组件契约矩阵</h1>
    <p>状态覆盖、尺寸覆盖、结构与约束。数据源：<code>A01/contracts/components.json</code> + <code>A10/registry/catalog.json</code>。</p>
  </header>
  <section><h2>状态覆盖</h2><div class="table-wrap"><table>${head(states)}<tbody>${body('states', states)}</tbody></table></div></section>
  <section><h2>尺寸覆盖</h2><div class="table-wrap"><table>${head(sizes)}<tbody>${body('sizes', sizes)}</tbody></table></div></section>
  <section><h2>结构、槽位与不可协商约束</h2>${detail}</section>
</article>`;
}
