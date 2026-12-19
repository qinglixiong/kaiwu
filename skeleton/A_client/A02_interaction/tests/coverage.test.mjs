// 契约覆盖测试：每个 P0/P1 意图至少在这里被真实触发一次。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  createDispatcher, createFocusPolicy, createActivation, createInputBehavior,
  createSelect, createTable, createDialog, createTagList, createForm, createNavigator,
} from '../behaviors/index.mjs';

const read = (n) => JSON.parse(fs.readFileSync(new URL(`../contracts/${n}.json`, import.meta.url), 'utf8'));
const intents = read('intents');
const focus = read('focus');

function setup() {
  const log = [];
  return { dispatcher: createDispatcher({ intents: intents.intents }, (r) => log.push(r)), log, ids: () => log.map((r) => r.id) };
}

test('输入：清空与粘贴发出契约意图', () => {
  const { dispatcher, ids } = setup();
  const input = createInputBehavior({ field: 'name', dispatcher });
  input.change('abc');
  input.clear();
  input.paste('  x  ');
  assert.deepEqual(ids(), ['input.change', 'input.clear', 'input.paste']);
});

test('下拉：展开与 Esc 收起都带原因', () => {
  const { dispatcher, ids, log } = setup();
  const select = createSelect({ field: 'city', dispatcher, options: [{ value: 'a' }] });
  select.open();
  select.escape();
  assert.deepEqual(ids(), ['select.open', 'select.close']);
  assert.equal(log[1].payload.reason, 'escape');
});

test('表格：行焦点、移动、打开、勾选、翻页全部走意图', () => {
  const { dispatcher, ids, log } = setup();
  const table = createTable({ rows: [{ id: 'r1' }, { id: 'r2' }], pageSize: 1, total: 3, dispatcher });
  table.focus(0);
  table.move('next');
  table.activate();
  table.select({ additive: true });
  table.nextPage();
  assert.deepEqual(ids(), ['table.row.focus', 'table.row.move', 'table.row.activate', 'table.row.select', 'table.page.change']);
  assert.equal(log[4].payload.page, 2);
});

test('标签：点击与移除', () => {
  const { dispatcher, ids } = setup();
  const tags = createTagList({ tags: [{ id: 't1' }], dispatcher });
  tags.activate('t1');
  tags.remove('t1');
  assert.deepEqual(ids(), ['tag.activate', 'tag.remove']);
});

test('表单：提交与重置，提交中不重复', () => {
  const { dispatcher, ids } = setup();
  const form = createForm({ id: 'f1', dispatcher });
  form.submit({ source: 'keyboard' });
  form.setSubmitting(true);
  assert.equal(form.submit(), null);
  form.setSubmitting(false);
  form.reset();
  assert.deepEqual(ids(), ['form.submit', 'form.reset']);
});

test('导航：程序跳转不受未保存守卫拦截', () => {
  const { dispatcher, ids, log } = setup();
  const nav = createNavigator({ dispatcher, isDirty: () => true });
  assert.equal(nav.request('/a').blocked, true);
  nav.request('/b', { reason: 'program' });
  assert.deepEqual(ids(), ['navigation.request']);
  assert.equal(log[0].payload.to, '/b');
});

test('焦点：页面提供跳过链接，标签组可环绕', () => {
  const policy = createFocusPolicy(focus);
  assert.deepEqual(policy.skipLinks('page').map((l) => l.to), ['main', 'nav']);
  assert.equal(policy.rovingStep('tag.list', 0, 'prev', 2), 1);
});

test('按钮：辅助技术触发来源为 assistive', () => {
  const { dispatcher, log } = setup();
  const button = createActivation({ id: 'save', dispatcher });
  button.activate({ source: 'assistive' });
  assert.equal(log[0].payload.source, 'assistive');
  assert.equal(button.keyDown('enter').preventDefault, false);
});

test('对话框：可关闭时 Esc 关闭并带原因', () => {
  const { dispatcher, ids, log } = setup();
  const dialog = createDialog({ id: 'd', dispatcher });
  dialog.open({ trigger: 'keyboard' });
  dialog.requestClose('escape');
  assert.deepEqual(ids(), ['dialog.open', 'dialog.close']);
  assert.equal(log[1].payload.reason, 'escape');
});
