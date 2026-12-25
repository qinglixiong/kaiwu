// I03 组件一致性验收（select，S44 前置 · 标准组件基础补齐）
// 覆盖：清单 schema / 清单↔契约 / 声明式 API / A02·A03 交互行为（如适用） / 无障碍契约 / 视觉回归基线 / supported 能力预览覆盖。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '../../../../governance/J03_rules/门禁/lib/schema-lite.mjs';
import { Select, STANDARD_COMPONENTS } from '#a01';
import { createSelectController } from '#a02';
import { initialSelectState, selectReducer, selectActions, moveSelectActive } from '#a03';
import { renderVNodeToString } from '#a08';
import { buildComponentSnapshot, baselineFileFor, skeletonRoot } from '../component-visual-snapshot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../..');
const a10 = path.join(skeleton, 'design-system/A10_design_system');
const manifestDir = path.join(a10, 'components/select/default');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = readJson(path.join(manifestDir, 'manifest.json'));
const schema = readJson(path.join(a10, 'registry/component-manifest.schema.json'));
const contracts = readJson(path.join(skeleton, 'app-shell/A01_view/contracts/components.json')).components;

/* 显式测试引用：R-CN-26 逐个核对（新增 supported 能力/预览必须同步补测试） */
const PREVIEW_IDS = [
  'base',
  'size-sm',
  'size-md',
  'size-lg',
  'state-default',
  'state-open',
  'state-disabled',
  'state-invalid',
  'keyboard-arrow-keys',
  'keyboard-escape-close',
  'keyboard-enter-select',
  'a11y-combobox-aria',
  'a11y-listbox-option',
  'slots-label',
  'slots-menu',
];
const SUPPORTED_CAPABILITIES = [
  'base',
  'size.sm',
  'size.md',
  'size.lg',
  'state.default',
  'state.open',
  'state.disabled',
  'state.invalid',
  'keyboard.arrow-keys',
  'keyboard.escape-close',
  'keyboard.enter-select',
  'a11y.combobox-aria',
  'a11y.listbox-option',
  'slots.label',
  'slots.menu',
];

function html(props, content) {
  return renderVNodeToString(Select(props, content));
}

