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
      css: [BASE_CSS, '.evidence{font-family:system-ui;background:#eef1f5;color:#1f2328;min-height:100vh;margin:0}.dialog{position:relative;min-height:100vh}.dialog__overlay{position:absolute;inset:0;background:rgba(15,23,42,.32)}.dialog__surface{position:relative;margin:56px auto;max-width:420px;background:#fff;border-radius:10px;padding:16px 18px;box-shadow:0 12px 32px rgba(15,23,42,.18)}.dialog__title{margin:0 0 8px;font-size:16px}.dialog__body{font-size:14px;color:#3d4652}'],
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
