import { page, renderHtml, read, css, BASE_CSS, SCENE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';

export async function demo(): Promise<AssetDemo> {
  const shell = await import('../src/shell.ts');
  const geometry = await import('../src/geometry.ts');
  const regions = geometry.REGIONS as readonly string[];
  const template = shell.gridTemplate({});
  const body = regions.map((region: string) => `<section class="region" data-region="${region}">${region}</section>`).join('');
  return {
    id: 'layouts-console',
    dir: 'layouts/console',
    title: 'console · 五区布局与窄屏抽屉',
    html: page({
      title: 'console',
      css: [
        BASE_CSS,
        css('layouts/console/appearance/shell.css'),
        `.evidence{font-family:system-ui;background:#f4f6f9;color:#1f2328;min-height:100vh}
         .shell{display:grid;gap:8px;padding:8px;min-height:100vh;grid-template-columns:${template.columns};grid-template-rows:${template.rows};grid-template-areas:${template.areas}}
         .region{border:1px dashed #b8c0cc;border-radius:8px;padding:8px;background:#fff;font-size:12px;color:#3d4652}
         ${regions.map((region) => `.region[data-region="${region}"]{grid-area:${region}}`).join('')}`,
      ],
      body: `<main class="evidence"><div class="shell">${body}</div></main>`,
    }),
    checks: [
      { name: '五个区域全部渲染且可见', run: async ({ page: p }) => { await expectVisible(p, '.region', 5); } },
      { name: '计算后布局模板含五个区域名', run: async ({ page: p }) => {
        const areas: string = await p.evaluate(() => getComputedStyle(document.querySelector('.shell') as Element).gridTemplateAreas);
        for (const region of regions) if (!areas.includes(`"${region}`) && !areas.includes(` ${region}`) && !areas.includes(`"${region}"`)) throw new Error(`计算布局缺少区域：${region}（${areas}）`);
      } },
    ],
  };
}
