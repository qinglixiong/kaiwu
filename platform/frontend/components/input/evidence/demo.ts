import { page, renderHtml, read, css, BASE_CSS, SCENE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export async function demo(): Promise<AssetDemo> {
  const { Input } = await import('../src/component.ts');
  const items = [
    Input({ label: '邮箱', type: 'email', placeholder: 'you@example.com' }),
    Input({ label: '密码', type: 'password', value: 'secret-123' }),
    Input({ label: '工号', value: 'A-1024', error: '工号已存在' }),
    Input({ label: '禁用项', value: '只读展示', disabled: true }),
  ] as unknown as DemoVNode[];
  return {
    id: 'components-input',
    dir: 'components/input',
    title: 'input · 标签/错误/禁用',
    html: page({
      title: 'input',
      css: [BASE_CSS, css('components/input/appearance/look.css'), SCENE_CSS],
      body: `<main class="evidence"><h1>input</h1>${items.map((v) => renderHtml(v)).join('')}</main>`,
    }),
    checks: [
      { name: '四个输入态渲染', run: async ({ page: p }) => { await expectVisible(p, 'input', 4); } },
      { name: '错误态有可访问描述', run: async ({ page: p }) => {
        const described = await p.locator('input').evaluateAll((nodes) => nodes.filter((n) => {
          const el = n as HTMLInputElement;
          return Boolean(el.getAttribute('aria-describedby') || el.getAttribute('aria-invalid') === 'true');
        }).length);
        if (!described) throw new Error('错误态输入缺少 aria-invalid 或 aria-describedby');
      } },
      { name: '交互目标 ≥ 24×24', run: async ({ page: p }) => { await expectMinTargetSize(p, 'input'); } },
    ],
  };
}
