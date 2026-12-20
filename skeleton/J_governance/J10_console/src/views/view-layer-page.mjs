/* A01 视图层：外壳片段 + 契约摘要。片段直接读 shells/*.html，不重写一份。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';

export function viewLayerPage({ a01Dir }) {
  const dir = path.join(a01Dir, 'shells');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.html')).sort();
  const cards = files
    .map((f) => {
      const html = fs.readFileSync(path.join(dir, f), 'utf8');
      const name = f.replace(/\.html$/, '');
      return `<section class="card">
        <header class="card__head"><h3>${esc(name)}</h3><span class="dim">shells/${esc(f)} · ${html.length} B</span></header>
        <div class="demo">${html}</div>
        <details><summary>片段源码</summary><pre class="code"><code>${esc(html)}</code></pre></details>
      </section>`;
    })
    .join('');

  const dist = path.join(a01Dir, 'dist/view-contracts.json');
  const count = fs.existsSync(dist) ? JSON.parse(fs.readFileSync(dist, 'utf8')).components.length : 0;

  return `<article class="page">
  <header class="page__head">
    <h1>视图层 · 外壳</h1>
    <p>${files.length} 个组件外壳片段，直接来自 <code>A01_view/shells/</code>；结构契约 ${count} 份。</p>
  </header>
  <section><h2>外壳渲染</h2>${cards}
    <p class="note">片段只承担结构；外观来自 A10 的 <code>look.css</code>，行为来自 A02。本页看到的是三者叠加后的结果。</p>
  </section>
</article>`;
}
