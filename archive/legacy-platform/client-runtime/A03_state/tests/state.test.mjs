// A03 状态层单测：四个切片 + A02 意图翻译 + 资源 thunk + 选择器
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createAppStore,
  rootReducer,
  selectionActions,
  formActions,
  sessionActions,
  resourceActions,
  intentToActions,
  STATE_INTENT_IDS,
  loadResource,
  saveEntity,
  removeEntity,
  submitForm,
  selectSelectedIds,
  selectPrimaryId,
  selectSelectedEntities,
  selectFormValues,
  selectFormErrors,
  selectFormDirty,
  selectCanSubmit,
  selectIsSubmitting,
  selectSubmitError,
  selectResource,
  selectResourceRows,
  selectIsAuthenticated,
  selectUser,
} from '../src/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

test('A03 消费的每个意图 id 都存在于 A02 冻结契约（只读契约对缝）', () => {
  const dist = path.resolve(here, '../../../design-system/A02_interaction/dist/interaction-contracts.json');
  const contract = JSON.parse(fs.readFileSync(dist, 'utf8'));
  const ids = new Set(contract.intents.map((i) => i.id));
  assert.ok(STATE_INTENT_IDS.length >= 6);
  for (const id of STATE_INTENT_IDS) assert.ok(ids.has(id), `A03 使用了 A02 契约里不存在的意图：${id}`);
  // 载荷字段必须被契约声明（防止自造载荷字段）
  const payloadFields = new Map(contract.intents.map((i) => [i.id, new Set(Object.keys(i.payload ?? {}))]));
  assert.ok(payloadFields.get('input.change').has('field'));
  assert.ok(payloadFields.get('input.change').has('composing'));
  assert.ok(payloadFields.get('input.paste').has('truncated'));
  assert.ok(payloadFields.get('table.row.select').has('additive'));
});

test('非状态层意图不翻译（交给 A04），未知意图返回空数组', () => {
  assert.deepEqual(intentToActions({ id: 'dialog.open', payload: { dialogId: 'd1', trigger: 'help' } }), []);
  assert.deepEqual(intentToActions({ id: 'navigation.request', payload: { to: '/x' } }), []);
  assert.deepEqual(intentToActions({ id: 'nope.unknown', payload: {} }), []);
  assert.deepEqual(intentToActions(null), []);
});

test('input.* 意图进入表单切片：change/commit/clear/paste，组合输入不丢 composing', () => {
  const store = createAppStore();
  store.dispatch(intentToActions({ id: 'input.change', payload: { field: 'title', value: '铜线', composing: true } })[0]);
  assert.deepEqual(selectFormValues(store.getState()), { title: '铜线' });
  assert.equal(store.getState().form.fields.title.composing, true);
  assert.equal(selectFormDirty(store.getState()), true);
  store.dispatch(intentToActions({ id: 'input.commit', payload: { field: 'title', value: '铜线 2.5', source: 'enter' } })[0]);
  assert.equal(store.getState().form.fields.title.composing, false);
  assert.equal(store.getState().form.fields.title.touched, true);
  assert.equal(selectFormValues(store.getState()).title, '铜线 2.5');
  store.dispatch(intentToActions({ id: 'input.paste', payload: { field: 'note', text: '下划线_测试', truncated: false } })[0]);
  assert.equal(selectFormValues(store.getState()).note, '下划线_测试');
  store.dispatch(intentToActions({ id: 'input.clear', payload: { field: 'note' } })[0]);
  assert.equal(selectFormValues(store.getState()).note, '');
});

test('表单生命周期：校验错误门控提交、提交中/成功/失败、重置还原初值', async () => {
  const store = createAppStore();
  store.dispatch(formActions.setValues({ title: '旧标题', amount: '100' }));
  assert.equal(selectFormDirty(store.getState()), false);
  store.dispatch(formActions.change('title', '新标题'));
  assert.equal(selectFormDirty(store.getState()), true);
  store.dispatch(formActions.setFieldError('title', '标题不能为空'));
  assert.deepEqual(selectFormErrors(store.getState()), { title: '标题不能为空' });
  assert.equal(selectCanSubmit(store.getState()), false);
  store.dispatch(formActions.setFieldError('title', null));
  assert.equal(selectCanSubmit(store.getState()), true);

  let resolveSubmit;
  const pending = store.dispatch(submitForm({ submit: () => new Promise((r) => { resolveSubmit = r; }) }));
  assert.equal(selectIsSubmitting(store.getState()), true);
  assert.equal(selectCanSubmit(store.getState()), false);
  resolveSubmit('ok');
  assert.equal(await pending, 'ok');
  assert.equal(selectIsSubmitting(store.getState()), false);

  await assert.rejects(
    store.dispatch(submitForm({ submit: async () => { throw new Error('别人先改了（409）'); } })),
    /409/,
  );
  assert.equal(selectSubmitError(store.getState()), '别人先改了（409）');

  store.dispatch(formActions.reset());
  assert.equal(selectFormValues(store.getState()).title, '旧标题');
  assert.equal(selectFormDirty(store.getState()), false);
});

