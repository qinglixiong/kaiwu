import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHELL_SLOT_IDS } from '../../shell-slots/src/index.ts';
import { TEMPLATE_PAGE_LAYOUTS } from '../../template-instance/src/index.ts';
import {
  PAGE_LAYOUT_DECLARATIONS,
  PAGE_LAYOUT_IDS,
  checkLayoutCompatibility,
  checkShellLayoutAnswer,
  pageLayoutById,
  regionScroll,
  shellProvides,
  validateDeclaredPageLayouts,
  validatePageLayoutDeclaration,
  validateShellLayoutAnswer,
  visibleRegions,
} from '../src/index.ts';

const SHELLS = ['console', 'topnav'] as const;

function readShellFile(shell: string, file: string): unknown {
  return JSON.parse(readFileSync(new URL(`../../../../frontend/layouts/${shell}/appearance/${file}`, import.meta.url), 'utf8')) as unknown;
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
