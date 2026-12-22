// I03 组件一致性验收（counter-badge，S44 前置 · 标准组件基础补齐）
// 覆盖：清单 schema / 清单↔契约 / 声明式 API / A02·A03 交互行为（如适用） / 无障碍契约 / 视觉回归基线 / supported 能力预览覆盖。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '../../../../governance/J03_rules/门禁/lib/schema-lite.mjs';
import { CounterBadge, STANDARD_COMPONENTS } from '#a01';
import { renderVNodeToString } from '#a08';
import { buildComponentSnapshot, baselineFileFor, skeletonRoot } from '../component-visual-snapshot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../..');
const a10 = path.join(skeleton, 'design-system/A10_design_system');
const manifestDir = path.join(a10, 'components/counter-badge/default');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = readJson(path.join(manifestDir, 'manifest.json'));
const schema = readJson(path.join(a10, 'registry/component-manifest.schema.json'));
const contracts = readJson(path.join(skeleton, 'app-shell/A01_view/contracts/components.json')).components;

/* 显式测试引用：R-CN-26 逐个核对（新增 supported 能力/预览必须同步补测试） */
const PREVIEW_IDS = [
  'base',
  'tone-danger',
  'tone-action',
  'overflow-cap',
  'empty-hidden',
  'a11y-hidden-by-default',
  'a11y-label-override',
];
const SUPPORTED_CAPABILITIES = [
  'base',
  'tone.danger',
  'tone.action',
  'overflow.cap',
  'empty.hidden',
  'a11y.hidden-by-default',
  'a11y.label-override',
];

function html(props, content) {
  return renderVNodeToString(CounterBadge(props, content));
}

test('清单 schema、维度↔能力矩阵、清单↔A01 契约一致', () => {
  assert.deepEqual(validate(manifest, schema), []);
  assert.equal(manifest.schema, 'a10/component-manifest@1');
  assert.equal(manifest.component, 'counter-badge');
  assert.equal(manifest.recipe, 'default');
  assert.equal(manifest.status, 'active');
  assert.equal(manifest.version, readJson(path.join(manifestDir, 'passport.json')).version);
  const contract = contracts['counter-badge'];
  assert.equal(contract.manifestRef, 'counter-badge/default');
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
  assert.equal(STANDARD_COMPONENTS['counter-badge'], CounterBadge);
});
test('声明式 API：默认/封顶/归零不渲染/可读名称与非法属性', () => {
  const def = html({ value: 3 });
  assert.match(def, /<span class="counter-badge" data-tone="danger" data-overflow="false" aria-hidden="true">/);
  assert.match(def, /<span class="counter-badge__value">3<\/span>/);
  for (const t of manifest.tones) assert.match(html({ value: 3, tone: t }), new RegExp(`data-tone="${t}"`));
  const over = html({ value: 12 });
  assert.match(over, /data-overflow="true"/);
  assert.match(over, /<span class="counter-badge__value">9\+<\/span>/);
  assert.match(html({ value: 5, max: 5 }), /data-overflow="false"/);
  assert.equal(html({ value: 0 }), '');
  assert.equal(html({ value: -2 }), '');
  const labeled = html({ value: 3, label: '域 J，3 层门禁红' });
  assert.match(labeled, /role="status"/);
  assert.match(labeled, /aria-label="域 J，3 层门禁红"/);
  assert.doesNotMatch(labeled, /aria-hidden/);

  assert.throws(() => CounterBadge({ unknown: true, value: 1 }), /未登记属性/);
  assert.throws(() => CounterBadge({}), /数值 value/);
  assert.throws(() => CounterBadge({ value: '3' }), /数值 value/);
  assert.throws(() => CounterBadge({ value: 3, max: 0 }), /≥1/);
  assert.throws(() => CounterBadge({ value: 3, tone: 'pink' }), /不在标准取值内/);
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
  assert.equal(a11y.apg, 'static');
  assert.deepEqual(a11y.nameFrom, ["aria-label"]);
  const kb = a11y.keyboard.join('\n');
  for (const word of ["Tab", "aria-hidden", "role=status"]) {
    assert.ok(kb.includes(word), `a11y.keyboard 应说明 ${word}`);
  }
  assert.match(a11y.contrast, /WCAG 2\.2 AA/);
  assert.match(a11y.contrast, /4\.5:1/);

  const lookCss = fs.readFileSync(path.join(manifestDir, 'look.css'), 'utf8');
  for (const needle of ["data-overflow=\"true\"", "data-tone=\"danger\"", "data-tone=\"action\""]) {
    assert.ok(lookCss.includes(needle), `look.css 应实现 ${needle}`);
  }
  for (const token of manifest.tokens) {
    assert.ok(lookCss.includes(token), `look.css 应声明令牌 ${token}`);
  }
  const appearance = readJson(path.join(manifestDir, 'appearance.json'));
  assert.equal(appearance.component, manifest.component);
  assert.ok(appearance.states && appearance.states.default, 'appearance 应有默认态');
});
