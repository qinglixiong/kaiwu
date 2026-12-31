import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHELL_SLOT_IDS } from '../../shell-slots/src/index.ts';
import { TEMPLATE_PAGE_LAYOUTS } from '../../template-instance/src/index.ts';
import {
  PAGE_LAYOUT_DECLARATIONS,
  PAGE_LAYOUT_IDS,
  checkLayoutCompatibility,
  pageLayoutById,
  regionScroll,
  validateDeclaredPageLayouts,
  validatePageLayoutDeclaration,
  visibleRegions,
} from '../src/index.ts';

test('内置页面分区声明全部合规，且键与枚举一一对应', () => {
  assert.deepEqual(validateDeclaredPageLayouts(), { ok: true, errors: [] });
  assert.deepEqual(Object.keys(PAGE_LAYOUT_DECLARATIONS), [...PAGE_LAYOUT_IDS]);
});

test('布局不得借用外壳词汇：区名与语义槽位重名即失败', () => {
  const layout = pageLayoutById('single');
  const borrowed = { ...layout, regions: [{ ...layout.regions[0], id: 'main' }] };
  const result = validatePageLayoutDeclaration(borrowed);
  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some((error) => error.includes('与外壳语义槽位重名')),
    `应明确点名借用外壳词汇，实际：${result.errors.join('；')}`,
  );
});

test('滚动与插入点只能引用本布局声明的区', () => {
  const layout = pageLayoutById('single');
  const result = validatePageLayoutDeclaration({
    ...layout,
    scroll: { owner: 'region', regions: { detail: 'scroll' } },
    insertionPoints: [{ id: 'contextual-detail', region: 'detail', accepts: ['detail'] }],
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes('scroll.regions 引用了不存在的区「detail」')));
  assert.ok(result.errors.some((error) => error.includes('insertionPoints[0].region 必须是本布局声明过的区')));
});

test('整页滚时不得再声明逐区滚动', () => {
  const layout = pageLayoutById('single');
  const result = validatePageLayoutDeclaration({ ...layout, scroll: { owner: 'page', regions: { primary: 'scroll' } } });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes('scroll.owner=page 时不得声明逐区滚动')));
});

test('主从布局：平板与手机隐藏详情区，详情不再滚动', () => {
  const layout = pageLayoutById('split-detail');
  assert.deepEqual(visibleRegions(layout, 'tablet').map((region) => region.id), ['primary']);
  assert.equal(regionScroll(layout, 'detail', 'desktop'), 'scroll');
  assert.equal(regionScroll(layout, 'detail', 'tablet'), 'fixed');
  assert.equal(regionScroll(layout, 'primary', 'tablet'), 'scroll');
});

test('双栏布局：手机隐藏右栏，桌面两区各自滚动', () => {
  const layout = pageLayoutById('two-column');
  assert.deepEqual(visibleRegions(layout, 'mobile').map((region) => region.id), ['primary']);
  assert.equal(regionScroll(layout, 'secondary', 'desktop'), 'scroll');
});

test('外壳承载能力缺失即拒绝装配，不静默降级', () => {
  const layout = pageLayoutById('split-detail');
  const full = checkLayoutCompatibility(layout, { provided: ['second-column', 'independent-scrolling', 'floating-layer'] });
  assert.deepEqual(full, { ok: true, code: null, missing: [] });

  const narrow = checkLayoutCompatibility(layout, { provided: ['second-column'] });
  assert.equal(narrow.ok, false);
  assert.equal(narrow.code, 'incompatible-shell-layout');
  assert.deepEqual(narrow.missing, ['independent-scrolling', 'floating-layer']);
});

test('模板实例的页面分区维度与布局契约同源，不保留第二份枚举', () => {
  assert.deepEqual([...TEMPLATE_PAGE_LAYOUTS], [...PAGE_LAYOUT_IDS]);
});

test('页面分区契约不出现任何外壳槽位名', () => {
  const serialized = JSON.stringify(PAGE_LAYOUT_DECLARATIONS);
  const leaked = SHELL_SLOT_IDS.filter((slotId) => serialized.includes(slotId));
  assert.deepEqual(leaked, [], `布局声明不得出现外壳槽位名，实际出现：${leaked.join('、')}`);
});
