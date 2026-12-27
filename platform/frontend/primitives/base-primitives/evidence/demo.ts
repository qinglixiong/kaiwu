import { page, css, BASE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo } from '../../../evidence/lib/kit.ts';

/** 面板 / 行容器 / 按钮三件原语：壳与业务页只许用这三样拼，不自己写几何 */
export async function demo(): Promise<AssetDemo> {
  const row = (label: string, extra = ''): string =>
    `<div class="kw-row" data-row><span class="kw-row-label">${label}</span><span class="spacer"></span><button class="kw-btn is-sm">操作</button></div>`;
  const body = `
    <main class="evidence">
      <section class="kw-panel" data-demo="panel">
        <h2>面板 .kw-panel</h2>
        <p>面板承接内容块，抬升卡片用 .kw-card。</p>
        <div class="rows">${['行容器 1', '行容器 2', '行容器 3'].map((t) => row(t)).join('')}</div>
      </section>
      <section class="kw-card" data-demo="card">
        <h3>卡片 .kw-card</h3>
        <div class="btns">
          <button class="kw-btn is-primary">主操作</button>
          <button class="kw-btn">默认</button>
          <button class="kw-btn is-ghost">弱操作</button>
          <button class="kw-btn is-danger">删除</button>
          <button class="kw-btn is-primary is-lg">大号</button>
          <button class="kw-btn is-sm" disabled>禁用</button>
        </div>
        <div class="kw-alert is-success" data-demo="alert">状态条 .kw-alert.is-success</div>
      </section>
    </main>`;
  return {
    id: 'primitives-base-primitives',
    dir: 'primitives/base-primitives',
    title: 'base-primitives · 面板/行容器/按钮三件原语',
    html: page({
      title: 'base-primitives',
      css: [
        BASE_CSS,
        css('tokens/cockpit-tokens/appearance/texture.css'),
        css('primitives/base-primitives/appearance/surface.css'),
        css('primitives/base-primitives/appearance/row.css'),
        css('primitives/base-primitives/appearance/button.css'),
        `.evidence{font-family:system-ui;padding:24px;display:grid;gap:16px;background:var(--kw-s-color-bg-base);color:var(--kw-s-color-label-primary)}
         .rows{display:grid}
         .spacer{flex:1}
         .btns{display:flex;gap:10px;flex-wrap:wrap;align-items:center}`,
      ],
      body,
    }),
    checks: [
      { name: '面板/卡片/行容器/按钮全部渲染', run: async ({ page: p }) => {
        await expectVisible(p, '[data-demo="panel"]');
        await expectVisible(p, '[data-demo="card"]');
        await expectVisible(p, '[data-row]', 3);
        await expectVisible(p, '[data-demo="card"] .kw-btn', 6);
      } },
      { name: '行容器高度由令牌决定且各行一致', run: async ({ page: p }) => {
        const heights: number[] = await p.evaluate(() => [...document.querySelectorAll('[data-row]')].map((n) => Math.round(n.getBoundingClientRect().height)));
        if (new Set(heights).size !== 1) throw new Error(`行高不一致：${heights.join(' / ')}`);
        if ((heights[0] ?? 0) < 24) throw new Error(`行高过小：${heights[0]}`);
      } },
      { name: '交互目标 ≥ 24×24（WCAG 2.2 AA）', run: async ({ page: p }) => {
        await expectMinTargetSize(p, '[data-demo="card"] .kw-btn:not([disabled]), [data-row] .kw-btn');
      } },
      { name: '按钮不吃浏览器默认外观（暗色下不得露白底）', run: async ({ page: p }) => {
        const offenders: string[] = await p.evaluate(() =>
          [...document.querySelectorAll('.kw-btn')]
            .filter((n) => {
              const bg = getComputedStyle(n).backgroundColor;
              // buttonface 在无头 Chrome 上是 rgb(239, 239, 239)；透明或品牌色都算通过
              return bg === 'rgb(239, 239, 239)' || bg === 'rgb(255, 255, 255)';
            })
            .map((n) => (n.textContent ?? '').trim()),
        );
        if (offenders.length) throw new Error(`按钮仍用 UA 默认底色：${offenders.join('、')}`);
      } },
    ],
  };
}
