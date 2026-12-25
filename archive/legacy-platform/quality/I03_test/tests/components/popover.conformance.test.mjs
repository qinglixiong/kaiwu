// I03 组件一致性验收（popover，浮层全链路补齐）
// 覆盖：清单 schema / 清单↔契约 / 声明式 API / A02·A03 交互行为 / 统一浮层引擎 / 无障碍契约 / 视觉回归基线 / supported 能力预览覆盖。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '../../../../governance/J03_rules/门禁/lib/schema-lite.mjs';
import { Popover, STANDARD_COMPONENTS } from '#a01';
import { createPopoverController } from '#a02';
import { initialPopoverState, popoverReducer, popoverActions } from '#a03';
import { renderVNodeToString } from '#a08';
import { buildComponentSnapshot, baselineFileFor } from '../component-visual-snapshot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../..');
const a10 = path.join(skeleton, 'design-system/A10_design_system');
const manifestDir = path.join(a10, 'components/popover/default');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = readJson(path.join(manifestDir, 'manifest.json'));
const schema = readJson(path.join(a10, 'registry/component-manifest.schema.json'));
const contracts = readJson(path.join(skeleton, 'app-shell/A01_view/contracts/components.json')).components;

const PREVIEW_IDS = [
  'base', 'placement-bottom-start', 'placement-bottom-end', 'placement-top-start', 'state-open', 'state-closed',
  'state-default', 'slots-content', 'keyboard-escape-close', 'a11y-aria-label',
];
const SUPPORTED_CAPABILITIES = [
  'base', 'placement.bottom-start', 'placement.bottom-end', 'placement.top-start', 'state.default', 'state.open', 'state.closed',
  'slots.content', 'keyboard.escape-close', 'a11y.aria-label',
];

const html = (props, content) => renderVNodeToString(Popover(props, content));

test('清单 schema、维度↔能力矩阵、清单↔A01 契约一致', () => {
  assert.deepEqual(validate(manifest, schema), []);
  assert.equal(manifest.schema, 'a10/component-manifest@1');
  assert.equal(manifest.component, 'popover');
  assert.equal(manifest.recipe, 'default');
  assert.equal(manifest.status, 'active');
  assert.equal(manifest.version, readJson(path.join(manifestDir, 'passport.json')).version);
  const contract = contracts.popover;
  assert.equal(contract.manifestRef, 'popover/default');
  assert.equal(contract.apg, manifest.a11y.apg);
  assert.deepEqual([...contract.slots].sort(), [...manifest.slots].sort());
  assert.deepEqual([...contract.nameFrom].sort(), [...manifest.a11y.nameFrom].sort());
  assert.ok(contract.dataAttributes.includes('data-state'));
  const caps = manifest.capabilityMatrix;
  assert.deepEqual(Object.entries(caps).filter(([, v]) => v === 'supported').map(([k]) => k).sort(), [...SUPPORTED_CAPABILITIES].sort());
  assert.deepEqual(manifest.previews.map((p) => p.id).sort(), [...PREVIEW_IDS].sort());
  for (const key of SUPPORTED_CAPABILITIES) assert.ok(manifest.previews.some((p) => p.capability === key), `supported 能力 ${key} 缺预览`);
  for (const token of manifest.tokens) assert.ok(fs.readFileSync(path.join(manifestDir, 'look.css'), 'utf8').includes(token), `look.css 应声明令牌 ${token}`);
});

test('声明式 API：默认关闭、定位、角色、可读名称与非法输入', () => {
  assert.equal(STANDARD_COMPONENTS.popover, Popover);
  const closed = html({ id: 'pop-1', label: '筛选条件' }, '内容');
  assert.match(closed, /<div class="popover" id="pop-1" role="dialog" aria-label="筛选条件" data-placement="bottom-start" data-state="closed" tabindex="-1" hidden>/);
  const open = html({ id: 'pop-2', label: '显示列', placement: 'bottom-end', role: 'menu', className: 'app-col-menu', open: true }, '内容');
  assert.match(open, /class="popover app-col-menu"/);
  assert.match(open, /role="menu"/);
  assert.match(open, /data-placement="bottom-end"/);
  assert.match(open, /data-state="open"/);
  assert.doesNotMatch(open, /hidden/);
  assert.throws(() => Popover({ label: '筛选' }, '内容'), /必须提供 id/);
  assert.throws(() => Popover({ id: 'x' }, '内容'), /可读名称/);
  assert.throws(() => Popover({ id: 'x', label: '筛选', placement: 'center' }, '内容'), /不在标准取值内/);
  assert.throws(() => Popover({ id: 'x', label: '筛选', unknown: true }, '内容'), /未登记属性/);
});

