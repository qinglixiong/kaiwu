// I03 组件一致性验收（input，S44 前置 · 标准组件基础补齐）
// 覆盖：清单 schema / 清单↔契约 / 声明式 API / A02·A03 交互行为（如适用） / 无障碍契约 / 视觉回归基线 / supported 能力预览覆盖。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '../../../../governance/J03_rules/门禁/lib/schema-lite.mjs';
import { Input, STANDARD_COMPONENTS } from '#a01';
import { createInputController } from '#a02';
import { renderVNodeToString } from '#a08';
import { buildComponentSnapshot, baselineFileFor, skeletonRoot } from '../component-visual-snapshot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../..');
const a10 = path.join(skeleton, 'design-system/A10_design_system');
const manifestDir = path.join(a10, 'components/input/default');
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
  'state-hover',
  'state-active',
  'state-focus-visible',
  'state-disabled',
  'state-invalid',
  'slots-label',
  'slots-hint',
  'slots-error',
  'a11y-label',
  'a11y-error-describedby',
  'keyboard-tab',
  'type-text',
  'type-password',
];
const SUPPORTED_CAPABILITIES = [
  'base',
  'size.sm',
  'size.md',
  'size.lg',
  'state.default',
  'state.hover',
  'state.active',
  'state.focus-visible',
  'state.disabled',
  'state.invalid',
  'slots.label',
  'slots.hint',
  'slots.error',
  'a11y.label',
  'a11y.error-describedby',
  'keyboard.tab',
  'type.text',
  'type.password',
];

function html(props, content) {
  return renderVNodeToString(Input(props, content));
}

test('清单 schema、维度↔能力矩阵、清单↔A01 契约一致', () => {
  assert.deepEqual(validate(manifest, schema), []);
  assert.equal(manifest.schema, 'a10/component-manifest@1');
  assert.equal(manifest.component, 'input');
  assert.equal(manifest.recipe, 'default');
  assert.equal(manifest.status, 'active');
  assert.equal(manifest.version, readJson(path.join(manifestDir, 'passport.json')).version);
  const contract = contracts['input'];
  assert.equal(contract.manifestRef, 'input/default');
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
  assert.equal(STANDARD_COMPONENTS['input'], Input);
});
test('声明式 API：默认/尺寸/禁用/只读/校验失败与非法属性', () => {
  const def = html({ label: '名称', id: 'inp-name', placeholder: '请输入名称' });
  assert.match(def, /<div class="input" data-size="md" data-state="default" data-invalid="false">/);
  assert.match(def, /<label class="input__label" for="inp-name">名称<\/label>/);
  assert.match(def, /<input[^>]*class="input__field"[^>]*id="inp-name"/);
  assert.match(def, /placeholder="请输入名称"/);
  for (const s of manifest.sizes) assert.match(html({ label: '名称', size: s }), new RegExp(`data-size="${s}"`));

  const dis = html({ label: '名称', disabled: true });
  assert.match(dis, /disabled/);
  assert.match(dis, /data-state="disabled"/);
  const ro = html({ label: '名称', readonly: true });
  assert.match(ro, /readonly/);
  const err = html({ label: '名称', invalid: true, error: '请输入合法名称', id: 'e1' });
  assert.match(err, /data-state="invalid"/);
  assert.match(err, /data-invalid="true"/);
  assert.match(err, /aria-invalid="true"/);
  assert.match(err, /aria-describedby="e1-error"/);
  assert.match(err, /<p class="input__error" id="e1-error" role="alert">请输入合法名称<\/p>/);
  assert.match(html({ label: '名称', required: true }), /required/);
  assert.match(html({ 'aria-label': '搜索' }), /aria-label="搜索"/);

  assert.throws(() => Input({ unknown: true }), /未登记属性/);
  assert.throws(() => Input({ size: 'xl' }), /不在标准取值内/);
  assert.throws(() => Input({ type: 'file' }), /不在标准取值内/);
  assert.throws(() => Input({ onChange: true }), /必须是函数/);
  assert.throws(() => Input({ disabled: 'yes' }), /必须是布尔/);
});
test('A02 控制器：非受控/受控值、commit 与 clear', () => {
  const changes = [];
  const commits = [];
  const ctrl = createInputController({ onChange: (e) => changes.push(e), onCommit: (e) => commits.push(e) });
  assert.equal(ctrl.getState().value, '');
  assert.equal(ctrl.dispatch({ type: 'input.change', value: '18' }), true);
  assert.equal(ctrl.getState().value, '18');
  assert.deepEqual(changes[0], { value: '18', source: 'input' });
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'Enter' }), true);
  assert.deepEqual(commits[0], { value: '18', source: 'keyboard' });
  assert.equal(ctrl.dispatch({ type: 'input.clear' }), true);
  assert.equal(ctrl.getState().value, '');
  assert.deepEqual(changes.at(-1), { value: '', source: 'clear' });

  const controlledChanges = [];
  const ctrl2 = createInputController({ value: 'x', onChange: (e) => controlledChanges.push(e) });
  ctrl2.dispatch({ type: 'input.change', value: 'y' });
  assert.equal(controlledChanges.length, 1);
  assert.equal(ctrl2.getState().value, 'x');
  ctrl2.setProps({ value: 'z' });
  assert.equal(ctrl2.getState().value, 'z');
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
  assert.equal(a11y.apg, 'textbox');
  assert.deepEqual(a11y.nameFrom, ["label"]);
  const kb = a11y.keyboard.join('\n');
  for (const word of ["Tab", "Enter", "disabled", "focus-visible", "role=alert"]) {
    assert.ok(kb.includes(word), `a11y.keyboard 应说明 ${word}`);
  }
  assert.match(a11y.contrast, /WCAG 2\.2 AA/);
  assert.match(a11y.contrast, /4\.5:1/);

  const lookCss = fs.readFileSync(path.join(manifestDir, 'look.css'), 'utf8');
  for (const needle of [":focus-visible", ":disabled", "data-invalid=\"true\""]) {
    assert.ok(lookCss.includes(needle), `look.css 应实现 ${needle}`);
  }
  for (const token of manifest.tokens) {
    assert.ok(lookCss.includes(token), `look.css 应声明令牌 ${token}`);
  }
  const appearance = readJson(path.join(manifestDir, 'appearance.json'));
  assert.equal(appearance.component, manifest.component);
  assert.ok(appearance.states && appearance.states.default, 'appearance 应有默认态');
});
