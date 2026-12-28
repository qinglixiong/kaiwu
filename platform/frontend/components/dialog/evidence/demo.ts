import { page, renderHtml, read, css, BASE_CSS, SCENE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export async function demo(): Promise<AssetDemo> {
  const { Dialog } = await import('../src/component.ts');
  const open = Dialog({ open: true, title: '删除确认', closable: true }, '该操作不可撤销。') as unknown as DemoVNode;
  return {
    id: 'components-dialog',
    dir: 'components/dialog',
    title: 'dialog · 打开态与模态语义',
    html: page({
      title: 'dialog',
      css: [BASE_CSS, css('components/dialog/appearance/look.css')],
      body: `${renderHtml(open)}`,
    }),
    checks: [
      { name: '模态对话框可见', run: async ({ page: p }) => { await expectVisible(p, '[role="dialog"]'); } },
      { name: '声明 aria-modal 与可访问标题', run: async ({ page: p }) => {
        const ok = await p.locator('[role="dialog"]').first().evaluate((n) => {
          const labelled = Boolean(n.getAttribute('aria-label') || n.getAttribute('aria-labelledby'));
          return n.getAttribute('aria-modal') === 'true' && labelled;
        });
        if (!ok) throw new Error('dialog 缺少 aria-modal=true 或可访问名称');
      } },
    ],
  };
}
