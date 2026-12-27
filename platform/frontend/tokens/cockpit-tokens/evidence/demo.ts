import { page, read, css, BASE_CSS, expectVisible } from '../../../evidence/lib/kit.ts';
import type { AssetDemo } from '../../../evidence/lib/kit.ts';

/** 语义颜色令牌：色板只取这一层，组件皮肤不应直接读原始色阶 */
const SWATCHES = [
  'bg-base',
  'surface-panel',
  'surface-raised',
  'surface-sunken',
  'border-l1',
  'border-l2',
  'brand-fill',
  'state-success',
  'state-warning',
  'state-danger',
  'state-info',
  'label-primary',
];

export async function demo(): Promise<AssetDemo> {
  const swatch = (name: string): string =>
    `<figure class="swatch" data-token="--kw-s-color-${name}"><span class="chip" style="background:var(--kw-s-color-${name})"></span><figcaption>${name}</figcaption></figure>`;
  const themes = ['cockpit', 'cockpit-dark'];
  const block = (theme: string): string =>
    `<section class="board" data-board="${theme}" data-theme="${theme}"><h2>${theme}</h2><div class="grid">${SWATCHES.map(swatch).join('')}</div></section>`;
  return {
    id: 'tokens-cockpit-tokens',
    dir: 'tokens/cockpit-tokens',
    title: 'cockpit-tokens · 语义变量在明暗两套下均可解析',
    html: page({
      title: 'cockpit-tokens',
      css: [
        BASE_CSS,
        `.evidence{font-family:system-ui;padding:24px;display:grid;gap:24px}
         .board{padding:16px;border-radius:10px;background:var(--kw-s-color-bg-base);color:var(--kw-s-color-label-primary);border:1px solid var(--kw-s-color-border-l1)}
         .board h2{margin:0 0 12px;font-size:13px;color:var(--kw-s-color-label-secondary)}
         .grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
         .swatch{margin:0;display:grid;gap:6px;font-size:11px;color:var(--kw-s-color-label-tertiary)}
         .chip{display:block;height:44px;border-radius:8px;border:1px solid var(--kw-s-color-border-l1)}`,
      ],
      body: `<main class="evidence">${themes.map(block).join('')}</main>`,
    }),
    checks: [
      {
        name: '两套主题各渲染 12 个语义色块',
        run: async ({ page: p }) => {
          await expectVisible(p, '[data-board="cockpit"] .chip', SWATCHES.length);
          await expectVisible(p, '[data-board="cockpit-dark"] .chip', SWATCHES.length);
        },
      },
      {
        name: '每个色块都解析出真实颜色（无空值/无透明）',
        run: async ({ page: p }) => {
          const empties: string[] = await p.evaluate(() =>
            [...document.querySelectorAll('.chip')]
              .filter((n) => {
                const bg = getComputedStyle(n).backgroundColor;
                return !bg || bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent';
              })
              .map((n) => (n.parentElement as Element).getAttribute('data-token') ?? '?'),
          );
          if (empties.length) throw new Error(`以下令牌未解析出颜色：${empties.join('、')}`);
        },
      },
      {
        name: '明暗两套的页面底色确实不同（主题真的翻了）',
        run: async ({ page: p }) => {
          const [light, dark] = await p.evaluate(() =>
            ['cockpit', 'cockpit-dark'].map((t) => {
              const el = document.querySelector(`[data-board="${t}"]`) as Element;
              return getComputedStyle(el).backgroundColor;
            }),
          );
          if (!light || !dark) throw new Error('取不到两套主题的底色');
          if (light === dark) throw new Error(`明暗底色相同：${light}`);
        },
      },
      {
        name: '基础层样式文件都随资产一起可加载',
        run: async () => {
          for (const rel of ['appearance/tokens.css', 'appearance/base.css', 'appearance/texture.css']) {
            if (!read(`tokens/cockpit-tokens/${rel}`).trim()) throw new Error(`样式文件为空：${rel}`);
          }
          if (!css('tokens/cockpit-tokens/appearance/shell-geometry.generated.css').includes('--kw-c-')) {
            throw new Error('壳体几何令牌缺失 --kw-c-* 变量');
          }
        },
      },
    ],
  };
}
