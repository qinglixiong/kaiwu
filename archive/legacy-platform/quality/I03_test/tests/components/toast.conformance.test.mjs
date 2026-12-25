// I03 组件一致性验收（toast，S44 前置 · 标准组件基础补齐）
// 覆盖：清单 schema / 清单↔契约 / 声明式 API / A02·A03 交互行为（如适用） / 无障碍契约 / 视觉回归基线 / supported 能力预览覆盖。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '../../../../governance/J03_rules/门禁/lib/schema-lite.mjs';
import { Toast, STANDARD_COMPONENTS } from '#a01';
import { createToastController } from '#a02';
import { initialToastState, toastReducer, toastActions } from '#a03';
import { renderVNodeToString } from '#a08';
import { buildComponentSnapshot, baselineFileFor, skeletonRoot } from '../component-visual-snapshot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../..');
const a10 = path.join(skeleton, 'design-system/A10_design_system');
const manifestDir = path.join(a10, 'components/toast/default');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = readJson(path.join(manifestDir, 'manifest.json'));
const schema = readJson(path.join(a10, 'registry/component-manifest.schema.json'));
const contracts = readJson(path.join(skeleton, 'app-shell/A01_view/contracts/components.json')).components;

/* 显式测试引用：R-CN-26 逐个核对（新增 supported 能力/预览必须同步补测试） */
const PREVIEW_IDS = [
  'base',
  'tone-brand',
  'tone-success',
  'tone-warning',
  'tone-danger',
  'tone-info',
  'behavior-dismiss',
  'a11y-status-polite',
  'a11y-alert-assertive',
  'slots-icon',
  'slots-text',
  'slots-close',
];
const SUPPORTED_CAPABILITIES = [
  'base',
  'tone.brand',
  'tone.success',
  'tone.warning',
  'tone.danger',
  'tone.info',
  'behavior.dismiss',
  'a11y.status-polite',
  'a11y.alert-assertive',
  'slots.icon',
  'slots.text',
  'slots.close',
];

function html(props, content) {
  return renderVNodeToString(Toast(props, content));
}

test('清单 schema、维度↔能力矩阵、清单↔A01 契约一致', () => {
  assert.deepEqual(validate(manifest, schema), []);
  assert.equal(manifest.schema, 'a10/component-manifest@1');
  assert.equal(manifest.component, 'toast');
  assert.equal(manifest.recipe, 'default');
  assert.equal(manifest.status, 'active');
  assert.equal(manifest.version, readJson(path.join(manifestDir, 'passport.json')).version);
  const contract = contracts['toast'];
  assert.equal(contract.manifestRef, 'toast/default');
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
  assert.equal(STANDARD_COMPONENTS['toast'], Toast);
});
test('声明式 API：色调/播报角色/图标/关闭按钮与非法属性', () => {
  const def = html({ title: '保存成功', id: 'toast-1' }, '草稿已保存到本地');
  assert.match(def, /<div class="toast" role="status" aria-live="polite" aria-atomic="true" data-tone="brand" data-state="open" id="toast-1">/);
  assert.match(def, /<strong class="toast__title">保存成功<\/strong>/);
  assert.match(def, /<button type="button" class="toast__close" aria-label="关闭 保存成功">×<\/button>/);
  for (const t of manifest.tones) assert.match(html({ tone: t }, '消息'), new RegExp(`data-tone="${t}"`));
  const danger = html({ tone: 'danger' }, '发布失败');
  assert.match(danger, /role="alert"/);
  assert.match(danger, /aria-live="assertive"/);
  const icon = html({ icon: 'info', tone: 'info' }, '有新的通知');
  assert.match(icon, /<span class="toast__icon" aria-hidden="true"><svg[^>]*><use href="#icon-info"/);
  const noClose = html({ dismissible: false }, '消息');
  assert.doesNotMatch(noClose, /toast__close/);
  const closed = html({ open: false }, '消息');
  assert.match(closed, /data-state="closed"/);
  assert.match(closed, / hidden>/);

  assert.throws(() => Toast({ unknown: true }, '消息'), /未登记属性/);
  assert.throws(() => Toast({}, ''), /正文/);
  assert.throws(() => Toast({ tone: 'pink' }, '消息'), /不在标准取值内/);
  assert.throws(() => Toast({ onClose: 'x' }, '消息'), /必须是函数/);
});
test('A03 状态与 A02 控制器：关闭/受控/打开', () => {
  assert.equal(toastReducer(initialToastState, toastActions.close()).open, false);
  assert.equal(toastReducer({ open: false }, toastActions.open()).open, true);

  const closed = [];
  const ctrl = createToastController({ onClose: (info) => closed.push(info) });
  assert.equal(ctrl.getState().open, true);
  assert.equal(ctrl.dispatch({ type: 'dismiss' }), true);
  assert.deepEqual(closed[0], { reason: 'dismiss' });
  assert.equal(ctrl.getState().open, false);
  assert.equal(ctrl.dispatch({ type: 'dismiss' }), true);
  assert.equal(closed.length, 1);
  assert.equal(ctrl.dispatch({ type: 'toast.open' }), true);
  assert.equal(ctrl.getState().open, true);

  const ctrl2 = createToastController({ open: true, onClose: (info) => closed.push(info) });
  ctrl2.dispatch({ type: 'close', reason: 'action' });
  assert.deepEqual(closed.at(-1), { reason: 'action' });
  assert.equal(ctrl2.getState().open, true);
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
  assert.equal(a11y.apg, 'alert');
  assert.deepEqual(a11y.nameFrom, ["content"]);
  const kb = a11y.keyboard.join('\n');
  for (const word of ["role=status", "role=alert", "aria-live", "关闭"]) {
    assert.ok(kb.includes(word), `a11y.keyboard 应说明 ${word}`);
  }
  assert.match(a11y.contrast, /WCAG 2\.2 AA/);
  assert.match(a11y.contrast, /4\.5:1/);

  const lookCss = fs.readFileSync(path.join(manifestDir, 'look.css'), 'utf8');
  for (const needle of [":focus-visible", "data-tone=\"danger\"", "data-tone=\"warning\"", "data-tone=\"info\"", ".toast__title"]) {
    assert.ok(lookCss.includes(needle), `look.css 应实现 ${needle}`);
  }
  for (const token of manifest.tokens) {
    assert.ok(lookCss.includes(token), `look.css 应声明令牌 ${token}`);
  }
  const appearance = readJson(path.join(manifestDir, 'appearance.json'));
  assert.equal(appearance.component, manifest.component);
  assert.ok(appearance.states && appearance.states.default, 'appearance 应有默认态');
});
