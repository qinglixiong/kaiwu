// 行业对标回归：WCAG 2.1.4、IME 229、层级栈、导航守卫、错误兜底、APG 键位覆盖。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  createDispatcher, createKeyboardRouter, createLayerStack, createDialog,
  createNavigator, isImeKey, createTable,
} from '../behaviors/index.mjs';

const read = (n) => JSON.parse(fs.readFileSync(new URL(`../contracts/${n}.json`, import.meta.url), 'utf8'));
const intents = read('intents');
const keys = read('keys');
const patterns = read('patterns');

function setup() {
  const log = [];
  return { dispatcher: createDispatcher({ intents: intents.intents }, (r) => log.push(r)), log };
}

test('WCAG 2.1.4：单字符快捷键可关闭可改键，且声明了运行时开关', () => {
  assert.equal(keys.shortcutPolicy.disableable, true);
  assert.equal(keys.shortcutPolicy.remappable, true);
  assert.equal(keys.shortcutPolicy.runtimeCondition, 'shortcutsEnabled');
  assert.ok(intents.conditions.shortcutsEnabled);
  const question = keys.scopes.flatMap((s) => s.bindings).find((b) => b.key === '?');
  assert.equal(question.singleChar, true);
});

test('输入法：isComposing 或 keyCode 229 期间一律不路由快捷键', () => {
  const router = createKeyboardRouter({ keys, conditions: { rowFocused: true, dialogOpen: true } });
  assert.equal(isImeKey({ isComposing: true }), true);
  assert.equal(isImeKey({ keyCode: 229 }), true);
  assert.equal(router.handle({ key: 'Enter', keyCode: 229 }), null);
  assert.equal(router.handle({ key: 'Escape', isComposing: true }), null);
});

test('层级栈：Esc 只关最上层，键位只进最上层作用域', () => {
  const { dispatcher, log } = setup();
  const layers = createLayerStack();
  const first = createDialog({ id: 'd1', dispatcher, layers });
  const second = createDialog({ id: 'd2', dispatcher, layers });
  first.open();
  second.open();
  assert.deepEqual(layers.ids(), ['d1', 'd2']);

  first.requestClose('escape');
  assert.equal(log.filter((r) => r.id === 'dialog.close').length, 0);
  second.requestClose('escape');
  assert.equal(log.filter((r) => r.id === 'dialog.close')[0].payload.dialogId, 'd2');
  assert.deepEqual(layers.ids(), ['d1']);

  const router = createKeyboardRouter({ keys, conditions: { rowFocused: true, dialogOpen: true }, stack: layers });
  assert.equal(router.handle({ key: 'ArrowDown' }), null);
  assert.equal(router.handle({ key: 'Escape' }).scope, 'dialog');
  first.cancel();
  assert.deepEqual(layers.ids(), []);
});

test('导航：历史返回同样受未保存守卫拦截，确认后保留原因', () => {
  const { dispatcher, log } = setup();
  const nav = createNavigator({ dispatcher, isDirty: () => true });
  assert.equal(nav.request('/back', { reason: 'history' }).blocked, true);
  nav.proceed();
  assert.equal(log[0].payload.reason, 'history');
});

test('分发器：注入 onError 后不抛异常，返回空结果', () => {
  const errors = [];
  const dispatcher = createDispatcher({ intents: intents.intents }, null, { onError: (m) => errors.push(m) });
  assert.equal(dispatcher.dispatch('button.activate', { id: 'x' }), null);
  assert.equal(errors.length, 1);
  assert.doesNotThrow(() => dispatcher.dispatch('not.exists', {}));
});

test('APG 键位覆盖：每个组件声明的必需键都在契约里有绑定', () => {
  for (const p of patterns.patterns) {
    const owned = new Set(intents.intents.filter((it) => it.owner === p.component).map((it) => it.id));
    for (const key of p.keys) {
      const hit = keys.scopes.flatMap((s) => s.bindings).find((b) => b.key === key && owned.has(b.intent));
      assert.ok(hit, `${p.component} 缺少必需键 ${key}`);
    }
  }
});

test('对话框与表格同时存在时，模态层压住表格快捷键', () => {
  const { dispatcher, log } = setup();
  const layers = createLayerStack();
  const dialog = createDialog({ id: 'd', dispatcher, layers });
  dialog.open();
  const router = createKeyboardRouter({ keys, conditions: { rowFocused: true, dialogOpen: true }, stack: layers });
  assert.equal(router.handle({ key: 'ArrowDown' }), null);
  assert.equal(router.handle({ key: 'Escape' }).intent, 'dialog.close');
  assert.equal(log.length, 1);
});

test('表格在无覆盖层时仍可上下移动', () => {
  const { dispatcher } = setup();
  const table = createTable({ rows: [{ id: 'r1' }, { id: 'r2' }], dispatcher });
  const router = createKeyboardRouter({ keys, conditions: { rowFocused: true }, stack: createLayerStack() });
  const hit = router.handle({ key: 'ArrowDown' });
  assert.equal(hit.intent, 'table.row.move');
  table.focus(0);
  assert.equal(table.focused().id, 'r1');
});