test('选中切片：单选/多选切换/聚焦/清空', () => {
  const store = createAppStore();
  store.dispatch(intentToActions({ id: 'table.row.select', payload: { rowId: 'n1', additive: false } })[0]);
  assert.deepEqual(selectSelectedIds(store.getState()), ['n1']);
  assert.equal(selectPrimaryId(store.getState()), 'n1');
  store.dispatch(intentToActions({ id: 'table.row.select', payload: { rowId: 'n2', additive: true } })[0]);
  assert.deepEqual(selectSelectedIds(store.getState()), ['n1', 'n2']);
  assert.equal(selectPrimaryId(store.getState()), 'n2');
  store.dispatch(selectionActions.toggle('n1', true));
  assert.deepEqual(selectSelectedIds(store.getState()), ['n2']);
  store.dispatch(selectionActions.set(['a', 'b', 'a'], 'b'));
  assert.deepEqual(selectSelectedIds(store.getState()), ['a', 'b']);
  store.dispatch(selectionActions.clear());
  assert.deepEqual(selectSelectedIds(store.getState()), []);
  assert.equal(selectPrimaryId(store.getState()), null);
});

test('选择器：未变化时派生引用稳定（不误触发订阅）；选中实体按行过滤', () => {
  const store = createAppStore();
  const state = rootReducer(undefined, { type: '@@store/INIT' });
  assert.equal(selectFormValues(store.getState()), selectFormValues(store.getState()));
  assert.equal(selectFormErrors(store.getState()), selectFormErrors(store.getState()));
  store.dispatch(resourceActions.success('todos', { rows: [{ id: '1' }, { id: '2' }] }));
  const pick = selectSelectedEntities('todos');
  store.dispatch(selectionActions.set(['2'], '2'));
  assert.deepEqual(pick(store.getState()), [{ id: '2' }]);
  assert.equal(pick(store.getState()), pick(store.getState()));
  assert.ok(state);
});

test('会话切片：登录/退出/过期', () => {
  const store = createAppStore();
  assert.equal(selectIsAuthenticated(store.getState()), false);
  store.dispatch(sessionActions.signIn({ id: 'u1', name: '张三' }));
  assert.equal(selectIsAuthenticated(store.getState()), true);
  assert.deepEqual(selectUser(store.getState()), { id: 'u1', name: '张三' });
  store.dispatch(sessionActions.expired('凭证失效'));
  assert.equal(selectIsAuthenticated(store.getState()), false);
  assert.equal(store.getState().session.error, '凭证失效');
  store.dispatch(sessionActions.signIn({ id: 'u1' }));
  store.dispatch(sessionActions.signOut());
  assert.equal(selectUser(store.getState()), null);
});

test('资源切片 + thunk：注入的 source 可替换；加载成功/失败/保存失效/删除失效', async () => {
  const calls = [];
  const fakeSource = {
    async list(query) { calls.push(['list', query]); return { rows: [{ id: '1', title: '铜线' }], nextCursor: 'c1' }; },
    async save(entity, options) { calls.push(['save', entity, options]); if (entity.id === 'bad') throw new Error('冲突'); },
    async remove(id) { calls.push(['remove', id]); },
  };
  const store = createAppStore();
  await store.dispatch(loadResource({ key: 'todos', source: fakeSource, query: { limit: 10 } }));
  assert.equal(store.getState().resources.todos.status, 'success');
  assert.deepEqual(selectResourceRows('todos')(store.getState()).map((r) => r.id), ['1']);
  assert.equal(selectResource('todos')(store.getState()).nextCursor, 'c1');

  await store.dispatch(saveEntity({ source: fakeSource, entity: { id: '2', title: '开关' }, options: { expectVersion: 1 }, invalidates: ['todos'] }));
  assert.equal(store.getState().resources.todos.status, 'idle', '保存成功后相关资源被失效');
  assert.equal(calls[1][2].expectVersion, 1);

  await assert.rejects(store.dispatch(saveEntity({ source: fakeSource, entity: { id: 'bad' } })), /冲突/);
  await store.dispatch(removeEntity({ source: fakeSource, id: '2', invalidates: ['todos'] }));

  const failing = { async list() { throw new Error('网络异常'); } };
  await assert.rejects(store.dispatch(loadResource({ key: 'todos', source: failing })), /网络异常/);
  assert.equal(store.getState().resources.todos.status, 'error');
  assert.equal(store.getState().resources.todos.error, '网络异常');
});

test('状态层纯性：源码不碰 DOM/浏览器存储/网络（只读输入、只发动作）', () => {
  const srcDir = path.resolve(here, '../src');
  for (const name of fs.readdirSync(srcDir)) {
    if (!name.endsWith('.mjs')) continue;
    const text = fs.readFileSync(path.join(srcDir, name), 'utf8');
    for (const banned of [/\bdocument\s*\./, /\bwindow\s*\./, /\blocalStorage\b/, /\bfetch\s*\(/, /\bnew\s+Date\s*\(/, /\bDate\s*\.now\b/, /\bMath\s*\.random\b/]) {
      assert.equal(banned.test(text), false, `${name} 出现越界 API：${banned}`);
    }
    for (const m of text.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      assert.ok(m[1].startsWith('./'), `${name} 只能依赖本层：${m[1]}`);
    }
  }
});