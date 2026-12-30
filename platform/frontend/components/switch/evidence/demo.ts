import { page, renderHtml, css, BASE_CSS, SCENE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export async function demo(): Promise<AssetDemo> {
  const { Switch } = await import('../src/component.ts');
  const items = [
    Switch({ label: '自动发布' }),
    Switch({ label: '预览环境已开启', checked: true }),
    Switch({ label: '校验失败项', invalid: true, error: '需要先批准规划' }),
    Switch({ label: '禁用项', disabled: true }),
  ] as unknown as DemoVNode[];
  return {
    id: 'components-switch',
    dir: 'components/switch',
    title: 'switch · 状态/提示/禁用',
    html: page({
      title: 'switch',
      css: [BASE_CSS, css('components/switch/appearance/look.css'), SCENE_CSS],
      body: `<main class="evidence"><h1>switch</h1>${items.map((v) => renderHtml(v)).join('')}</main>`,
    }),
    checks: [
      { name: '四个开关态渲染', run: async ({ page: p }) => { await expectVisible(p, 'input[role="switch"]', 4); } },
      { name: '错误态有可访问描述', run: async ({ page: p }) => {
        const has = await p.locator('.switch__error').count();
        if (!has) throw new Error('错误态缺少提示文本');
      } },
      { name: '交互目标 ≥ 24×24', run: async ({ page: p }) => { await expectMinTargetSize(p, '.switch__control'); } },
    ],
  };
}
