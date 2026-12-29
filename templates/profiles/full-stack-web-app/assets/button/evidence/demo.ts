import { page, renderHtml, read, css, BASE_CSS, SCENE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export async function demo(): Promise<AssetDemo> {
  const { Button } = await import('../src/button.ts');
  const variants = [
    Button({ variant: 'solid' }, '主操作'),
    Button({ variant: 'plain' }, '次操作'),
    Button({ variant: 'text' }, '弱操作'),
    Button({ variant: 'solid', tone: 'danger' }, '危险操作'),
    Button({ variant: 'solid', size: 'lg' }, '大号'),
    Button({ variant: 'solid', href: '/docs/' }, '链接按钮'),
  ] as unknown as DemoVNode[];
  const body = `<main class="evidence"><h1>button</h1><section class="row" data-demo="button-row">${variants.map((v) => renderHtml(v)).join('')}</section></main>`;
  return {
    id: 'components-button',
    dir: 'components/button',
    title: 'button · 变体/尺寸/链接语义',
    html: page({
      title: 'button',
      css: [BASE_CSS, css('components/button/appearance/look.css'), '.evidence{padding:24px;font-family:system-ui;background:#fff;color:#1f2328}.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}'],
      body,
    }),
    checks: [
      { name: '六种按钮状态渲染', run: async ({ page: p }) => { await expectVisible(p, '[data-demo="button-row"] button', 5); } },
      { name: '链接按钮保留 <a> 语义', run: async ({ page: p }) => { await expectVisible(p, '[data-demo="button-row"] a[href="/docs/"]'); } },
      { name: '交互目标 ≥ 24×24（WCAG 2.2 AA）', run: async ({ page: p }) => { await expectMinTargetSize(p, '[data-demo="button-row"] button, [data-demo="button-row"] a'); } },
    ],
  };
}
