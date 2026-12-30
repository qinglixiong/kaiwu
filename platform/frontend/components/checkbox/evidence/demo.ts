import { page, renderHtml, css, BASE_CSS, SCENE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export async function demo(): Promise<AssetDemo> {
  const { Checkbox } = await import('../src/component.ts');
  const items = [
    Checkbox({ label: '同步项目到工作区' }),
    Checkbox({ label: '已批准产品决策', checked: true }),
    Checkbox({ label: '校验失败项', invalid: true, error: '必须勾选后才能继续' }),
    Checkbox({ label: '禁用项', disabled: true }),
  ] as unknown as DemoVNode[];
  return {
    id: 'components-checkbox',
    dir: 'components/checkbox',
    title: 'checkbox · 状态/提示/禁用',
    html: page({
      title: 'checkbox',
      css: [BASE_CSS, css('components/checkbox/appearance/look.css'), SCENE_CSS],
      body: `<main class="evidence"><h1>checkbox</h1>${items.map((v) => renderHtml(v)).join('')}</main>`,
    }),
    checks: [
      { name: '四个勾选态渲染', run: async ({ page: p }) => { await expectVisible(p, 'input[type="checkbox"]', 4); } },
      { name: '错误态有可访问描述', run: async ({ page: p }) => {
        const has = await p.locator('.checkbox__error').count();
        if (!has) throw new Error('错误态缺少提示文本');
      } },
      { name: '交互目标 ≥ 24×24', run: async ({ page: p }) => { await expectMinTargetSize(p, '.checkbox__control'); } },
    ],
  };
}
