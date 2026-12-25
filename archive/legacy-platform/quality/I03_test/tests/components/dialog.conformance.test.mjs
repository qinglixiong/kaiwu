// I03 组件一致性验收（dialog，S44 前置 · 标准组件基础补齐）
// 覆盖：清单 schema / 清单↔契约 / 声明式 API / A02·A03 交互行为（如适用） / 无障碍契约 / 视觉回归基线 / supported 能力预览覆盖。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '../../../../governance/J03_rules/门禁/lib/schema-lite.mjs';
import { Dialog, STANDARD_COMPONENTS } from '#a01';
import { createDialogController } from '#a02';
import { initialDialogState, dialogReducer, dialogActions } from '#a03';
import { renderVNodeToString } from '#a08';
import { buildComponentSnapshot, baselineFileFor, skeletonRoot } from '../component-visual-snapshot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../..');
const a10 = path.join(skeleton, 'design-system/A10_design_system');
const manifestDir = path.join(a10, 'components/dialog/default');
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
  'state-closed',
  'slots-title',
  'slots-body',
  'slots-footer',
  'slots-close',
  'keyboard-escape-close',
  'a11y-aria-labelledby',
  'a11y-aria-modal',
  'dismissible-overlay',
];
const SUPPORTED_CAPABILITIES = [
  'base',
  'size.sm',
  'size.md',
  'size.lg',
  'state.default',
  'state.open',
  'state.closed',
  'slots.title',
  'slots.body',
  'slots.footer',
  'slots.close',
  'keyboard.escape-close',
  'a11y.aria-labelledby',
  'a11y.aria-modal',
  'dismissible.overlay',
];

function html(props, content) {
  return renderVNodeToString(Dialog(props, content));
}

test('清单 schema、维度↔能力矩阵、清单↔A01 契约一致', () => {
  assert.deepEqual(validate(manifest, schema), []);
  assert.equal(manifest.schema, 'a10/component-manifest@1');
  assert.equal(manifest.component, 'dialog');
  assert.equal(manifest.recipe, 'default');
  assert.equal(manifest.status, 'active');
  assert.equal(manifest.version, readJson(path.join(manifestDir, 'passport.json')).version);
  const contract = contracts['dialog'];
  assert.equal(contract.manifestRef, 'dialog/default');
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
  assert.equal(STANDARD_COMPONENTS['dialog'], Dialog);
});
test('声明式 API：打开/关闭/尺寸/页脚/关闭按钮与非法属性', () => {
  const def = html({ id: 'dlg', title: '确认发布' }, '发布后将立即对线上生效。');
  assert.match(def, /<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title" data-size="md" data-state="open" id="dlg">/);
  assert.match(def, /<h2 class="dialog__title" id="dlg-title">确认发布<\/h2>/);
  assert.match(def, /class="dialog__body">发布后将立即对线上生效。<\/div>/);
  assert.match(def, /<button type="button" class="dialog__close" aria-label="关闭">×<\/button>/);
  for (const s of manifest.sizes) assert.match(html({ id: 'x', title: '标题', size: s }), new RegExp(`data-size="${s}"`));

  const closed = html({ id: 'x', title: '确认发布', open: false }, '正文');
  assert.match(closed, /data-state="closed"/);
  assert.match(closed, / hidden>/);
  const noClose = html({ id: 'x', title: '确认发布', closable: false }, '正文');
  assert.doesNotMatch(noClose, /dialog__close/);
  const foot = html({ id: 'x', title: '确认发布', footer: '取消 / 确认' }, '正文');
  assert.match(foot, /<div class="dialog__footer">取消 \/ 确认<\/div>/);
  assert.match(html({ 'aria-label': '无标题对话框' }, '正文'), /aria-label="无标题对话框"/);

  assert.throws(() => Dialog({ unknown: true }), /未登记属性/);
  assert.throws(() => Dialog({}, '正文'), /可读标题/);
  assert.throws(() => Dialog({ title: '标题', size: 'xl' }), /不在标准取值内/);
  assert.throws(() => Dialog({ title: '标题', onClose: 'x' }), /必须是函数/);
});
test('A03 状态与 A02 控制器：打开/Escape/遮罩/受控/不可关闭', () => {
  assert.equal(dialogReducer(initialDialogState, dialogActions.open()).open, true);
  assert.equal(dialogReducer({ open: true }, dialogActions.close()).open, false);

  const closed = [];
  const ctrl = createDialogController({ onClose: (info) => closed.push(info) });
  assert.equal(ctrl.dispatch({ type: 'open' }), true);
  assert.equal(ctrl.getState().open, true);
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'Escape' }), true);
  assert.deepEqual(closed[0], { reason: 'escape' });
  assert.equal(ctrl.getState().open, false);
  ctrl.dispatch({ type: 'open' });
  assert.equal(ctrl.dispatch({ type: 'overlay.click' }), true);
  assert.deepEqual(closed.at(-1), { reason: 'overlay' });
  assert.equal(ctrl.getState().open, false);

  const noDismiss = [];
  const ctrl2 = createDialogController({ open: true, dismissible: false, onClose: (info) => noDismiss.push(info) });
  ctrl2.dispatch({ type: 'keydown', key: 'Escape' });
  ctrl2.dispatch({ type: 'overlay.click' });
  assert.equal(noDismiss.length, 0);
  assert.equal(ctrl2.getState().open, true);

  const controlled = [];
  const ctrl3 = createDialogController({ open: true, onClose: (info) => controlled.push(info) });
  ctrl3.dispatch({ type: 'close', reason: 'api' });
  assert.equal(controlled.length, 1);
  assert.equal(ctrl3.getState().open, true);
  ctrl.destroy();
  ctrl2.destroy();
  ctrl3.destroy();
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
  assert.equal(a11y.apg, 'dialog-modal');
  assert.deepEqual(a11y.nameFrom, ["aria-labelledby"]);
  const kb = a11y.keyboard.join('\n');
  for (const word of ["Escape", "关闭", "焦点进入", "归还"]) {
    assert.ok(kb.includes(word), `a11y.keyboard 应说明 ${word}`);
  }
  assert.match(a11y.contrast, /WCAG 2\.2 AA/);
  assert.match(a11y.contrast, /4\.5:1/);

  const lookCss = fs.readFileSync(path.join(manifestDir, 'look.css'), 'utf8');
  for (const needle of [":focus-visible", "data-state=\"closed\"", "data-size=\"sm\"", "data-size=\"lg\""]) {
    assert.ok(lookCss.includes(needle), `look.css 应实现 ${needle}`);
  }
  for (const token of manifest.tokens) {
    assert.ok(lookCss.includes(token), `look.css 应声明令牌 ${token}`);
  }
  const appearance = readJson(path.join(manifestDir, 'appearance.json'));
  assert.equal(appearance.component, manifest.component);
  assert.ok(appearance.states && appearance.states.default, 'appearance 应有默认态');
});