test('A02/A03 交互：开合、切换、Escape、受控与关闭回调', () => {
  assert.deepEqual(popoverReducer(initialPopoverState, popoverActions.open()), { open: true });
  assert.deepEqual(popoverReducer({ open: true }, popoverActions.close()), { open: false });
  assert.deepEqual(popoverReducer({ open: false }, popoverActions.toggle()), { open: true });
  const events = [];
  const ctrl = createPopoverController({ onOpenChange: (open) => events.push(['open', open]), onClose: (e) => events.push(['close', e.reason]) });
  assert.equal(ctrl.getState().open, false);
  assert.equal(ctrl.dispatch({ type: 'toggle' }), true);
  assert.equal(ctrl.getState().open, true);
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'Escape' }), true);
  assert.equal(ctrl.getState().open, false);
  assert.deepEqual(events.at(-1), ['close', 'escape']);
  const controlled = createPopoverController({ open: true });
  controlled.dispatch({ type: 'close', reason: 'outside' });
  assert.equal(controlled.getState().open, true, '受控 open 只能回调不能自改');
  const locked = createPopoverController({ open: true, dismissible: false });
  assert.equal(Boolean(locked.dispatch({ type: 'keydown', key: 'Escape' })), false);
  assert.equal(locked.getState().open, true);
  ctrl.destroy(); controlled.destroy(); locked.destroy();
});

test('统一浮层基础设施：门户定位、层级高于模态、视口翻转与关闭栈源码断言', () => {
  const engine = fs.readFileSync(path.join(skeleton, 'design-system/A08_rendering/src/overlay.mjs'), 'utf8');
  for (const needle of ['export function computePlacement', 'export function openLayer', "kind === 'modal'", 'inert', 'lockScroll', 'closeLayer', 'pointerdown', 'Escape', '--z-popover']) {
      assert.ok(engine.includes(needle), `统一浮层引擎应实现 ${needle}`);
  }
  const hydrate = fs.readFileSync(path.join(skeleton, 'design-system/A08_rendering/src/hydrate.mjs'), 'utf8');
  for (const needle of ['bindPopovers', 'openPopover', 'openLayer', "role === 'menu' ? 'first-item' : 'first'", 'aria-controls']) {
    assert.ok(hydrate.includes(needle), `水合层应接入标准 Popover：${needle}`);
  }
  const tokens = fs.readFileSync(path.join(a10, 'tokens/generated/tokens.css'), 'utf8');
  assert.match(tokens, /--z-index-dropdown:\s*400/);
  assert.match(tokens, /--z-index-modal:\s*300/);
  assert.match(tokens, /--z-index-popover:\s*400/);
  assert.match(tokens, /--z-index-tooltip:\s*500/);
  assert.match(tokens, /--z-index-toast:\s*600/);
});

test('无障碍与外观：aria-label、Escape、门户态样式', () => {
  const a11y = manifest.a11y;
  assert.equal(a11y.apg, 'dialog-nonmodal');
  assert.deepEqual(a11y.nameFrom, ['aria-label']);
  const kb = a11y.keyboard.join('\n');
  for (const word of ['aria-expanded', 'Escape', '焦点']) assert.ok(kb.includes(word), `a11y.keyboard 应说明 ${word}`);
  const css = fs.readFileSync(path.join(manifestDir, 'look.css'), 'utf8');
  assert.match(css, /\.popover\[hidden\]\s*\{\s*display:\s*none/);
  assert.match(css, /\.popover\[data-portal="true"\]\s*\{[^}]*position:\s*fixed/s);
  assert.match(css, /z-index:\s*var\(--z-popover\)/);
});

test('视觉回归基线', async () => {
  const { snapshot, text } = await buildComponentSnapshot(manifest.component);
  assert.equal(text, fs.readFileSync(baselineFileFor(manifest.component), 'utf8'));
  assert.equal(snapshot.component, manifest.component);
  assert.deepEqual(Object.keys(snapshot.previews).sort(), [...PREVIEW_IDS].sort());
});
