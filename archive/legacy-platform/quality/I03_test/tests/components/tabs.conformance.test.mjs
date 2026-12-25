// I03 组件一致性验收（tabs，S44 前置 · 标准组件基础补齐）
// 覆盖：清单 schema / 清单↔契约 / 声明式 API / A02·A03 交互行为（如适用） / 无障碍契约 / 视觉回归基线 / supported 能力预览覆盖。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '../../../../governance/J03_rules/门禁/lib/schema-lite.mjs';
import { Tabs, STANDARD_COMPONENTS } from '#a01';
import { createTabsController } from '#a02';
import { tabsReducer, tabsActions, resolveTabsTarget } from '#a03';
import { renderVNodeToString } from '#a08';
import { buildComponentSnapshot, baselineFileFor, skeletonRoot } from '../component-visual-snapshot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../..');
const a10 = path.join(skeleton, 'design-system/A10_design_system');
const manifestDir = path.join(a10, 'components/tabs/default');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = readJson(path.join(manifestDir, 'manifest.json'));
const schema = readJson(path.join(a10, 'registry/component-manifest.schema.json'));
const contracts = readJson(path.join(skeleton, 'app-shell/A01_view/contracts/components.json')).components;

/* 显式测试引用：R-CN-26 逐个核对（新增 supported 能力/预览必须同步补测试） */
const PREVIEW_IDS = [
  'base',
  'variant-underline',
  'variant-enclosed',
  'keyboard-arrow-left-right',
  'keyboard-home-end',
  'roving-tabindex',
  'tab-disabled',
  'slots-tab',
  'a11y-tablist',
  'a11y-tabpanel',
  'a11y-aria-controls',
];
const SUPPORTED_CAPABILITIES = [
  'base',
  'variant.underline',
  'variant.enclosed',
  'keyboard.arrow-left-right',
  'keyboard.home-end',
  'roving-tabindex',
  'tab.disabled',
  'slots.tab',
  'a11y.tablist',
  'a11y.tabpanel',
  'a11y.aria-controls',
];

function html(props, content) {
  return renderVNodeToString(Tabs(props, content));
}

