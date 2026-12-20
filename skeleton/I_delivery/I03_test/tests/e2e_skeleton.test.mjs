// I03 跨层端到端骨架（纯脚本全链路，无 DOM）：
// A02 意图形状 → A03 store（单向数据流/thunk）→ A06 数据访问（先 mock，后 remote）→ B07 wire → 数据源
// 场景：加载列表 → 选中行 → 表单编辑（A02 input.* 意图）→ 校验门控 → 提交保存 → 资源失效重载 → 并发修改冲突 → 不静默覆盖
// 判据：mock 直连与 remote 远程两条接线跑出同一个最终状态；输入全部经 A02 意图进 A03，本层不自造输入框。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createAppStore,
  intentToActions,
  STATE_INTENT_IDS,
  loadResource,
  saveEntity,
  submitForm,
  formActions,
  selectResourceRows,
  selectResourceStatus,
  selectSelectedIds,
  selectPrimaryId,
  selectFormValues,
  selectFormDirty,
  selectCanSubmit,
  selectIsSubmitting,
  selectSubmitError,
} from '../../../A_client/A03_state/src/index.mjs';
import {
  createMemoryDataSource,
  HttpDataSource,
  createMockFetch,
  ConflictError,
} from '../../../A_client/A06_data_access/src/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

const FIELDS = ['id', 'title', 'done', 'version'];
const seed = () => [
  { id: 't1', title: '采购铜线', done: false, version: 1 },
  { id: 't2', title: '安装开关', done: true, version: 1 },
];

