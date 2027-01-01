import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_APP_RENDERER } from '../../../app/renderers/index.ts';
import { loadAppContext } from '../../../app/context.ts';
import { assetsCatalog } from '../page.ts';
import { assetNavigation } from '../index.ts';
import { resolveRuntimeConfigSelection } from '../models-view.ts';
import { DEFAULT_BASELINE_CONFIG, buildPreviewCatalog } from '../models-switch-preview.ts';
import { resolveTargetConfig } from '../../../public/contracts/model-system/src/index.ts';

/**
 * 整页 HTML：运行与配置现在是双栏（左配置、右预览），页面被投影成两半。
 * 断言「画布在不在」「有没有内联样式」这类整页事实时必须两半合起来看。
 */
async function renderCanvas(ctx: Parameters<typeof assetsCatalog.load>[0], params: Record<string, string>) {
  const data = await assetsCatalog.load(ctx, params);
  const main = await DEFAULT_APP_RENDERER.render(assetsCatalog.view(data));
  const detail = assetsCatalog.insertionContent?.(data)['secondary-content'];
  const rest = detail === undefined ? '' : await DEFAULT_APP_RENDERER.render(detail as never);
  return { data, html: `${main}${rest}` };
}

function tabButtonTag(html: string, value: string): string {
  return html.match(new RegExp(`<button[^>]*data-kw-tabs-value="${value}"[^>]*>`))?.[0] ?? '';
}

