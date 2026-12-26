/** Assets 模块（第三层）：平台能力资产目录的发现与查看入口。 */
import { badge, emptyState, esc, pageHead } from '../../app/html.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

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
      + `<p class="kw-muted" style="margin-bottom:8px">${summary}</p>`
      + `<table class="kw-table"><thead><tr><th>资产</th><th>版本</th><th>桶 / 种类</th><th>来源</th><th>摘要</th><th>依赖数</th></tr></thead><tbody>${rows}</tbody></table>`,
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
