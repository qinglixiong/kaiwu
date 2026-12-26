import { page, renderHtml, read, css, BASE_CSS, SCENE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export function demo(): AssetDemo {
  const panel = (mode: 'light' | 'dark'): string => `<section class="panel" data-mode="${mode}" style="background:var(${'--panel-bg'});color:var(${'--panel-fg'});padding:24px;border-radius:8px"><h2>${mode} 主题</h2><p>正文示例：用于校验正文与背景的对比度是否达到 WCAG 2.2 AA。</p></section>`;
  const cssVars = `:root{--panel-bg:#ffffff;--panel-fg:#1f2328}[data-mode="dark"]{--panel-bg:#1f2328;--panel-fg:#f0f2f4}`;
  return {
    id: 'themes-standard-theme',
    dir: 'themes/standard-theme',
    title: 'standard-theme · 明暗主题对比度',
    html: page({
      title: 'standard-theme',
      css: [BASE_CSS, cssVars, '.evidence{padding:24px;font-family:system-ui;background:#f9fafb;display:grid;gap:16px}'],
      body: `<main class="evidence"><h1>standard-theme</h1>${panel('light')}${panel('dark')}</main>`,
    }),
    checks: [
      { name: '明暗两套正文对比度 ≥ 4.5:1', run: async ({ page: p }) => {
        const results = await p.evaluate(() => Array.from(document.querySelectorAll('.panel')).map((n) => {
          const style = getComputedStyle(n);
          const parse = (v: string) => v.match(/\d+(\.\d+)?/g)?.slice(0, 3).map(Number) ?? [0, 0, 0];
          const lum = (rgb: number[]) => {
            const c = rgb.map((x) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
            const [r = 0, g = 0, b = 0] = c;
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const fg = lum(parse(style.color));
          const bg = lum(parse(style.backgroundColor));
          return { mode: n.getAttribute('data-mode'), ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) };
        }));
        const bad = results.filter((r) => r.ratio < 4.5);
        if (bad.length) throw new Error('对比度不足：' + bad.map((b) => `${b.mode}=${b.ratio.toFixed(2)}`).join(', '));
      } },
    ],
  };
}
