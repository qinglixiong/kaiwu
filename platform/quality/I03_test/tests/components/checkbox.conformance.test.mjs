// I03 组件一致性验收（checkbox，P1 平台侧标准组件补齐）
// 覆盖：清单 schema / 清单↔契约 / 声明式 API / 无障碍契约 / 视觉回归基线 / supported 能力预览覆盖。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '../../../../governance/J03_rules/门禁/lib/schema-lite.mjs';
import { Checkbox, STANDARD_COMPONENTS } from '#a01';
import { renderVNodeToString } from '#a08';
import { buildComponentSnapshot, baselineFileFor } from '../component-visual-snapshot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../..');
const a10 = path.join(skeleton, 'design-system/A10_design_system');
const manifestDir = path.join(a10, 'components/checkbox/default');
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
  'state-checked',
  'state-disabled',
  'state-invalid',
  'slots-label',
  'a11y-label',
  'keyboard-space-toggle',
];
const SUPPORTED_CAPABILITIES = [
  'base',
  'size.sm',
  'size.md',
  'size.lg',
  'state.default',
  'state.checked',
  'state.disabled',
  'state.invalid',
  'slots.label',
  'a11y.label',
  'keyboard.space-toggle',
];

function html(props) {
  return renderVNodeToString(Checkbox(props));
}

test('清单 schema、维度↔能力矩阵、清单↔A01 契约一致', () => {
  assert.deepEqual(validate(manifest, schema), []);
  assert.equal(manifest.schema, 'a10/component-manifest@1');
  assert.equal(manifest.component, 'checkbox');
  assert.equal(manifest.recipe, 'default');
  assert.equal(manifest.status, 'active');
  assert.equal(manifest.version, readJson(path.join(manifestDir, 'passport.json')).version);
  const contract = contracts['checkbox'];
  assert.equal(contract.manifestRef, 'checkbox/default');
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
  assert.equal(STANDARD_COMPONENTS['checkbox'], Checkbox);
});

test('声明式 API：默认/选中/禁用/校验失败与非法属性', () => {
  const def = html({ id: 'cb', label: '启用', name: 'enable' });
  assert.match(def, /<div class="checkbox" data-size="md" data-state="default" data-checked="false" data-invalid="false">/);
  assert.match(def, /<label class="checkbox__label" for="cb">/);
  assert.match(def, /<input[^>]*class="checkbox__input"[^>]*type="checkbox"[^>]*id="cb"[^>]*name="enable"/);
  assert.match(def, /<span class="checkbox__box" aria-hidden="true"><\/span>/);
  assert.match(def, /<span class="checkbox__text">启用<\/span>/);

  const chk = html({ id: 'c', label: '已选', checked: true });
  assert.match(chk, /data-state="checked"/);
  assert.match(chk, /data-checked="true"/);
  assert.match(chk, / checked/);

  const sm = html({ id: 's', label: '小号', size: 'sm' });
  assert.match(sm, /data-size="sm"/);
  const lg = html({ id: 'l', label: '大号', size: 'lg' });
  assert.match(lg, /data-size="lg"/);

  const dis = html({ id: 'd', label: '禁用', disabled: true });
  assert.match(dis, /data-state="disabled"/);
  assert.match(dis, / disabled/);

  const err = html({ id: 'e', label: '必选', invalid: true });
  assert.match(err, /data-state="invalid"/);
  assert.match(err, /aria-invalid="true"/);

  assert.throws(() => Checkbox({ unknown: true }), /未登记属性/);
  assert.throws(() => Checkbox({ checked: 'yes' }), /必须是布尔/);
  assert.throws(() => Checkbox({ size: 'xl' }), /不在标准取值内/);
});

test('每个预览由生产路径渲染，且与视觉回归基线逐字节一致', async () => {
  const { snapshot, text } = await buildComponentSnapshot(manifest.component);
  const baselineFile = baselineFileFor(manifest.component);
  const baseline = fs.readFileSync(baselineFile, 'utf8');
  assert.equal(
    text,
    baseline,
    '视觉回归基线不一致：确认结构/外观/清单改动是有意的后，运行 node quality/I03_test/tests/update-component-visual-baselines.mjs checkbox 更新基线并审阅 diff',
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
  assert.equal(a11y.apg, 'checkbox');
  assert.deepEqual(a11y.nameFrom, ['label']);
  const kb = a11y.keyboard.join('\n');
  for (const word of ['Tab', 'focus-visible', 'Space', 'aria-checked', 'aria-invalid']) {
    assert.ok(kb.includes(word), `a11y.keyboard 应说明 ${word}`);
  }
  assert.match(a11y.contrast, /WCAG 2\.2 AA/);
  assert.match(a11y.contrast, /3:1/);

  const lookCss = fs.readFileSync(path.join(manifestDir, 'look.css'), 'utf8');
  for (const needle of [':focus-visible', 'data-invalid="true"', ':disabled']) {
    assert.ok(lookCss.includes(needle), `look.css 应实现 ${needle}`);
  }
  for (const token of manifest.tokens) {
    assert.ok(lookCss.includes(token), `look.css 应声明令牌 ${token}`);
  }
  const appearance = readJson(path.join(manifestDir, 'appearance.json'));
  assert.equal(appearance.component, manifest.component);
  assert.ok(appearance.states && appearance.states.default, 'appearance 应有默认态');
});