/** 同一份端侧接线代码：只换注入的 source（先 mock 直连 / 后 remote 走 B07 wire） */
async function runScenario(source) {
  const store = createAppStore();
  const statuses = [];
  store.select(selectResourceStatus('todos'), (s) => statuses.push(s), { immediate: true });

  // 1) 加载列表（thunk：loading → success）
  await store.dispatch(loadResource({ key: 'todos', source, query: {} }));
  assert.equal(store.getState().resources.todos.status, 'success');
  assert.ok(statuses.includes('loading'), '加载中状态被观察');
  assert.ok(statuses.at(-1) === 'success');

  // 2) 选中行（A02 意图形状：table.row.select）
  for (const action of intentToActions({ id: 'table.row.select', payload: { rowId: 't1', additive: false } })) store.dispatch(action);
  assert.deepEqual(selectSelectedIds(store.getState()), ['t1']);
  assert.equal(selectPrimaryId(store.getState()), 't1');

  // 3) 表单编辑：全部走 A02 input.* 意图形状（change → commit → 校验门控）
  const editIntents = [
    { id: 'input.change', payload: { field: 'title', value: '采购铜线 ', composing: false } },
    { id: 'input.change', payload: { field: 'title', value: '采购铜线 2.5', composing: true } },
    { id: 'input.commit', payload: { field: 'title', value: '采购铜线 2.5', source: 'enter' } },
    { id: 'input.paste', payload: { field: 'note', text: 'pasted_备注', truncated: false } },
    { id: 'input.clear', payload: { field: 'note' } },
  ];
  for (const intent of editIntents) {
    for (const action of intentToActions(intent)) store.dispatch(action);
  }
  assert.equal(selectFormValues(store.getState()).title, '采购铜线 2.5');
  assert.equal(selectFormDirty(store.getState()), true);
  store.dispatch(formActions.setFieldError('title', '标题不能为空'));
  assert.equal(selectCanSubmit(store.getState()), false, '有校验错误不可提交');
  store.dispatch(formActions.setFieldError('title', null));
  assert.equal(selectCanSubmit(store.getState()), true);

  // 4) 提交保存（thunk：提交中 → 比较写 → 成功 → 失效 → 重载）
  const current = selectResourceRows('todos')(store.getState()).find((r) => r.id === 't1');
  assert.equal(current.version, 1);
  let submittingObserved = false;
  const off = store.select(selectIsSubmitting, (v) => { if (v) submittingObserved = true; });
  await store.dispatch(submitForm({
    submit: async () => {
      const values = selectFormValues(store.getState());
      return store.dispatch(saveEntity({
        source,
        entity: { ...current, title: values.title },
        options: { expectVersion: current.version },
        invalidates: ['todos'],
      }));
    },
    invalidates: ['todos'],
  }));
  off();
  assert.equal(submittingObserved, true, '提交中状态被观察');
  assert.equal(selectIsSubmitting(store.getState()), false);
  assert.equal(store.getState().resources.todos.status, 'idle', '提交成功后资源自动失效');
  await store.dispatch(loadResource({ key: 'todos', source, query: {} }));
  const updated = selectResourceRows('todos')(store.getState()).find((r) => r.id === 't1');
  assert.equal(updated.title, '采购铜线 2.5');
  assert.equal(updated.version, 2);
  assert.deepEqual(selectResourceRows('todos')(store.getState()).map((r) => r.id).sort(), ['t1', 't2']);
  assert.equal(selectFormDirty(store.getState()), true, '提交不改写表单内部初值（由用例决定是否重置）');

  // 5) 并发修改冲突：别人先改（version 2 → 3），我方拿旧版本 2 提交必须 409，不得静默覆盖
  const stale = { ...updated };
  await source.save({ ...stale, title: '别人改的标题' });
  let conflict = null;
  await assert.rejects(
    store.dispatch(submitForm({
      submit: async () => store.dispatch(saveEntity({
        source,
        entity: { ...stale, title: '我方旧版本覆盖' },
        options: { expectVersion: stale.version },
        invalidates: ['todos'],
      })),
    })),
    (error) => {
      conflict = error;
      return error instanceof ConflictError && error.status === 409;
    },
  );
  assert.equal(conflict.status, 409);
  assert.match(selectSubmitError(store.getState()), /版本|冲突|409/);
  await store.dispatch(loadResource({ key: 'todos', source, query: {} }));
  const afterConflict = selectResourceRows('todos')(store.getState()).find((r) => r.id === 't1');
  assert.equal(afterConflict.title, '别人改的标题', '冲突后数据保持别人写入的版本，未被静默覆盖');
  assert.equal(afterConflict.version, 3);

  return {
    statuses,
    rows: selectResourceRows('todos')(store.getState()),
    selected: selectSelectedIds(store.getState()),
    primary: selectPrimaryId(store.getState()),
    formValues: selectFormValues(store.getState()),
    formDirty: selectFormDirty(store.getState()),
    submitError: selectSubmitError(store.getState()),
    conflict: { name: conflict.name, status: conflict.status },
  };
}

test('端到端骨架 · 先 mock 直连（内存 mock store）', async () => {
  const source = createMemoryDataSource({ rows: seed(), fields: FIELDS, versioned: true });
  const result = await runScenario(source);
  assert.deepEqual(result.rows.map((r) => [r.id, r.title, r.version]), [['t1', '别人改的标题', 3], ['t2', '安装开关', 1]]);
});

