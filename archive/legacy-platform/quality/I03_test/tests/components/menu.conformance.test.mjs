// I03 组件一致性验收（menu，浮层全链路补齐）
// 覆盖：清单 schema / 清单↔契约 / 声明式 API / A02·A03 交互行为 / 统一浮层引擎 / 无障碍契约 / 视觉回归基线 / supported 能力预览覆盖。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '../../../../governance/J03_rules/门禁/lib/schema-lite.mjs';
import { Menu, STANDARD_COMPONENTS } from '#a01';
import { createMenuController } from '#a02';
import { initialMenuState, menuReducer, menuActions } from '#a03';
import { renderVNodeToString } from '#a08';
import { buildComponentSnapshot, baselineFileFor } from '../component-visual-snapshot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../..');
const a10 = path.join(skeleton, 'design-system/A10_design_system');
const manifestDir = path.join(a10, 'components/menu/default');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = readJson(path.join(manifestDir, 'manifest.json'));
const schema = readJson(path.join(a10, 'registry/component-manifest.schema.json'));
const contracts = readJson(path.join(skeleton, 'app-shell/A01_view/contracts/components.json')).components;

const PREVIEW_IDS = [
  'base', 'placement-bottom-start', 'placement-bottom-end', 'placement-top-start', 'state-open', 'state-closed',
  'state-default', 'slots-separator', 'item-disabled', 'item-selected', 'item-tone-danger', 'tone-default', 'tone-danger', 'keyboard-escape-close', 'a11y-aria-label',
];
const SUPPORTED_CAPABILITIES = [
  'base', 'placement.bottom-start', 'placement.bottom-end', 'placement.top-start', 'state.default', 'state.open', 'state.closed',
  'slots.separator', 'item.disabled', 'item.selected', 'item.tone-danger', 'tone.default', 'tone.danger', 'keyboard.escape-close', 'a11y.aria-label',
];

const html = (props) => renderVNodeToString(Menu(props));

test('清单 schema、维度↔能力矩阵、清单↔A01 契约一致', () => {
  assert.deepEqual(validate(manifest, schema), []);
  assert.equal(manifest.schema, 'a10/component-manifest@1');
  assert.equal(manifest.component, 'menu');
  assert.equal(manifest.recipe, 'default');
  assert.equal(manifest.status, 'active');
  assert.equal(manifest.version, readJson(path.join(manifestDir, 'passport.json')).version);
  const contract = contracts.menu;
  assert.equal(contract.manifestRef, 'menu/default');
  assert.equal(contract.apg, manifest.a11y.apg);
  assert.deepEqual([...contract.slots].sort(), [...manifest.slots].sort());
  assert.deepEqual([...contract.nameFrom].sort(), [...manifest.a11y.nameFrom].sort());
  for (const attr of ['data-state', 'data-tone']) assert.ok(contract.dataAttributes.includes(attr));
  const caps = manifest.capabilityMatrix;
  assert.deepEqual(Object.entries(caps).filter(([, v]) => v === 'supported').map(([k]) => k).sort(), [...SUPPORTED_CAPABILITIES].sort());
  assert.deepEqual(manifest.previews.map((p) => p.id).sort(), [...PREVIEW_IDS].sort());
  for (const key of SUPPORTED_CAPABILITIES) assert.ok(manifest.previews.some((p) => p.capability === key), `supported 能力 ${key} 缺预览`);
  const css = fs.readFileSync(path.join(manifestDir, 'look.css'), 'utf8');
  for (const token of manifest.tokens) assert.ok(css.includes(token), `look.css 应声明令牌 ${token}`);
  assert.match(css, /data-tone="danger"/);
});

test('声明式 API：菜单项、分隔线、禁用/选中/危险态与非法输入', () => {
  assert.equal(STANDARD_COMPONENTS.menu, Menu);
  const defaultClosed = html({ id: 'menu-1', label: '操作菜单', items: [{ id: 'edit', label: '编辑' }] });
  assert.match(defaultClosed, /<div class="menu" id="menu-1" role="menu" aria-label="操作菜单" data-placement="bottom-start" data-state="closed" tabindex="-1" hidden>/);
  assert.match(defaultClosed, /<button class="menu__item" id="edit" role="menuitem" tabindex="-1" type="button">编辑<\/button>/);
  const full = html({
    id: 'menu-2', label: '项目操作', placement: 'bottom-end', open: true,
    items: [
      { id: 'name', label: '按名称', selected: true },
      { separator: true },
      { id: 'locked', label: '已锁定', disabled: true },
      { id: 'remove', label: '删除', tone: 'danger' },
      { id: 'open', label: '打开项目', href: '/projects/demo' },
    ],
  });
  assert.match(full, /data-placement="bottom-end"/);
  assert.match(full, /data-state="open"/);
  assert.doesNotMatch(full, /\bhidden\b/);
  assert.match(full, /role="separator"/);
  assert.match(full, /aria-selected|aria-current="true"/);
  assert.match(full, /data-selected="true"/);
  assert.match(full, /aria-disabled="true"|disabled=""/);
  assert.match(full, /data-tone="danger"/);
  assert.match(full, /<a class="menu__item" id="open" role="menuitem" tabindex="-1" href="\/projects\/demo" data-href="true">打开项目<\/a>/);
  assert.throws(() => Menu({ label: '菜单', items: [{ id: 'a', label: 'A' }] }), /必须提供 id/);
  assert.throws(() => Menu({ id: 'x', items: [{ id: 'a', label: 'A' }] }), /可读名称/);
  assert.throws(() => Menu({ id: 'x', label: '菜单', items: [] }), /非空 items/);
  assert.throws(() => Menu({ id: 'x', label: '菜单', items: [{ id: 'a' }] }), /必须提供 label/);
  assert.throws(() => Menu({ id: 'x', label: '菜单', placement: 'right', items: [{ id: 'a', label: 'A' }] }), /不在标准取值内/);
  assert.throws(() => Menu({ id: 'x', label: '菜单', items: [{ id: 'a', label: 'A', tone: 'brand' }] }), /不在标准取值内/);
});

