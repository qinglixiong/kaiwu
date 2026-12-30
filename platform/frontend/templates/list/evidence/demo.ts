import { page, renderHtml, css, BASE_CSS, expectVisible } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export async function demo(): Promise<AssetDemo> {
  const { ListTemplate, h } = await import('../src/component.ts');
  const header = h('div', {}, [h('h1', {}, '项目列表'), h('p', {}, '共 3 个项目 · 独立 Git 仓库')]);
  const toolbar = h('div', {}, [h('span', {}, '搜索 / 筛选 / 视图切换')]);
  const collection = h('div', {}, [h('p', {}, '集合区：表格或卡片列表由宿主注入')]);
  const footer = h('div', {}, [h('span', {}, '共 3 条 · 每页 10 条')]);
  const normal = ListTemplate({ state: 'normal', header, toolbar, collection, footer }) as unknown as DemoVNode;
  const states = (['loading', 'empty', 'no-results', 'error'] as const).map((state) => ListTemplate({ state, header }) as unknown as DemoVNode);
  return {
    id: 'templates-list',
    dir: 'templates/list',
    title: 'template-list · 列表页骨架与必备状态',
    html: page({
      title: 'template-list',
      css: [BASE_CSS, css('templates/list/appearance/look.css')],
      body: `<main class="evidence"><h1>template-list</h1>${[normal, ...states].map((v) => renderHtml(v)).join('')}</main>`,
    }),
    checks: [
      { name: '四个区域完整渲染', run: async ({ page: p }) => {
        for (const region of ['page-header', 'toolbar', 'collection', 'footer']) await expectVisible(p, `[data-region="${region}"]`, 1);
      } },
      { name: '四种内置状态视图可见', run: async ({ page: p }) => { await expectVisible(p, '[data-state-view]', 4); } },
      { name: '错误态用 role=alert 播报', run: async ({ page: p }) => {
        const count = await p.locator('[data-state-view="error"][role="alert"]').count();
        if (!count) throw new Error('错误态缺少 role=alert');
      } },
    ],
  };
}
