import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHELL_SLOT_IDS } from '../../shell-slots/src/index.ts';
import { TEMPLATE_PAGE_LAYOUTS } from '../../template-instance/src/index.ts';
import {
  PAGE_LAYOUT_IDS,
  checkLayoutCompatibility,
  checkPageLayoutUsage,
  checkShellLayoutAnswer,
  layoutTracks,
  regionScroll,
  shellProvides,
  validatePageLayoutDeclaration,
  validatePageLayoutUsage,
  validateShellLayoutAnswer,
  visibleRegions,
} from '../src/index.ts';
import type { PageLayoutDeclaration, PageLayoutId } from '../src/index.ts';
import { single } from '../../../../frontend/page-layouts/single/src/index.ts';
import { splitDetail } from '../../../../frontend/page-layouts/split-detail/src/index.ts';
import { twoColumn } from '../../../../frontend/page-layouts/two-column/src/index.ts';

/** 测试自用声明表：数据来自各布局资产，取用方式与搬迁前一致。 */
const PAGE_LAYOUT_DECLARATIONS: Readonly<Record<PageLayoutId, PageLayoutDeclaration>> = Object.freeze({
  single,
  'split-detail': splitDetail,
  'two-column': twoColumn,
});
const pageLayoutById = (id: PageLayoutId): PageLayoutDeclaration => PAGE_LAYOUT_DECLARATIONS[id];
const validateDeclaredPageLayouts = () => {
  const errors = PAGE_LAYOUT_IDS.flatMap((id) => validatePageLayoutDeclaration(PAGE_LAYOUT_DECLARATIONS[id]).errors);
  return { ok: errors.length === 0, errors };
};

const SHELLS = ['console', 'topnav'] as const;

// 外壳在 0.9 起分两层：形态声明在 shells/forms，实现在 shells/implementations/<id>。
function readShellFile(shell: string, file: string): unknown {
  return JSON.parse(readFileSync(new URL(`../../../../frontend/shells/implementations/${shell}/appearance/${file}`, import.meta.url), 'utf8')) as unknown;
}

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

test('两套外壳的承载答复都合规，且依据指向它自己真实声明的区域', () => {
  for (const shell of SHELLS) {
    const answer = readShellFile(shell, 'layout-answer.json');
    assert.deepEqual(validateShellLayoutAnswer(answer), { ok: true, errors: [] }, `${shell} 答复不合规`);
    const declaration = readShellFile(shell, 'capabilities.json') as { regions: readonly { id: string }[] };
    const regionIds = new Set(declaration.regions.map((region) => region.id));
    for (const item of (answer as { answers: readonly { basis: string }[] }).answers) {
      assert.ok(regionIds.has(item.basis), `${shell} 的答复依据「${item.basis}」不在该外壳区域声明中`);
    }
  }
});

test('两套外壳都能承载全部三套分区（真实答复驱动，不靠硬编码）', () => {
  for (const shell of SHELLS) {
    const answer = readShellFile(shell, 'layout-answer.json') as { schema: 'kaiwu.page-layout-answer/1'; shell: string; answers: readonly { requirement: 'second-column' | 'independent-scrolling' | 'floating-layer'; basis: string }[] };
    for (const id of PAGE_LAYOUT_IDS) {
      const result = checkShellLayoutAnswer({ ...answer, shell }, pageLayoutById(id));
      assert.deepEqual(result, { ok: true, code: null, missing: [] }, `${shell} × ${id} 应当可装配`);
    }
  }
});

test('外壳答不出浮层时，主从布局被拒绝且给出精确缺失', () => {
  const answer = {
    schema: 'kaiwu.page-layout-answer/1' as const,
    shell: 'narrow-test',
    answers: [{ requirement: 'second-column' as const, basis: 'content' }],
  };
  const result = checkShellLayoutAnswer(answer, pageLayoutById('split-detail'));
  assert.equal(result.ok, false);
  assert.equal(result.code, 'incompatible-shell-layout');
  assert.deepEqual(result.missing, ['independent-scrolling', 'floating-layer']);
  assert.deepEqual(shellProvides(answer), ['second-column']);
});

test('答复校验：未知要求、重复答复、非区域 id 依据都拒绝', () => {
  const base = { schema: 'kaiwu.page-layout-answer/1', shell: 'console' };
  const unknown = validateShellLayoutAnswer({ ...base, answers: [{ requirement: 'multi-window', basis: 'content' }] });
  assert.equal(unknown.ok, false);
  assert.ok(unknown.errors.some((error) => error.includes('未知承载要求')));

  const duplicated = validateShellLayoutAnswer({ ...base, answers: [{ requirement: 'second-column', basis: 'content' }, { requirement: 'second-column', basis: 'content' }] });
  assert.equal(duplicated.ok, false);
  assert.ok(duplicated.errors.some((error) => error.includes('重复答复')));

  const badBasis = validateShellLayoutAnswer({ ...base, answers: [{ requirement: 'second-column', basis: '左边那条' }] });
  assert.equal(badBasis.ok, false);
  assert.ok(badBasis.errors.some((error) => error.includes('basis 必须是外壳区域 id')));
});

