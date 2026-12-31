import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAppContext } from '../../app/context.ts';
import { renderShowcasePreview, showcaseCatalogViews } from '../../app/showcase/index.ts';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderOverview } from '../../app/showcase/react/overview.ts';
import { createAppServer } from '../../app/hosts/node-http/server.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.join(HERE, '../../frontend');

test('列表页模板：预览宿主按 §7.2 渲染页头/工具条/集合区/底条与必备状态', () => {
  const views = showcaseCatalogViews(FRONTEND);
  const template = views.find((item) => item.asset === 'template-list');
  assert.ok(template, '体验中心应自动发现 template-list');
  assert.equal(template.renderable, true);
  assert.equal(template.category, 'page-template');
  assert.deepEqual(template.stories.map((story) => story.id), ['normal', 'states']);

  const normal = renderShowcasePreview('template-list', { story: 'normal', theme: 'light', end: 'desktop' }, FRONTEND);
  assert.equal(normal.status, 200);
  assert.ok(normal.html.includes('data-template="list"'));
  assert.ok(normal.html.includes('data-state="normal"'));
  for (const region of ['page-header', 'toolbar', 'collection', 'footer']) {
    assert.ok(normal.html.includes(`data-region="${region}"`), '标准列表页缺少区域：' + region);
  }
  assert.ok(normal.html.includes('href="/assets/template-list.css"'), '模板样式应走统一资产路由');
  assert.ok(normal.html.includes('class="button'), '集合区与工具条应注入真实组件');

  const states = renderShowcasePreview('template-list', { story: 'states', theme: 'dark', end: 'desktop' }, FRONTEND);
  assert.equal(states.status, 200);
  for (const state of ['loading', 'empty', 'no-results', 'error', 'batch']) {
    assert.ok(states.html.includes(`data-state="${state}"`), '状态对照缺少：' + state);
  }
  assert.ok(states.html.includes('role="alert"'), '错误状态应以警示语义播报');
  assert.ok(states.html.includes('data-state-view="loading"'));

  const mobile = renderShowcasePreview('template-list', { story: 'normal', theme: 'light', end: 'mobile' }, FRONTEND);
  assert.equal(mobile.status, 200);
  assert.ok(mobile.html.includes('data-template="list"'));
});

test('列表页模板：资产总览投影读取声明（区域/状态/多端/缺口）且待建只剩余 4 类', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-template-list-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const items = ctx.projection.pageTemplates;
    assert.equal(items.length, 1);
    const template = items[0]!;
    assert.equal(template.id, 'template-list');
    assert.equal(template.type, 'list');
    assert.equal(template.title, '列表页模板');
    assert.deepEqual(template.regions.map((region) => region.id), ['page-header', 'toolbar', 'collection', 'footer']);
    assert.deepEqual(template.states, ['normal', 'loading', 'empty', 'no-results', 'error', 'batch', 'row-actions']);
    assert.equal(template.responsive.length, 3);
    assert.equal(template.gaps.length, 2);
    assert.equal(template.previews.length, 2);

    const overview = renderToStaticMarkup(renderOverview(ctx.projection, showcaseCatalogViews(FRONTEND), { facet: 'page-template' }));
    assert.ok(overview.includes('1 个已建 · 4 类待建'), '列表页已建后待建应为 4 类');
    assert.ok(overview.includes('data-ov-item="template-list"'));
    assert.ok(overview.includes('href="/assets/catalog/?asset=template-list&amp;story=normal"'));
    assert.equal(overview.includes('data-ov-item="列表页"'), false, '已建类型不应再出现在待建行');

    const handle = createAppServer({ workspace: path.join(dir, 'no-ws'), port: 0 });
    await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
    const address = handle.server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    try {
      const page = await (await fetch(base + '/api/page?route=assets.catalog&asset=template-list&story=normal&ends=desktop')).json() as { html: string };
      assert.ok(page.html.includes('data-aw-frame="desktop"'));
      assert.ok(page.html.includes('src="/assets/preview/template-list?story=normal&amp;theme=light&amp;end=desktop"'));
      const preview = await fetch(base + '/assets/preview/template-list?story=normal&theme=light&end=desktop');
      assert.equal(preview.status, 200);
      assert.ok((await preview.text()).includes('data-template="list"'));
      const css = await fetch(base + '/assets/template-list.css');
      assert.equal(css.status, 200);
      assert.match(css.headers.get('content-type') ?? '', /text\/css/);
    } finally {
      await new Promise<void>((resolve) => { handle.server.close(() => resolve()); handle.server.closeAllConnections(); });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
