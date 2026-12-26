import { page, renderHtml, read, css, BASE_CSS, SCENE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export function demo(): AssetDemo {
  const names = ['--color-neutral-0', '--color-neutral-900', '--color-blue-500', '--color-blue-700', '--color-text-primary', '--motion-duration-fast'];
  const swatches = names.map((name) => `<figure class="sw"><div class="chip" style="background:var(${name});"></div><figcaption>${name}</figcaption></figure>`).join('');
  return {
    id: 'tokens-design-tokens',
    dir: 'tokens/design-tokens',
    title: 'design-tokens · 语义变量可在浏览器解析',
    html: page({
      title: 'design-tokens',
      css: [BASE_CSS, '.evidence{padding:24px;font-family:system-ui;background:#fff;color:#1f2328}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px}.chip{height:48px;border:1px solid #dcdfe5;border-radius:8px}figcaption{font-size:12px;color:#555e6d;margin-top:4px}'],
      body: `<main class="evidence"><h1>design-tokens</h1><section class="grid">${swatches}</section></main>`,
    }),
    checks: [
      { name: '六个语义变量解析为具体值', run: async ({ page: p }) => {
        const values = await p.evaluate((list) => {
          const style = getComputedStyle(document.documentElement);
          return list.map((name) => [name, style.getPropertyValue(name).trim()] as const);
        }, names);
        const empty = values.filter(([, value]) => !value);
        if (empty.length) throw new Error('未解析的 token：' + empty.map(([n]) => n).join(', '));
      } },
    ],
  };
}