test('页面用插入点说话：单栏接住内容与页级操作，主间接住上下文详情', () => {
  const single = pageLayoutById('single');
  assert.deepEqual(
    checkPageLayoutUsage({ schema: 'kaiwu.page-layout-usage/1', page: 'order-list', layout: 'single', insertions: [{ point: 'primary-content', kind: 'content' }, { point: 'page-actions', kind: 'actions' }] }, single),
    { ok: true, code: null, errors: [] },
  );

  const split = pageLayoutById('split-detail');
  assert.deepEqual(
    checkPageLayoutUsage({ schema: 'kaiwu.page-layout-usage/1', page: 'order-detail', layout: 'split-detail', insertions: [{ point: 'primary-content', kind: 'content' }, { point: 'contextual-detail', kind: 'detail' }] }, split),
    { ok: true, code: null, errors: [] },
  );
});

test('同一份页面声明换分区仍成立：声明里没有外壳名，也没有像素', () => {
  const usage = { schema: 'kaiwu.page-layout-usage/1' as const, page: 'order-detail', layout: 'split-detail' as const, insertions: [{ point: 'primary-content', kind: 'content' as const }] };
  for (const id of PAGE_LAYOUT_IDS) {
    const result = checkPageLayoutUsage({ ...usage, layout: id }, pageLayoutById(id));
    assert.equal(result.ok, true, `${id} 下页面声明应当成立：${result.errors.join('；')}`);
  }
});

test('插入点不存在、形态不被接受、缺内容形态三种拒绝各有稳定诊断码', () => {
  const single = pageLayoutById('single');

  const unknown = checkPageLayoutUsage({ schema: 'kaiwu.page-layout-usage/1', page: 'order-list', layout: 'single', insertions: [{ point: 'contextual-detail', kind: 'content' }] }, single);
  assert.equal(unknown.code, 'unknown-insertion-point');
  assert.ok(unknown.errors.some((error) => error.includes('不在分区「single」提供的插入点内')));

  const rejected = checkPageLayoutUsage({ schema: 'kaiwu.page-layout-usage/1', page: 'order-list', layout: 'single', insertions: [{ point: 'page-actions', kind: 'content' }] }, single);
  assert.equal(rejected.code, 'unaccepted-content-kind');
  assert.ok(rejected.errors.some((error) => error.includes('不接受内容形态「content」')));

  const noContent = checkPageLayoutUsage({ schema: 'kaiwu.page-layout-usage/1', page: 'order-list', layout: 'single', insertions: [{ point: 'page-actions', kind: 'actions' }] }, single);
  assert.equal(noContent.code, 'missing-content-insertion');
});

test('页面使用声明自检：未知分区、重复插入点、未知形态都拒绝', () => {
  assert.equal(validatePageLayoutUsage({ schema: 'kaiwu.page-layout-usage/1', page: 'order-list', layout: 'masonry', insertions: [{ point: 'primary-content', kind: 'content' }] }).ok, false);
  const duplicated = validatePageLayoutUsage({ schema: 'kaiwu.page-layout-usage/1', page: 'order-list', layout: 'single', insertions: [{ point: 'primary-content', kind: 'content' }, { point: 'primary-content', kind: 'content' }] });
  assert.ok(duplicated.errors.some((error) => error.includes('重复声明')));
  const badKind = validatePageLayoutUsage({ schema: 'kaiwu.page-layout-usage/1', page: 'order-list', layout: 'single', insertions: [{ point: 'primary-content', kind: 'video' }] });
  assert.ok(badKind.errors.some((error) => error.includes('不在平台内容形态内')));
});

test('列轨道投影：单栏一条、主从 2fr/1fr、双栏等分，断点下退出的区进 hidden', () => {
  assert.equal(layoutTracks(pageLayoutById('single')).columns, 'minmax(0, 1fr)');
  assert.equal(layoutTracks(pageLayoutById('split-detail')).columns, 'minmax(0, 2fr) minmax(0, 1fr)');
  assert.equal(layoutTracks(pageLayoutById('two-column')).columns, 'minmax(0, 1fr) minmax(0, 1fr)');

  const tablet = layoutTracks(pageLayoutById('split-detail'), 'tablet');
  assert.equal(tablet.columns, 'minmax(0, 1fr)');
  assert.deepEqual(tablet.hidden, ['detail']);
  assert.deepEqual(tablet.regions.map((region) => region.id), ['primary']);
});

test('列轨道投影逐区落滚动：整页滚时每区都是 scroll，逐区滚时按声明', () => {
  assert.deepEqual(layoutTracks(pageLayoutById('single')).regions.map((region) => region.scroll), ['scroll']);
  assert.deepEqual(layoutTracks(pageLayoutById('two-column')).regions.map((region) => region.scroll), ['scroll', 'scroll']);
  assert.deepEqual(layoutTracks(pageLayoutById('split-detail'), 'mobile').regions.map((region) => region.scroll), ['scroll']);
});
