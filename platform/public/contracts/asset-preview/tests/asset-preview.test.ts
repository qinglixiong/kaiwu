import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASSET_PREVIEW_SCHEMA_ID,
  assetPreviewUrl,
  validateAssetPreviewCatalog,
  type AssetPreviewCatalog,
} from '../src/index.ts';

const validCatalog: AssetPreviewCatalog = {
  schema: ASSET_PREVIEW_SCHEMA_ID,
  asset: 'demo-layout',
  version: '0.1.0',
  kind: 'layout',
  title: '演示布局',
  stories: [
    {
      id: 'overview',
      title: '概览',
      viewport: { width: 1440, height: 900, label: '桌面 1440×900' },
      themes: ['light', 'dark'],
      defaultTheme: 'light',
      props: { variant: 'overview' },
    },
  ],
};

test('合法资产预览描述通过校验', () => {
  assert.deepEqual(validateAssetPreviewCatalog(validCatalog), { ok: true, errors: [] });
});

test('非法描述逐项报错：schema、重复 story id、主题、视口', () => {
  const bad = {
    ...validCatalog,
    schema: 'kaiwu.asset-preview/0',
    stories: [
      { id: 'overview', title: 'A', viewport: { width: 0, height: 900 }, themes: ['light'] },
      { id: 'overview', title: '', viewport: { width: 100, height: 100 }, themes: ['light'] as const, defaultTheme: 'dark' as const },
    ],
  };
  const result = validateAssetPreviewCatalog(bad);
  assert.equal(result.ok, false);
  const text = result.errors.join('\n');
  assert.match(text, /schema/);
  assert.match(text, /id 重复/);
  assert.match(text, /title 不能为空/);
  assert.match(text, /viewport/);
  assert.match(text, /defaultTheme/);
});

test('预览路由统一拼装并编码参数', () => {
  assert.equal(assetPreviewUrl('console', 'overview', { theme: 'dark' }), '/assets/preview/console?story=overview&theme=dark');
  assert.equal(assetPreviewUrl('console'), '/assets/preview/console');
});