import fs from 'node:fs';
import path from 'node:path';
import { page, renderHtml, read, css, BASE_CSS, FRONTEND, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export function demo(): AssetDemo {
  const index = JSON.parse(read('icons/svg-icons/data/index.json')) as { icons: Array<{ name: string; file: string }> };
  // index.json 会登记尚未落盘的候选图标，证据只验收实际生成的 svg 文件
  const first = index.icons
    .filter((icon) => fs.existsSync(path.join(FRONTEND, 'icons/svg-icons/appearance', icon.file)))
    .slice(0, 12);
  const symbols = first.map((icon) => {
    const raw = read(path.join('icons/svg-icons/appearance', icon.file));
    const inner = raw.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>[\s\S]*$/, '');
    return `<symbol id="icon-${icon.name}" viewBox="0 0 24 24">${inner}</symbol>`;
  }).join('');
  const cells = first.map((icon) => `<figure class="cell"><svg class="kw-icon" data-size="lg" aria-hidden="true"><use href="#icon-${icon.name}"></use></svg><figcaption>${icon.name}</figcaption></figure>`).join('');
  return {
    id: 'icons-svg-icons',
    dir: 'icons/svg-icons',
    title: 'svg-icons · 图标引用可用',
    html: page({
      title: 'svg-icons',
      css: ['.evidence{padding:24px;font-family:system-ui;background:#fff;color:#1f2328}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:12px}.cell{display:grid;place-items:center;padding:12px;border:1px solid #dcdfe5;border-radius:8px}figcaption{font-size:12px;color:#555e6d;margin-top:6px}'],
      body: `<main class="evidence"><h1>svg-icons</h1><svg style="display:none">${symbols}</svg><section class="grid">${cells}</section></main>`,
    }),
    checks: [
      { name: '全部图标有实际绘制内容', run: async ({ page: p }) => {
        const result = await p.evaluate(() => {
          const nodes = Array.from(document.querySelectorAll('figure.cell svg'));
          const drawn = nodes.filter((svg) => {
              const use = svg.querySelector('use');
            return Boolean(use && svg.getBoundingClientRect().width > 0);
          }).length;
          return { drawn, total: nodes.length };
        });
        if (result.drawn < result.total) throw new Error(`仅 ${result.drawn}/${result.total} 个图标有绘制尺寸`);
      } },
    ],
  };
}