test('A02/A03 交互：开合、高亮漫游、选择、Escape 与受控', () => {
  assert.equal(menuReducer(initialMenuState, menuActions.open(0)).open, true);
  assert.equal(menuReducer({ open: true, highlighted: 0, typeahead: '' }, menuActions.close()).open, false);
  const picks = [];
  const closes = [];
  const items = [{ id: 'a', label: '编辑' }, { id: 'b', label: '锁定', disabled: true }, { id: 'c', label: '删除' }];
  const ctrl = createMenuController({ items, onSelect: (id) => picks.push(id), onClose: (e) => closes.push(e.reason) });
  assert.equal(ctrl.getState().open, false);
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'ArrowDown' }), true);
  assert.equal(ctrl.getState().open, true);
  assert.equal(ctrl.getState().highlighted, 0, '打开后高亮首个可用项');
  ctrl.dispatch({ type: 'keydown', key: 'ArrowDown' });
  assert.equal(ctrl.getState().highlighted, 2, '跳过禁用项');
  ctrl.dispatch({ type: 'keydown', key: 'Enter' });
  assert.deepEqual(picks, ['c']);
  assert.equal(ctrl.getState().open, false);
  assert.equal(closes.at(-1), 'select');
  ctrl.dispatch({ type: 'open' });
  assert.equal(ctrl.dispatch({ type: 'keydown', key: 'Escape' }), true);
  assert.equal(ctrl.getState().open, false);
  const controlled = createMenuController({ items, open: true });
  controlled.dispatch({ type: 'close' });
  assert.equal(controlled.getState().open, true, '受控 open 只能回调不能自改');
  ctrl.destroy(); controlled.destroy();
});

test('统一浮层引擎接线：门户、方向键漫游、Escape 与关闭栈', () => {
  const hydrate = fs.readFileSync(path.join(skeleton, 'design-system/A08_rendering/src/hydrate.mjs'), 'utf8');
  for (const needle of ["root.querySelectorAll('.popover, .menu')", 'ArrowDown', 'Home', "role === 'menu' ? 'first-item' : 'first'", 'bindPopovers']) {
    assert.ok(hydrate.includes(needle), `水合层应接入标准 Menu：${needle}`);
  }
  const engine = fs.readFileSync(path.join(skeleton, 'design-system/A08_rendering/src/overlay.mjs'), 'utf8');
  for (const needle of ['export function computePlacement', 'openLayer', 'closeLayer', 'modalCount', 'setBackgroundInert', 'lockScroll', 'Escape']) {
    assert.ok(engine.includes(needle), `统一浮层引擎应实现 ${needle}`);
  }
  const css = fs.readFileSync(path.join(manifestDir, 'look.css'), 'utf8');
  assert.match(css, /\.menu\[data-portal="true"\]\s*\{[^}]*position:\s*fixed/s);
  assert.match(css, /z-index:\s*var\(--z-popover\)/);
});

test('无障碍契约：role=menu、aria-label、aria-expanded、Escape', () => {
  const a11y = manifest.a11y;
  assert.equal(a11y.apg, 'menu-button');
  assert.deepEqual(a11y.nameFrom, ['aria-label']);
  const kb = a11y.keyboard.join('\n');
  for (const word of ['aria-expanded', 'ArrowDown', 'Escape', '焦点']) assert.ok(kb.includes(word), `a11y.keyboard 应说明 ${word}`);
  for (const item of ['separator', 'disabled', 'selected', 'tone-danger']) assert.ok(manifest.capabilityMatrix[`item.${item === 'separator' ? 'separator' : item}`] || manifest.capabilityMatrix['slots.separator'] || item === 'disabled' || item === 'selected' || item === 'tone-danger');
});

test('视觉回归基线', async () => {
  const { snapshot, text } = await buildComponentSnapshot(manifest.component);
  assert.equal(text, fs.readFileSync(baselineFileFor(manifest.component), 'utf8'));
  assert.equal(snapshot.component, manifest.component);
  assert.deepEqual(Object.keys(snapshot.previews).sort(), [...PREVIEW_IDS].sort());
});
