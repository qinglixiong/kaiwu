/** Assets 模块（第三层）：平台能力资产目录 + 资产体验中心（按资产 manifest.preview 自动汇总实时预览画廊）。 */
import { badge, emptyState, esc, pageHead } from '../../app/html.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

function renderShowcaseGallery(ctx: AppContext): string {
  if (ctx.showcase.length === 0) {
    return `<section class="kw-stack" aria-labelledby="showcase-title">
      <h2 class="kw-section-title" id="showcase-title">资产体验中心</h2>
      ${emptyState('还没有资产提供预览故事（在资产 manifest.preview 声明 stories/*.json）。')}
    </section>`;
  }
  const cards = ctx.showcase.flatMap((catalog) => catalog.stories.map((story) => {
    const previewUrl = story.previewUrl;
    const scale = Math.min(360 / story.viewport.width, 260 / story.viewport.height, 1);
    const width = Math.max(1, Math.round(story.viewport.width * scale));
    const height = Math.max(1, Math.round(story.viewport.height * scale));
    const frame = catalog.renderable
      ? `<a class="showcase-frame" style="width:${width}px;height:${height}px" href="${esc(previewUrl)}" target="_blank" rel="noopener" aria-label="打开 ${esc(catalog.title)} · ${esc(story.title)} 整页预览">
          <iframe src="${esc(previewUrl)}" width="${story.viewport.width}" height="${story.viewport.height}" style="transform:scale(${scale})" title="${esc(catalog.title)} · ${esc(story.title)}" loading="lazy" scrolling="no" tabindex="-1" aria-hidden="true"></iframe>
          <span class="showcase-open">打开整页预览</span>
        </a>`
      : `<div class="showcase-unavailable">${esc(catalog.diagnostic ?? '暂无预览渲染器')}</div>`;
    const themeLinks = story.themes.map((theme) => `<a class="kw-link" href="${esc(story.previewUrls[theme])}" target="_blank" rel="noopener">${theme === 'light' ? '浅色' : '深色'}预览</a>`).join(' · ');
    return `<article class="showcase-card" data-asset="${esc(catalog.asset)}" data-story="${esc(story.id)}">
      <header class="showcase-head">
        <div class="showcase-title"><strong>${esc(catalog.title)}</strong>${badge(catalog.kind)}${badge(`v${catalog.version}`)}</div>
        <span class="showcase-meta">${esc(story.viewport.label ?? `${story.viewport.width}×${story.viewport.height}`)}</span>
      </header>
      <p class="showcase-story"><strong>${esc(story.title)}</strong>${story.description ? ` · ${esc(story.description)}` : ''}</p>
      ${frame}
      <footer class="showcase-foot"><span>故事 <code>${esc(story.id)}</code></span><span>${themeLinks}</span></footer>
    </article>`;
  })).join('');
  return `<section class="kw-stack" aria-labelledby="showcase-title">
    <div class="showcase-section-head">
      <div>
        <h2 class="kw-section-title" id="showcase-title">资产体验中心</h2>
        <p class="kw-muted">按各资产 manifest.preview 声明自动汇总；每个格子是隔离 iframe 里的真实资产渲染，点击打开整页预览。</p>
      </div>
    </div>
    <div class="showcase-grid">${cards}</div>
  </section>`;
}

function renderCatalog(ctx: AppContext): ModulePageResult {
  if (ctx.catalog.length === 0) {
    return { title: '资产中心', html: pageHead('资产中心', '平台能力资产目录') + emptyState('没有读取到资产目录（platform/governance/standards/能力资产目录.json）。') };
  }
  const buckets = new Map<string, number>();
  for (const entry of ctx.catalog) buckets.set(entry.bucket ?? 'unknown', (buckets.get(entry.bucket ?? 'unknown') ?? 0) + 1);
  const summary = [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([bucket, count]) => badge(`${bucket} ${count}`)).join(' ');
  const rows = ctx.catalog.map((entry) => `<tr>
      <td><strong>${esc(entry.asset)}</strong></td>
      <td>${badge(entry.version ?? '—')}</td>
      <td>${esc(entry.bucket ?? '—')} / ${esc(entry.kind ?? '—')}</td>
      <td><code>${esc(entry.source ?? '—')}</code></td>
      <td>${esc(entry.summary ?? '')}</td>
      <td>${entry.dependencies}</td>
    </tr>`).join('');
  return {
    title: '资产中心',
    html: pageHead('资产中心', `${ctx.catalog.length} 项平台能力资产 · 唯一治理源 platform/frontend 等目录`)
      + renderShowcaseGallery(ctx)
      + `<section class="kw-stack" aria-labelledby="catalog-title">
          <h2 class="kw-section-title" id="catalog-title">资产目录</h2>
          <p class="kw-muted" style="margin-bottom:8px">${summary}</p>
          <div class="showcase-table-wrap"><table class="kw-table"><thead><tr><th>资产</th><th>版本</th><th>桶 / 种类</th><th>来源</th><th>摘要</th><th>依赖数</th></tr></thead><tbody>${rows}</tbody></table></div>
        </section>`,
  };
}

export const assetsModule: KaiwuModule = {
  registration: {
    id: 'assets',
    titleKey: 'nav.assets',
    slots: ['rail', 'content'],
    routes: [{ id: 'assets.catalog', path: '/assets', titleKey: 'page.assets', iconId: 'box', tab: 'single' }],
    navItems: [{ id: 'nav.assets', moduleId: 'assets', routeId: 'assets.catalog', labelKey: '资产中心', iconId: 'box', placement: 'rail', order: 50 }],
  },
  pages: { 'assets.catalog': renderCatalog },
};