// Popover / Menu 纯行为测试：意图派发、开合栈与禁用项保护。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDispatcher, createPopover, createMenu } from '../behaviors/index.mjs';

const intents = JSON.parse(fs.readFileSync(new URL('../contracts/intents.json', import.meta.url), 'utf8'));

function setup() {
  const log = [];
  const dispatcher = createDispatcher({ intents: intents.intents }, (record) => log.push(record));
  return { dispatcher, log };
}

test('Popover：open/toggle/close 标准意图与 Escape 语义', () => {
  const { dispatcher, log } = setup();
  const bubble = createPopover({ id: 'pop-filters', dispatcher });
  assert.equal(bubble.open, false);
  bubble.show('pointer');
  assert.equal(bubble.open, true);
  assert.equal(log.at(-1).id, 'popover.open');
  assert.equal(log.at(-1).payload.popoverId, 'pop-filters');
  bubble.toggle('pointer');
  assert.equal(bubble.open, false);
  assert.equal(log.at(-1).id, 'popover.close');
  assert.equal(log.at(-1).payload.reason, 'trigger');
  bubble.show('keyboard');
  bubble.handleKey({ key: 'Escape' });
  assert.equal(bubble.open, false);
  assert.deepEqual(log.at(-1).payload, { popoverId: 'pop-filters', reason: 'escape' });
  assert.equal(bubble.close('outside'), null);
});

test('Menu：open/select/close 派发，禁用项与分隔线不可选', () => {
  const { dispatcher, log } = setup();
  const items = [{ id: 'edit', label: '编辑' }, { id: 'del', label: '删除', disabled: true }, { id: 'sep', separator: true }];
  const menu = createMenu({ id: 'menu-actions', dispatcher, items });
  menu.show('pointer');
  assert.equal(menu.open, true);
  assert.deepEqual(log.at(-1).payload, { menuId: 'menu-actions', trigger: 'pointer' });
  menu.toggle();
  assert.equal(menu.open, false);
  assert.equal(log.at(-1).id, 'menu.close');
  assert.equal(log.at(-1).payload.reason, 'trigger');
  menu.show('keyboard');
  assert.equal(menu.select('del'), null);
  assert.equal(menu.open, true);
  menu.select('edit');
  assert.equal(menu.open, false);
  assert.equal(log.at(-2).id, 'menu.select');
  assert.deepEqual(log.at(-2).payload, { menuId: 'menu-actions', itemId: 'edit' });
  assert.equal(log.at(-1).id, 'menu.close');
  menu.show('program');
  menu.handleKey({ key: 'Escape' });
  assert.equal(menu.open, false);
  assert.equal(log.at(-1).payload.reason, 'escape');
});

test('Menu：回车与空格随展开态切换开合', () => {
  const { dispatcher, log } = setup();
  const menu = createMenu({ id: 'menu-key', dispatcher, items: [{ id: 'a', label: 'A' }] });
  menu.handleKey({ key: 'Enter' });
  assert.equal(menu.open, true);
  assert.equal(log.at(-1).id, 'menu.open');
  assert.equal(log.at(-1).payload.trigger, 'keyboard');
  menu.handleKey({ key: ' ' });
  assert.equal(menu.open, false);
  assert.equal(log.at(-1).id, 'menu.close');
  assert.equal(log.at(-1).payload.reason, 'select');
});
