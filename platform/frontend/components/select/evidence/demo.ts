import { page, renderHtml, read, css, BASE_CSS, SCENE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export async function demo(): Promise<AssetDemo> {
  const { Select } = await import('../src/component.ts');
  const items = [
    Select({ label: '租户', options: [{ value: 'a', label: '租户 A' }, { value: 'b', label: '租户 B' }], value: 'a' }),
    Select({ label: '禁用选择', options: [{ value: 'x', label: '不可用' }], disabled: true }),
  ] as unknown as DemoVNode[];
  return {
    id: 'components-select',
    dir: 'components/select',
    title: 'select · 折叠态/禁用态',
    html: page({
      title: 'select',
      css: [BASE_CSS, css('components/select/appearance/look.css'), SCENE_CSS],
      body: `<main class="evidence"><h1>select</h1>${items.map((v) => renderHtml(v)).join('')}</main>`,
    }),
    checks: [
      { name: '两个选择器渲染', run: async ({ page: p }) => { await expectVisible(p, '[role="combobox"], select', 2); } },
      { name: '交互目标 ≥ 24×24', run: async ({ page: p }) => { await expectMinTargetSize(p, '[role="combobox"], select'); } },
    ],
  };
}
