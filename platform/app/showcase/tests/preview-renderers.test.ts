/** 预览渲染框架登记守卫：一处登记、按名取表，保留位与未登记名字都抛错。 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PREVIEW_FRAMEWORK,
  PREVIEW_RENDERERS,
  availablePreviewFrameworks,
  previewFactoriesFor,
} from '../preview-renderers.ts';
import { REACT_PREVIEW_FACTORIES } from '../react/factories.ts';
import { RENDERERS } from '../../renderers/index.ts';
import { showcaseCatalogViews, renderShowcasePreview } from '../index.ts';
import { DEFAULT_FRONTEND_DIR } from '../index.ts';

test('预览框架：登记的名字都必须是 renderers/ 里已登记的渲染框架', () => {
  for (const framework of Object.keys(PREVIEW_RENDERERS)) {
    assert.ok(RENDERERS[framework], `预览框架 ${framework} 不在渲染器登记表里`);
  }
});

test('预览框架：React 可用且工厂表就是 React 一家，Vue 是保留位无工厂表', () => {
  assert.equal(PREVIEW_RENDERERS.react?.status, 'available');
  assert.equal(PREVIEW_RENDERERS.react?.factories, REACT_PREVIEW_FACTORIES);
  assert.equal(PREVIEW_RENDERERS.vue?.status, 'reserved');
  assert.equal(PREVIEW_RENDERERS.vue?.factories, null);
});

test('预览框架：按名取表，保留位与未登记名字都抛错', () => {
  assert.equal(previewFactoriesFor(), REACT_PREVIEW_FACTORIES);
  assert.throws(() => previewFactoriesFor('vue'), /尚未实现/);
  assert.throws(() => previewFactoriesFor('svelte'), /未登记/);
  assert.deepEqual(availablePreviewFrameworks(), ['react']);
  assert.equal(DEFAULT_PREVIEW_FRAMEWORK, 'react');
});

test('预览宿主：默认按 React 出目录，并显式按名可切换（保留位即失败）', () => {
  const views = showcaseCatalogViews(DEFAULT_FRONTEND_DIR);
  assert.ok(views.length > 0, '默认框架下应能扫到资产');
  assert.ok(views.every((view) => view.renderable), '默认框架下资产都应可渲染');
  assert.throws(() => showcaseCatalogViews(DEFAULT_FRONTEND_DIR, 'vue'), /尚未实现/);
  assert.throws(() => renderShowcasePreview('dialog', { view: null, theme: null, end: null }, DEFAULT_FRONTEND_DIR, 'svelte'), /未登记/);
});

test('外壳预览信封：html / body / #preview-root 高度链完整为 100%，外壳 height:100% 不会退化成内容高度', () => {
  // 两种实现各挑一个它承载的形态：形态资产化后，账由形态 id 记。
  for (const asset of ['header-tabs-sidebar-content-footer', 'header-content']) {
    const { html } = renderShowcasePreview(asset, { view: null, theme: 'light', end: 'desktop' }, DEFAULT_FRONTEND_DIR);
    assert.ok(html.includes('html, body, #preview-root { height: 100%; margin: 0; }'), `${asset} 预览信封必须让 #preview-root 继承 100% 高度`);
  }
});
