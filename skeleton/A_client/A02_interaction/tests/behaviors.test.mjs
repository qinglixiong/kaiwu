// A02 交互行为测试：只测纯逻辑，不需要浏览器。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  createDispatcher, createKeyboardRouter, createFocusPolicy, createActivation,
  createInputBehavior, sanitizePaste, createSelect, createTable, createDialog,
  createTagList, createNavigator,
} from '../behaviors/index.mjs';

const read = (name) => JSON.parse(fs.readFileSync(new URL(`../contracts/${name}.json`, import.meta.url), 'utf8'));
const intents = read('intents');
const keys = read('keys');
const focus = read('focus');
const contracts = { intents: intents.intents };

function setup() {
  const log = [];
  const dispatcher = createDispatcher(contracts, (r) => log.push(r));
  return { dispatcher, log };
}

test('分发器：未登记意图与非法载荷必须拒绝', () => {
  const { dispatcher } = setup();
  assert.throws(() => dispatcher.dispatch('button.click', { id: 'a', source: 'pointer' }), /未登记意图/);
  assert.throws(() => dispatcher.dispatch('button.activate', { id: 'a' }), /缺必填字段 source/);
  assert.throws(() => dispatcher.dispatch('button.activate', { id: 'a', source: 'robot' }), /不在枚举内/);
  assert.throws(() => dispatcher.dispatch('button.activate', { id: 'a', source: 'pointer', extra: 1 }), /未声明字段/);
});

test('键盘：对话框优先级高于输入框，Esc 先关对话框', () => {
  const router = createKeyboardRouter({
    keys,
    conditions: { dialogOpen: true, valueNotEmpty: true },
  });
  const hit = router.handle({ key: 'Escape' });
  assert.equal(hit.scope, 'dialog');
  assert.equal(hit.intent, 'dialog.close');
  assert.deepEqual(hit.payload, { reason: 'escape' });
  assert.equal(hit.preventDefault, true);
});

test('键盘：输入法组合中 Enter 不提交', () => {
  const routing = createKeyboardRouter({
    keys,
    conditions: { notComposing: false, focusInForm: true },
  });
  assert.equal(routing.handle({ key: 'Enter' }), null);
});

test('键盘：空格归一化为 space，触发勾选并阻止滚动', () => {
  const router = createKeyboardRouter({ keys, conditions: { rowFocused: true } });
  const hit = router.handle({ key: ' ' });
  assert.equal(hit.intent, 'table.row.select');
  assert.deepEqual(hit.payload, { additive: true });
  assert.equal(hit.preventDefault, true);
});

test('键盘：问号打开快捷键面板，且 Shift 不重复叠加', () => {
  const router = createKeyboardRouter({ keys, conditions: { focusNotInInput: true } });
  const hit = router.handle({ key: '?', shift: true });
  assert.equal(hit.intent, 'help.shortcuts.open');
});

test('焦点：破坏性对话框初始焦点给取消，陷阱环绕，归还触发元素', () => {
  const policy = createFocusPolicy(focus);
  assert.equal(policy.initialTarget('dialog', { destructive: true }), 'cancel');
  assert.equal(policy.initialTarget('dialog', { destructive: false }), 'first-focusable');
  assert.equal(policy.trapStep('dialog', 2, 3), 0);
  assert.equal(policy.trapStep('dialog', 0, 3, { shift: true }), 2);
  assert.equal(policy.restoreTarget('dialog', { trigger: 'btn-open' }), 'btn-open');
  assert.equal(policy.needsInert('dialog'), true);
});

test('焦点：roving 环绕与边界停住', () => {
  const policy = createFocusPolicy(focus);
  assert.equal(policy.rovingStep('select.popup', 2, 'next', 3), 0);
  assert.equal(policy.rovingStep('select.popup', 0, 'prev', 3), 2);
  assert.equal(policy.rovingStep('table', 2, 'next', 3, { wrap: false }), 2);
  assert.equal(policy.rovingStep('table', 0, 'prev', 3, { wrap: false }), 0);
});

test('按钮：禁用不触发，等待中不重复，空格阻止滚动', () => {
  const { dispatcher, log } = setup();
  const button = createActivation({ id: 'save', dispatcher });
  button.activate({ source: 'pointer' });
  assert.equal(log.length, 1);

  button.setLoading(true);
  assert.equal(button.activate(), null);
  button.setLoading(false);
  button.setDisabled(true);
  assert.equal(button.keyDown('space').preventDefault, false);
  assert.equal(log.length, 1);
});

