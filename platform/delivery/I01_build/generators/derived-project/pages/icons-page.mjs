/* 图标总览生成器：分类、名称、用途、关键词全部来自 icons/index.json，图形来自 svg 文件。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';

export function iconsPage({ a10Dir }) {
  const index = JSON.parse(fs.readFileSync(path.join(a10Dir, 'icons/index.json'), 'utf8'));
  const src = (icon) => {
    const file = path.join(a10Dir, 'icons', icon.file);
    if (!fs.existsSync(file)) throw new Error(`图标文件缺失：${icon.file}`);
    return fs
      .readFileSync(file, 'utf8')
      .replace(/\swidth="[^"]*"/, '')
      .replace(/\sheight="[^"]*"/, '')
      .replace('<svg', '<svg width="20" height="20" aria-hidden="true" focusable="false"');
  };

  const groups = Object.entries(index.categories)
    .map(([cat, label]) => {
      const list = index.icons.filter((i) => i.category === cat);
      if (!list.length) return '';
      return `<section><h2>${esc(label)} <small>${list.length}</small></h2>
        <div class="icon-grid">${list
          .map(
            (i) => `<figure class="icon"><span class="icon__art">${src(i)}</span>
            <figcaption><b>${esc(i.name)}</b><span>${esc(i.usage)}</span></figcaption></figure>`
          )
          .join('')}</div></section>`;
    })
    .join('');

  return `<article class="page">
  <header class="page__head">
    <h1>图标 <small>${index.icons.length} 个</small></h1>
    <p>来源 ${esc(index.source.set)} ${esc(index.source.version)} · ${esc(index.source.license)} · ${esc(index.grid)} 网格 · ${esc(index.stroke)} 描边 · ${esc(index.color)}</p>
  </header>
  ${groups}
  <p class="note">按用途分类，不按外形命名。新增图标先进 <code>icons/svg/</code>，再登记 <code>icons/index.json</code>，本页自动出现。</p>
</article>`;
}
