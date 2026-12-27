import { page, read, css, BASE_CSS, expectVisible } from '../../../evidence/lib/kit.ts';
import type { AssetDemo } from '../../../evidence/lib/kit.ts';

/** 主题只翻颜色与材质，几何/字体必须一模一样 —— 这里把两张牌摆在同一条基准上对比 */
export async function demo(): Promise<AssetDemo> {
  const panel = (theme: string): string =>
    `<section class="card" data-theme="${theme}" data-card="${theme}">
       <h2>${theme === 'cockpit' ? '浅色 cockpit' : '暗色 cockpit-dark'}</h2>
       <p class="lead">同一份结构与令牌，只换颜色。</p>
       <div class="row"><button class="kw-btn is-primary">主操作</button><button class="kw-btn">次操作</button><button class="kw-btn is-danger">删除</button></div>
       <table class="mini"><thead><tr><th>名称</th><th>状态</th></tr></thead><tbody>
         <tr><td>产品迭代看板</td><td class="ok">正常</td></tr>
         <tr><td>渠道结算</td><td class="warn">待复核</td></tr>
         <tr><td>权限审计</td><td class="bad">有风险</td></tr>
       </tbody></table>
     </section>`;
  return {
    id: 'themes-cockpit-theme',
    dir: 'themes/cockpit-theme',
    title: 'cockpit-theme · 明暗只翻颜色，几何与排版不动',
    html: page({
      title: 'cockpit-theme',
      css: [
        BASE_CSS,
        css('themes/cockpit-theme/appearance/theme.css'),
        css('primitives/base-primitives/appearance/button.css'),
        `.evidence{font-family:system-ui;padding:24px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;background:#e9edf2}
         .card{padding:20px;border-radius:12px;background:var(--kw-s-color-bg-base);color:var(--kw-s-color-label-primary);border:1px solid var(--kw-s-color-border-l1);display:grid;gap:12px;align-content:start}
         .card h2{margin:0;font-size:14px}
         .lead{margin:0;font-size:12px;color:var(--kw-s-color-label-secondary)}
         .row{display:flex;gap:10px;flex-wrap:wrap}
         .mini{width:100%;border-collapse:collapse;font-size:12px}
         .mini th,.mini td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--kw-s-color-border-l1)}
         .ok{color:var(--kw-s-color-state-success)}.warn{color:var(--kw-s-color-state-warning)}.bad{color:var(--kw-s-color-state-danger)}`,
      ],
      body: `<main class="evidence">${panel('cockpit')}${panel('cockpit-dark')}</main>`,
    }),
    checks: [
      { name: '两张主题卡都渲染出按钮与表格', run: async ({ page: p }) => { await expectVisible(p, '[data-card] .kw-btn', 6); await expectVisible(p, '[data-card] .mini tbody tr', 6); } },
      {
        name: '同一元素在两套主题下底色不同、几何一致',
        run: async ({ page: p }) => {
          const result: { light: string; dark: string; lightH: number; darkH: number } = await p.evaluate(() => {
            const a = document.querySelector('[data-card="cockpit"]') as Element;
            const b = document.querySelector('[data-card="cockpit-dark"]') as Element;
            return {
              light: getComputedStyle(a).backgroundColor,
              dark: getComputedStyle(b).backgroundColor,
              lightH: Math.round(a.getBoundingClientRect().height),
              darkH: Math.round(b.getBoundingClientRect().height),
            };
          });
          if (result.light === result.dark) throw new Error(`明暗底色相同：${result.light}`);
          if (Math.abs(result.lightH - result.darkH) > 2) throw new Error(`明暗卡片高度不一致：${result.lightH} vs ${result.darkH}`);
        },
      },
      {
        name: '正文与底色对比度 ≥ 4.5:1（WCAG 2.2 AA）',
        run: async ({ page: p }) => {
          const ratios: { theme: string; ratio: number }[] = await p.evaluate(() => {
            const parse = (value: string): number[] => (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
            const lum = ([r, g, b]: number[]): number => {
              const f = (c: number) => {
                const v = (c ?? 0) / 255;
                return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
              };
              return 0.2126 * f(r ?? 0) + 0.7152 * f(g ?? 0) + 0.0722 * f(b ?? 0);
            };
            return ['cockpit', 'cockpit-dark'].map((theme) => {
              const el = document.querySelector(`[data-card="${theme}"]`) as Element;
              const style = getComputedStyle(el);
              const [a, b] = [lum(parse(style.color)), lum(parse(style.backgroundColor))].sort((x, y) => y - x) as [number, number];
              return { theme, ratio: Number(((a + 0.05) / (b + 0.05)).toFixed(2)) };
            });
          });
          const bad = ratios.filter((r) => r.ratio < 4.5);
          if (bad.length) throw new Error(`对比度不足：${bad.map((r) => `${r.theme}=${r.ratio}`).join('、')}`);
        },
      },
      {
        name: '主题文件覆盖两个主题且不含自引用变量',
        run: async () => {
          const text = read('themes/cockpit-theme/appearance/theme.css');
          for (const selector of ["[data-theme='cockpit']", "[data-theme='cockpit-dark']"]) {
            if (!text.includes(selector)) throw new Error(`主题缺少选择器：${selector}`);
          }
          if (/(--[a-z0-9-]+)\s*:\s*var\(\1\)/.test(text)) throw new Error('主题里存在自引用变量');
        },
      },
    ],
  };
}