test('运行与配置画布：只组合平台标准行容器与组件资产，零内联装饰样式与说明书文案', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-rcfg-clean-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const { data, html } = await renderCanvas(ctx, { view: 'models' });
    assert.equal(data.title, '资产中心 · 运行与配置');
    assert.ok(html.includes('data-rcfg-root'));
    assert.ok(html.includes('data-rcfg-controls'));
    assert.ok(html.includes('kw-inline'), '控制条消费平台标准行内容器 kw-inline');
    assert.ok(html.includes('kw-row kw-tabs'), '选择行必须消费标准 Tabs 资产的 kw-row 行容器');
    assert.ok(html.includes('aw-ov-stage'));
    assert.ok(html.includes('aw-ov-canvas'));
    assert.ok(html.includes('data-rcfg-copy-slot'));
    assert.ok(html.includes('data-rcfg-data'));

    // 零手写内联样式：SSR 输出里不允许出现任何 style="..." 装饰覆盖
    assert.ok(!/\sstyle="/.test(html), '运行与配置视图不应包含任何内联 style 属性');
    // 零说明书式段落文案
    for (const noise of ['这个规范管什么', '什么时候用：', '上游使用方', '页面试算起点基准', '复制当前规范的 AI 简报']) {
      assert.ok(!html.includes(noise), `不应出现冗余说明文案：${noise}`);
    }

    const items = assetNavigation(ctx)[0]!.items.find((n) => n.id === 'nav.assets')?.children ?? [];
    const nav = items.find((n) => n.id === 'assets.models');
    assert.ok(nav && nav.labelKey === '运行与配置');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('运行与配置画布：URL 驱动真实活样例预览（形态、框架、存储、明暗、端）并生成对应简报', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-rcfg-params-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const sel = resolveRuntimeConfigSelection(ctx.showcase, ctx.modelRealizations ?? [], {
      mShell: 'topnav', cfgFw: 'vue', cfgStore: 'sqlite-store', cfgMode: 'ssr', theme: 'dark', ends: 'mobile',
    });
    assert.ok(sel);
    assert.equal(sel.shellId, 'topnav');
    assert.equal(sel.target.framework, 'vue');
    assert.equal(sel.target.storage, 'sqlite-store');
    assert.equal(sel.theme, 'dark');
    assert.ok(sel.story.ends.some((e) => e.id === sel.end.id));
    assert.ok(sel.frameSrc.includes('theme=dark'));
    assert.equal(sel.fallbackApplied, false);
    assert.ok(sel.briefMarkdown.includes('framework: vue'));
    assert.ok(sel.briefMarkdown.includes('storage: sqlite-store'));
    assert.ok(sel.briefMarkdown.includes('组合预检：已通过'));

    const { html } = await renderCanvas(ctx, { view: 'models', mShell: 'topnav', cfgFw: 'vue', theme: 'dark', ends: 'mobile' });
    assert.ok(tabButtonTag(html, 'topnav').includes('aria-selected="true"'));
    assert.ok(tabButtonTag(html, 'vue').includes('aria-selected="true"'));
    assert.ok(tabButtonTag(html, 'dark').includes('aria-selected="true"'));
    assert.ok(html.includes('data-aw-w="') && html.includes('data-aw-h="'));
    assert.ok(html.includes('data-rcfg-end="mobile"'), '移动端预览携带端标识供画布按比例画板展示');

    const listCanvas = resolveRuntimeConfigSelection(ctx.showcase, ctx.modelRealizations ?? [], { mShell: 'template-list' });
    assert.ok(listCanvas && listCanvas.shellId === 'template-list');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('运行与配置画布：预留位与非法组合绝不静默选中——前端预检拦截契约与 URL 回落一致', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-rcfg-reserved-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const catalog = buildPreviewCatalog(ctx.modelRealizations ?? []);

    // 1. 与 Host 相同预检函数：预留部署位必须返回 REALIZATION_RESERVED
    const blocked = resolveTargetConfig({ ...DEFAULT_BASELINE_CONFIG, deployTarget: 'node-host' }, catalog);
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.equal(blocked.issues[0]?.code, 'REALIZATION_RESERVED');

    // 2. URL 直接传入预留参数：不假装选中，稳定回落合法基准并标记回落
    const sel = resolveRuntimeConfigSelection(ctx.showcase, ctx.modelRealizations ?? [], { cfgDeploy: 'node-host', cfgFw: 'vue', mShell: 'not-exist' });
    assert.ok(sel);
    assert.equal(sel.fallbackApplied, true);
    assert.notEqual(sel.target.deployTarget, 'node-host');
    assert.equal(sel.shellId, 'console');
    assert.equal(sel.target.framework, DEFAULT_BASELINE_CONFIG.framework);

    const { html } = await renderCanvas(ctx, { view: 'models', cfgDeploy: 'node-host' });
    assert.ok(html.includes('data-rcfg-fallback="true"'));
    assert.ok(tabButtonTag(html, 'node-host').includes('aria-selected="false"'));
    assert.ok(tabButtonTag(html, DEFAULT_BASELINE_CONFIG.deployTarget ?? 'cloudflare').includes('aria-selected="true"'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('双栏各落一半：左栏配置、右栏活预览，页面主体只出现一次', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-rcfg-split-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const data = await assetsCatalog.load(ctx, { view: 'models' });
    const mainHtml = await DEFAULT_APP_RENDERER.render(assetsCatalog.view(data));
    const detailHtml = await DEFAULT_APP_RENDERER.render(assetsCatalog.insertionContent?.(data)['secondary-content'] as never);

    assert.ok(mainHtml.includes('data-rcfg-part="controls"') && mainHtml.includes('data-rcfg-controls'), '左栏缺配置行');
    assert.ok(!mainHtml.includes('data-rcfg-iframe'), '左栏不该再塞预览画布');
    assert.ok(detailHtml.includes('data-rcfg-part="preview"') && detailHtml.includes('data-rcfg-iframe'), '右栏缺活预览');
    assert.ok(!detailHtml.includes('data-rcfg-controls'), '右栏不该重复配置行');

    // 请求脚本只跟左栏走一份，避免两栏各带一份互相覆盖。
    assert.ok(mainHtml.includes('data-rcfg-data'), '配置半边要带客户端脚本');
    assert.ok(!detailHtml.includes('data-rcfg-data'), '预览半边不该再塞一份脚本');

    assert.equal(data.kind, 'models');
    assert.deepEqual(
      assetsCatalog.insertionsOf?.(data)?.map((item) => `${item.point}:${item.kind}`),
      ['primary-content:content', 'secondary-content:content'],
    );
    assert.equal(assetsCatalog.layoutOf?.(data), 'two-column');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
