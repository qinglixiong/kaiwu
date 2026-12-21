/* A02 交互契约矩阵：四份契约文件按结构直接展开，不另写摘要文案。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';
import { jsonSections } from './json-view.mjs';

export function interactionPage({ a02Dir }) {
  const dir = path.join(a02Dir, 'contracts');
  const files = ['intents.json', 'keys.json', 'focus.json', 'patterns.json'].filter((f) => fs.existsSync(path.join(dir, f)));
  const blocks = files
    .map((f) => {
      const doc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      const title = doc.zh || f;
      const principle = doc.principle ? `<blockquote>${esc(doc.principle)}</blockquote>` : '';
      return `<section><h2>${esc(title)} <small>${esc(f)}</small></h2>${principle}${jsonSections(doc, { skip: ['version', 'layer', 'zh', 'principle'] })}</section>`;
    })
    .join('');

  return `<article class="page">
  <header class="page__head">
    <h1>交互契约矩阵</h1>
    <p>意图、键位、焦点、组件模式四份契约的原始结构。改契约，本页随之变化。</p>
  </header>
  ${blocks}
</article>`;
}
