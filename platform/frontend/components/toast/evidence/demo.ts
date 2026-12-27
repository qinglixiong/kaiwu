import { page, renderHtml, read, css, BASE_CSS, SCENE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export async function demo(): Promise<AssetDemo> {
  const { Toast } = await import('../src/toast.ts');
  const items = (['success', 'warning', 'danger'] as const).map((tone) => Toast({ tone, open: true, title: `${tone} 提示` }, '这是一条体验证据提示') as unknown as DemoVNode);
  return {
    id: 'components-toast',
    dir: 'components/toast',
    title: 'toast · 三档语气',
    html: page({
      title: 'toast',
      css: [BASE_CSS, css('components/toast/appearance/look.css'), '.evidence{padding:24px;font-family:system-ui;background:#fff;color:#1f2328;display:grid;gap:12px}'],
      body: `<main class="evidence"><h1>toast</h1>${items.map((v) => renderHtml(v)).join('')}</main>`,
    }),
    checks: [
      { name: '三档提示渲染', run: async ({ page: p }) => { await expectVisible(p, '[role="status"], [role="alert"]', 3); } },
    ],
  };
}