test('端到端骨架 · 后接 remote（HttpDataSource → B07 wire → 同一内存源）：端侧接线 0 改动，最终状态一致', async () => {
  const backend = createMemoryDataSource({ rows: seed(), fields: FIELDS, versioned: true });
  const wireCalls = [];
  const mockFetch = createMockFetch({ todos: backend });
  const recordingFetch = async (url, init = {}) => {
    wireCalls.push(`${(init.method ?? 'GET').toUpperCase()} ${new URL(String(url)).pathname}`);
    return mockFetch(url, init);
  };
  const remote = new HttpDataSource({ baseUrl: 'http://b07.mock', resource: 'todos', fetchImpl: recordingFetch });
  const remoteResult = await runScenario(remote);
  const mockResult = await runScenario(createMemoryDataSource({ rows: seed(), fields: FIELDS, versioned: true }));
  // wire 请求序列：保存成功 1 次 PUT、别人修改 1 次 PUT、冲突尝试 1 次 PUT（409 不覆盖）
  assert.deepEqual(
    wireCalls.filter((c) => c.startsWith('PUT')),
    ['PUT /todos/t1', 'PUT /todos/t1', 'PUT /todos/t1'],
  );
  assert.ok(wireCalls.length >= 6, '远程路径确实经过 B07 wire 路由');
  // 端侧产出（除 fetch/mock 差异外）完全一致
  assert.deepEqual(remoteResult.rows, mockResult.rows);
  assert.deepEqual(remoteResult.selected, mockResult.selected);
  assert.deepEqual(remoteResult.formValues, mockResult.formValues);
  assert.equal(remoteResult.formDirty, mockResult.formDirty);
  assert.deepEqual(remoteResult.conflict, mockResult.conflict);
  assert.match(remoteResult.submitError, /版本|冲突|409/);
});

test('端到端骨架 · 换后端实现端侧不动：同一接线分别指向 mock 与 remote，最终状态一致', async () => {
  const mock = createMemoryDataSource({ rows: seed(), fields: FIELDS, versioned: true });
  const remote = new HttpDataSource({
    baseUrl: 'http://b07.mock', resource: 'todos',
    fetchImpl: createMockFetch({ todos: createMemoryDataSource({ rows: seed(), fields: FIELDS, versioned: true }) }),
  });
  const [a, b] = [await runScenario(mock), await runScenario(remote)];
  const pick = (r) => ({ rows: r.rows, selected: r.selected, primary: r.primary, formValues: r.formValues, conflict: r.conflict });
  assert.deepEqual(JSON.parse(JSON.stringify(pick(b))), JSON.parse(JSON.stringify(pick(a))));
});

test('硬约束机检：端侧代码不自造输入框，只经 A02 意图与 A10 组件契约；A01/A02/A10 文件未被改动', () => {
  // A03/A06 源码里不得出现原生表单控件或 DOM 创建
  for (const dir of ['../../../A_client/A03_state/src', '../../../A_client/A06_data_access/src']) {
    const abs = path.resolve(here, dir);
    for (const name of fs.readdirSync(abs)) {
      if (!name.endsWith('.mjs')) continue;
      const text = fs.readFileSync(path.join(abs, name), 'utf8');
      assert.equal(/<(input|textarea|select)\b/i.test(text), false, `${name} 出现自造输入控件标签`);
      assert.equal(/createElement\s*\(\s*['"](input|textarea|select)['"]/i.test(text), false, `${name} 出现自造输入控件创建`);
    }
  }
  // A03 消费的意图 id 必须全部来自 A02 冻结分发包
  const dist = JSON.parse(fs.readFileSync(path.resolve(here, '../../../A_client/A02_interaction/dist/interaction-contracts.json'), 'utf8'));
  const ids = new Set(dist.intents.map((i) => i.id));
  for (const id of STATE_INTENT_IDS) assert.ok(ids.has(id), `A03 使用了契约外意图：${id}`);
  // 输入框结构唯一源（A01）与外观唯一源（A10）仍在位且带合法 input 外壳/样式（只读核对，不改）
  const shell = fs.readFileSync(path.resolve(here, '../../../A_client/A01_view/shells/input.html'), 'utf8');
  assert.match(shell, /class="input"/);
  assert.match(shell, /class="input__field"/);
  const look = fs.readFileSync(path.resolve(here, '../../../A_client/A10_design_system/components/input/default/look.css'), 'utf8');
  assert.match(look, /\.input__field/);
  const app = fs.readFileSync(path.resolve(here, '../../../A_client/A10_design_system/components/input/default/appearance.json'), 'utf8');
  assert.match(app, /"component":\s*"input"/);
});