test('清单 schema、维度↔能力矩阵、清单↔A01 契约一致', () => {
  assert.deepEqual(validate(manifest, schema), []);
  assert.equal(manifest.schema, 'a10/component-manifest@1');
  assert.equal(manifest.component, 'select');
  assert.equal(manifest.recipe, 'default');
  assert.equal(manifest.status, 'active');
  assert.equal(manifest.version, readJson(path.join(manifestDir, 'passport.json')).version);
  const contract = contracts['select'];
  assert.equal(contract.manifestRef, 'select/default');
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
  assert.equal(STANDARD_COMPONENTS['select'], Select);
});
test('声明式 API：默认/尺寸/展开/禁用/校验失败与非法属性', () => {
  const options = [{ value: 'a', label: '启用' }, { value: 'b', label: '停用' }, { value: 'c', label: '归档', disabled: true }];
  const def = html({ id: 'sel-state', label: '状态', options, value: 'a' });
  assert.match(def, /<div class="select" data-size="md" data-state="default" data-open="false" data-invalid="false">/);
  assert.match(def, /<label class="select__label" for="sel-state">状态<\/label>/);
  assert.match(def, /class="select__field"[^>]*role="combobox"/);
  assert.match(def, /aria-haspopup="listbox"/);
  assert.match(def, /aria-expanded="false"/);
  assert.match(def, /aria-selected="true"[^>]*>启用</);
  for (const s of manifest.sizes) assert.match(html({ label: '状态', options, size: s }), new RegExp(`data-size="${s}"`));

  const open = html({ label: '状态', options, value: 'a', open: true });
  assert.match(open, /data-state="open"/);
  assert.match(open, /data-open="true"/);
  assert.match(open, /aria-expanded="true"/);
  assert.match(open, /role="listbox"/);
  assert.match(open, /role="option"/);
  const dis = html({ label: '状态', options, disabled: true });
  assert.match(dis, /data-state="disabled"/);
  assert.match(dis, / disabled/);
  const err = html({ label: '状态', options, invalid: true });
  assert.match(err, /data-state="invalid"/);
  assert.match(err, /aria-invalid="true"/);
  assert.match(html({ 'aria-label': '状态', options, placeholder: '请选择' }), /请选择/);

  assert.throws(() => Select({ unknown: true }), /未登记属性/);
  assert.throws(() => Select({}), /options/);
  assert.throws(() => Select({ options: [] }), /options/);
  assert.throws(() => Select({ options, size: 'xl' }), /不在标准取值内/);
  assert.throws(() => Select({ options, onChange: 'x' }), /必须是函数/);
});
test('A03 状态与 A02 控制器：展开/方向键/Enter 选中/Escape/受控', () => {
  const options = [{ value: 'a', label: '启用' }, { value: 'b', label: '停用' }, { value: 'c', label: '归档', disabled: true }];
  assert.equal(selectReducer(initialSelectState, selectActions.opened(true)).open, true);
  assert.equal(selectReducer({ open: true, activeIndex: 0 }, selectActions.close()).activeIndex, -1);
  assert.equal(moveSelectActive(options, 0, 1), 1);
  assert.equal(moveSelectActive(options, 1, 1), 0);

  const picked = [];
  const opens = [];
  const ctrl = createSelectController({ options, onChange: (v) => picked.push(v), onOpenChange: (o) => opens.push(o) });
  assert.equal(ctrl.getState().open, false);
  assert.equal(ctrl.dispatch({ type: 'toggle' }), true);
  assert.equal(ctrl.getState().open, true);
  assert.equal(opens.at(-1), true);
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'ArrowDown' }), true);
  assert.equal(ctrl.getState().activeIndex, 0);
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'ArrowDown' }), true);
  assert.equal(ctrl.getState().activeIndex, 1);
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'Enter' }), true);
  assert.deepEqual(picked, ['b']);
  assert.equal(ctrl.getState().open, false);
  assert.equal(opens.at(-1), false);
  ctrl.dispatch({ type: 'open' });
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'Escape' }), true);
  assert.equal(ctrl.getState().open, false);

  const controlledOpen = [];
  const ctrl2 = createSelectController({ options, open: false, onOpenChange: (o) => controlledOpen.push(o) });
  ctrl2.dispatch({ type: 'toggle' });
  assert.deepEqual(controlledOpen, [true]);
  assert.equal(ctrl2.getState().open, false);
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
  assert.equal(a11y.apg, 'combobox');
  assert.deepEqual(a11y.nameFrom, ["label"]);
  const kb = a11y.keyboard.join('\n');
  for (const word of ["Tab", "ArrowDown", "Enter", "Escape", "方向键", "禁用项"]) {
    assert.ok(kb.includes(word), `a11y.keyboard 应说明 ${word}`);
  }
  assert.match(a11y.contrast, /WCAG 2\.2 AA/);
  assert.match(a11y.contrast, /4\.5:1/);

  const lookCss = fs.readFileSync(path.join(manifestDir, 'look.css'), 'utf8');
  for (const needle of [":focus-visible", ":disabled", "data-invalid=\"true\"", "aria-selected=\"true\""]) {
    assert.ok(lookCss.includes(needle), `look.css 应实现 ${needle}`);
  }
  for (const token of manifest.tokens) {
    assert.ok(lookCss.includes(token), `look.css 应声明令牌 ${token}`);
  }
  // 系统级回归守卫：Select 不得用固定宽度撑破布局容器；打开的菜单必须脱离横滚行容器、按视口定位并可滚动。
  for (const needle of ['max-inline-size: 100%', '.select__menu[data-portal="true"]', 'position: fixed;', 'max-block-size:', 'overflow-y: auto', 'min-block-size: var(--size-control-md)']) {
    assert.ok(lookCss.includes(needle), `look.css 应实现 ${needle}`);
  }
  const hydrateSrc = fs.readFileSync(path.join(skeleton, 'design-system/A08_rendering/src/hydrate.mjs'), 'utf8');
  for (const needle of ["openLayer(menu, trigger", "kind: 'floating'", "placement: 'bottom-start'", 'matchTriggerWidth: true', 'ArrowDown', 'typeBuffer']) {
    assert.ok(hydrateSrc.includes(needle), `hydrate.mjs 应经统一浮层引擎实现 Select 门户与键盘：${needle}`);
  }
  const appearance = readJson(path.join(manifestDir, 'appearance.json'));
  assert.equal(appearance.component, manifest.component);
  assert.ok(appearance.states && appearance.states.default, 'appearance 应有默认态');
});