test('输入：组合输入中不提交，粘贴清洗并截断', () => {
  const { dispatcher, log } = setup();
  const input = createInputBehavior({ field: 'phone', dispatcher, maxLength: 5 });
  input.beginComposition();
  input.change('138', { composing: true });
  assert.equal(log[0].payload.composing, true);
  assert.equal(input.commit(), null);

  input.endComposition();
  input.commit({ source: 'enter' });
  assert.equal(log[1].payload.value, '138');

  assert.deepEqual(sanitizePaste('  a\u0000b  '), { text: 'ab', truncated: false });
  assert.deepEqual(sanitizePaste('a\n\n\nb'), { text: 'a b', truncated: false });
  assert.deepEqual(sanitizePaste('abcdef', { maxLength: 3 }), { text: 'abc', truncated: true });
});

test('下拉：移动跳过禁用项并环绕，确认发出 change 后收起', () => {
  const { dispatcher, log } = setup();
  const select = createSelect({
    field: 'city',
    dispatcher,
    options: [{ value: 'a' }, { value: 'b', disabled: true }, { value: 'c' }],
  });
  select.move('next');
  assert.equal(select.isOpen(), true);
  assert.equal(select.highlighted().value, 'a');
  select.move('next');
  assert.equal(select.highlighted().value, 'c');
  select.move('next');
  assert.equal(select.highlighted().value, 'a');

  select.confirm();
  const change = log.find((r) => r.id === 'select.change');
  assert.equal(change.payload.value, 'a');
  assert.equal(select.isOpen(), false);
});

test('表格：行焦点到边界停住，排序三态循环，翻页夹紧', () => {
  const { dispatcher, log } = setup();
  const table = createTable({ rows: [{ id: 'r1' }, { id: 'r2' }], pageSize: 10, total: 25, dispatcher });
  table.move('prev');
  assert.equal(table.focused().id, 'r1');
  table.move('last');
  assert.equal(table.focused().id, 'r2');
  table.move('next');
  assert.equal(table.focused().id, 'r2');

  table.sort('name');
  table.sort('name');
  table.sort('name');
  const sorts = log.filter((r) => r.id === 'table.sort').map((r) => r.payload.direction);
  assert.deepEqual(sorts, ['asc', 'desc', 'none']);

  table.setPage(99);
  assert.equal(table.page(), 3);
  table.setPage(0);
  assert.equal(table.page(), 1);
});

test('表格：增量勾选可撤销，非增量清空其它选择', () => {
  const { dispatcher } = setup();
  const table = createTable({ rows: [{ id: 'r1' }, { id: 'r2' }], dispatcher });
  table.select({ additive: true });
  assert.deepEqual(table.selected(), ['r1']);
  table.select({ additive: true });
  assert.deepEqual(table.selected(), []);
  table.move('next');
  table.select({ additive: true });
  table.focus(0);
  table.select({ additive: false });
  assert.deepEqual(table.selected(), ['r1']);
});

test('对话框：不可关闭时 Esc 无效，确认与取消走不同意图', () => {
  const { dispatcher, log } = setup();
  const policy = createFocusPolicy(focus);
  const dialog = createDialog({ id: 'd1', dispatcher, dismissible: false, destructive: true, focusPolicy: policy });
  dialog.open({ trigger: 'pointer' });
  assert.equal(dialog.requestClose('escape'), null);
  dialog.confirm();
  dialog.cancel();
  const ids = log.map((r) => r.id);
  assert.deepEqual(ids, ['dialog.open', 'dialog.confirm', 'dialog.cancel']);
  assert.equal(dialog.initialFocus(), 'cancel');
});

test('标签：移除后焦点交给后一个，末位交前一个', () => {
  const { dispatcher } = setup();
  const tags = createTagList({ tags: [{ id: 't1' }, { id: 't2' }, { id: 't3' }], dispatcher });
  assert.equal(tags.remove('t2').nextFocus, 't3');
  assert.equal(tags.remove('t3').nextFocus, 't1');
  assert.equal(tags.ids().length, 1);
});

test('导航：有未保存内容先拦截，确认后放行', () => {
  const { dispatcher, log } = setup();
  let dirty = true;
  const nav = createNavigator({ dispatcher, isDirty: () => dirty });
  const blocked = nav.request('/next');
  assert.equal(blocked.blocked, true);
  assert.equal(log.length, 0);

  dirty = false;
  nav.proceed();
  assert.equal(log[0].payload.to, '/next');
  assert.equal(log[0].payload.reason, 'link');
});