test('清单 schema、维度↔能力矩阵、清单↔A01 契约一致', () => {
  assert.deepEqual(validate(manifest, schema), []);
  assert.equal(manifest.schema, 'a10/component-manifest@1');
  assert.equal(manifest.component, 'tabs');
  assert.equal(manifest.recipe, 'default');
  assert.equal(manifest.status, 'active');
  assert.equal(manifest.version, readJson(path.join(manifestDir, 'passport.json')).version);
  const contract = contracts['tabs'];
  assert.equal(contract.manifestRef, 'tabs/default');
  assert.equal(contract.apg, manifest.a11y.apg);
  assert.deepEqual([...contract.slots].sort(), [...manifest.slots].sort());
  assert.deepEqual([...contract.nameFrom].sort(), [...manifest.a11y.nameFrom].sort());
  for (const [field, prefix, attr] of [['variants', 'variant', 'data-variant'], ['tones', 'tone', 'data-tone'], ['sizes', 'size', 'data-size'], ['states', 'state', 'data-state']]) {
    if (manifest[field].length) assert.ok(contract.dataAttributes.includes(attr), `A01 契约应声明 ${attr}`);
  }
  const caps = manifest.capabilityMatrix;
  assert.deepEqual(manifest.previews.map((p) => p.id).sort(), [...PREVIEW_IDS].sort());
  assert.deepEqual(Object.entries(caps).filter(([, v]) => v === 'supported').map(([k]) => k).sort(), [...SUPPORTED_CAPABILITIES].sort());
  for (const [field, prefix] of [['variants', 'variant'], ['tones', 'tone'], ['sizes', 'size'], ['states', 'state']]) {
    for (const v of manifest[field]) assert.equal(caps[`${prefix}.${v}`], 'supported', `${field}=${v} 必须为 supported`);
  }
  for (const key of SUPPORTED_CAPABILITIES) {
    assert.ok(manifest.previews.some((x) => x.capability === key), `supported 能力 ${key} 缺清单预览`);
  }
  for (const token of manifest.tokens) assert.match(token, /^--[a-z0-9-]+$/);
  assert.equal(STANDARD_COMPONENTS['tabs'], Tabs);
});
test('声明式 API：变体/选中/漫游焦点/禁用页签与非法属性', () => {
  const tabs = [{ id: 't1', label: '概览', panel: '概览面板' }, { id: 't2', label: '配置', panel: '配置面板' }, { id: 't3', label: '日志', panel: '日志面板' }];
  const def = html({ tabs, label: '验收视图' });
  assert.match(def, /<div class="tabs" role="tablist" aria-label="验收视图" data-variant="underline">/);
  assert.match(def, /id="t1-tab" aria-selected="true" aria-controls="t1-panel" tabindex="0"/);
  assert.match(def, /id="t2-tab" aria-selected="false" aria-controls="t2-panel" tabindex="-1"/);
  assert.match(def, /<div class="tabs__panel" role="tabpanel" id="t1-panel" aria-labelledby="t1-tab"/);
  assert.match(html({ tabs, label: '视图', variant: 'enclosed' }), /data-variant="enclosed"/);
  assert.match(html({ tabs, label: '视图', value: 't2' }), /id="t2-tab" aria-selected="true"[^>]*tabindex="0"/);
  const dis = html({ tabs: [{ id: 'd1', label: '概览' }, { id: 'd2', label: '配置', disabled: true }], label: '视图' });
  assert.match(dis, / id="d2-tab"[^>]*disabled/);

  assert.throws(() => Tabs({ unknown: true }), /未登记属性/);
  assert.throws(() => Tabs({}), /非空数组/);
  assert.throws(() => Tabs({ tabs: [] }), /非空数组/);
  assert.throws(() => Tabs({ tabs, variant: 'pills' }), /不在标准取值内/);
});
test('A03 状态与 A02 控制器：选中/方向键/Home/End/跳过禁用/受控', () => {
  const tabs = [{ id: 't1', label: '概览' }, { id: 't2', label: '配置' }, { id: 't3', label: '日志' }];
  assert.equal(tabsReducer({ selectedId: 't1' }, tabsActions.select('t2')).selectedId, 't2');
  assert.equal(resolveTabsTarget(tabs, 't3', 'next'), 't1');
  const withDisabled = [{ id: 'd1', label: '概览' }, { id: 'd2', label: '配置', disabled: true }, { id: 'd3', label: '日志' }];
  assert.equal(resolveTabsTarget(withDisabled, 'd1', 'next'), 'd3');

  const changed = [];
  const ctrl = createTabsController({ tabs: withDisabled, onChange: (id) => changed.push(id) });
  assert.equal(ctrl.getState().selectedId, 'd1');
  assert.equal(ctrl.dispatch({ type: 'tab.select', id: 'd2' }), true);
  assert.equal(changed.length, 0);
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'ArrowRight' }), true);
  assert.deepEqual(changed, ['d3']);
  assert.equal(ctrl.getState().selectedId, 'd3');
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'Home' }), true);
  assert.equal(ctrl.getState().selectedId, 'd1');
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'End' }), true);
  assert.equal(ctrl.getState().selectedId, 'd3');
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'ArrowLeft' }), true);
  assert.equal(ctrl.getState().selectedId, 'd1');

  const ctrl2 = createTabsController({ tabs, value: 't1', onChange: (id) => changed.push(id) });
  ctrl2.dispatch({ type: 'tab.select', id: 't3' });
  assert.equal(changed.at(-1), 't3');
  assert.equal(ctrl2.getState().selectedId, 't1');
  ctrl.destroy();
  ctrl2.destroy();
});
test('每个预览由生产路径渲染，且与视觉回归基线逐字节一致', async () => {
  const { snapshot, text } = await buildComponentSnapshot(manifest.component);
  const baselineFile = baselineFileFor(manifest.component);
  const baseline = fs.readFileSync(baselineFile, 'utf8');
  assert.equal(
    text,
    baseline,
    '视觉回归基线不一致：确认结构/外观/清单改动是有意的后，运行 node quality/I03_test/tests/update-component-visual-baselines.mjs 更新基线并审阅 diff',
  );
  assert.equal(snapshot.schema, 'component-visual-baseline/1');
  assert.equal(snapshot.component, manifest.component);
  assert.deepEqual(Object.keys(snapshot.previews).sort(), [...PREVIEW_IDS].sort());
  for (const [id, item] of Object.entries(snapshot.previews)) {
    assert.ok(SUPPORTED_CAPABILITIES.includes(item.capability), `预览 ${id} 的 capability 必须为 supported`);
  }
  for (const p of manifest.previews) {
    assert.equal(snapshot.previews[p.id].capability, p.capability);
  }
});
test('无障碍契约与外观规则', () => {
  const a11y = manifest.a11y;
  assert.equal(a11y.apg, 'tabs');
  assert.deepEqual(a11y.nameFrom, ["aria-label"]);
  const kb = a11y.keyboard.join('\n');
  for (const word of ["Tab", "方向键", "roving tabindex", "aria-controls", "role=tabpanel"]) {
    assert.ok(kb.includes(word), `a11y.keyboard 应说明 ${word}`);
  }
  assert.match(a11y.contrast, /WCAG 2\.2 AA/);
  assert.match(a11y.contrast, /4\.5:1/);

  const lookCss = fs.readFileSync(path.join(manifestDir, 'look.css'), 'utf8');
  for (const needle of [":focus-visible", "data-variant=\"underline\"", "data-variant=\"enclosed\"", ".tabs__panel"]) {
    assert.ok(lookCss.includes(needle), `look.css 应实现 ${needle}`);
  }
  for (const token of manifest.tokens) {
    assert.ok(lookCss.includes(token), `look.css 应声明令牌 ${token}`);
  }
  const appearance = readJson(path.join(manifestDir, 'appearance.json'));
  assert.equal(appearance.component, manifest.component);
  assert.ok(appearance.states && appearance.states.default, 'appearance 应有默认态');
});
