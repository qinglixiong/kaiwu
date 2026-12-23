/* A01 视图层：结构模板片段 + 契约摘要。片段直接读 templates/*.html，不重写一份。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';

export function viewLayerPage({ a01Dir }) {
  const dir = path.join(a01Dir, 'templates');
  const all = fs.readdirSync(dir).filter((f) => f.endsWith('.html')).sort();
  const files = all.filter((f) => !f.startsWith('page.'));
  const pageFiles = all.filter((f) => f.startsWith('page.'));
  const cards = files
    .map((f) => {
      const html = fs.readFileSync(path.join(dir, f), 'utf8');
      const name = f.replace(/\.html$/, '');
      return `<section class="card">
        <header class="card__head"><h3>${esc(name)}</h3><span class="dim">templates/${esc(f)} · ${html.length} B</span></header>
        <div class="demo">${html}</div>
        <details><summary>片段源码</summary><pre class="code"><code>${esc(html)}</code></pre></details>
      </section>`;
    })
    .join('');

  /* 直接读契约源（不读生成器 dist）：干净检出/CI 未先跑生成器包时，产物仍可复现 */
  const compDoc = JSON.parse(fs.readFileSync(path.join(a01Dir, 'contracts/components.json'), 'utf8'));
  const pagesSrc = JSON.parse(fs.readFileSync(path.join(a01Dir, 'contracts/pages.json'), 'utf8')).pages || {};
  const pagesMeta = Object.entries(pagesSrc).map(([page, v]) => ({ page, ...v }));
  const count = Object.keys(compDoc.components || {}).length;

  /* 页面骨架：整页文档，不塞进 demo 容器；给结构摘要 + 源码 */
  const pageCards = pageFiles
    .map((f) => {
      const html = fs.readFileSync(path.join(dir, f), 'utf8');
      const name = f.replace(/^page\.|\.html$/g, '');
      const meta = pagesMeta.find((p) => p.page === name);
      const marks = meta ? meta.landmarks.map((l) => l.tag).join(' / ') : '—';
      const states = meta ? meta.states.map((x) => x.id).join(' / ') : '—';
      return `<section class="card">
        <header class="card__head"><h3>页面骨架 · ${esc(name)}</h3><span class="dim">${esc(f)} · ${html.length} B</span></header>
        <table class="tbl"><tbody>
          <tr><th scope="row">landmark 区</th><td>${esc(marks)}</td></tr>
          <tr><th scope="row">跳到主内容</th><td>${esc(meta ? meta.skipLink.label + ' → #' + meta.skipLink.target : '—')}</td></tr>
          <tr><th scope="row">三态槽</th><td>${esc(states)}</td></tr>
        </tbody></table>
        <details><summary>整页源码</summary><pre class="code"><code>${esc(html)}</code></pre></details>
      </section>`;
    })
    .join('');

  return `<article class="page">
  <header class="page__head">
    <h1>视图层 · 外壳</h1>
    <p>${files.length} 个组件结构模板 + ${pageFiles.length} 个页面骨架，直接来自 <code>A01_view/templates/</code>；结构契约 ${count} 份，APG 模式与可读名称来源逐条登记在契约里。</p>
  </header>
  <section><h2>外壳渲染</h2>${cards}
    <p class="note">片段只承担结构；外观来自 A10 的 <code>look.css</code>，行为来自 A02。本页看到的是三者叠加后的结果。</p>
  </section>
  <section><h2>页面骨架</h2>${pageCards || '<p class="note">还没有页面骨架契约。</p>'}</section>
</article>`;
}
