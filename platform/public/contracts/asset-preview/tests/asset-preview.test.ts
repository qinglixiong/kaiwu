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

const multiEndCatalog: AssetPreviewCatalog = {
  schema: ASSET_PREVIEW_SCHEMA_ID,
  asset: 'console',
  version: '0.7.0',
  kind: 'layout',
  category: 'app-shell',
  title: '驾驶舱 Shell',
  ends: {
    desktop: { label: '桌面', width: 1440, height: 900 },
    tablet: { label: '平板', width: 1024, height: 768 },
    mobile: { label: '手机', width: 390, height: 844 },
  },
  stories: [
    { id: 'overview', title: '总览', defaultEnd: 'desktop', themes: ['light', 'dark'], defaultTheme: 'light' },
    { id: 'mobile-drawer', title: '手机抽屉', ends: ['mobile'], defaultEnd: 'mobile', themes: ['light', 'dark'] },
  ],
};

test('合法资产预览描述通过校验（旧式单端视口与多端 catalog.ends 均可）', () => {
  assert.deepEqual(validateAssetPreviewCatalog(validCatalog), { ok: true, errors: [] });
  assert.deepEqual(validateAssetPreviewCatalog(multiEndCatalog), { ok: true, errors: [] });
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

test('多端校验：拒绝未声明的端、与 viewport 混用、defaultEnd 越界', () => {
  const bad = {
    ...multiEndCatalog,
    ends: { desktop: { label: '桌面', width: 1440, height: 900 }, watch: { label: '手表', width: 200, height: 200 } },
    stories: [
      { id: 'mixed', title: '混用', viewport: { width: 100, height: 100 } },
      { id: 'bad-end', title: '越界端', ends: ['mobile'], defaultEnd: 'mobile' },
      { id: 'bad-default', title: '默认端越界', ends: ['desktop'], defaultEnd: 'mobile' },
    ],
  };
  const result = validateAssetPreviewCatalog(bad);
  assert.equal(result.ok, false);
  const text = result.errors.join('\n');
  assert.match(text, /ends\.watch 不是支持的端/);
  assert.match(text, /只能二选一/);
  assert.match(text, /引用了 catalog\.ends 未声明的端：mobile/);
  assert.match(text, /defaultEnd 必须包含在故事支持的端里/);
  const noSource = validateAssetPreviewCatalog({ ...validCatalog, stories: [{ id: 'bare', title: '裸故事' }] });
  assert.equal(noSource.ok, false);
  assert.match(noSource.errors.join('\n'), /必须提供 viewport 或通过 catalog\.ends 声明端/);
});

test('预览路由统一拼装并编码参数（含端与主题）', () => {
  assert.equal(assetPreviewUrl('console', 'overview', { theme: 'dark', end: 'mobile' }), '/assets/preview/console?story=overview&theme=dark&end=mobile');
  assert.equal(assetPreviewUrl('console', 'overview', { theme: 'dark' }), '/assets/preview/console?story=overview&theme=dark');
  assert.equal(assetPreviewUrl('console'), '/assets/preview/console');
});
