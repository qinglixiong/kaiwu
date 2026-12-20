// A03 状态层单测：store 内核（单一 store / 纯 reducer / 精确订阅 / thunk）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, combineReducers, createSelector } from '../src/store.mjs';

const counter = (state = { n: 0, tag: 'a' }, action) => {
  if (action.type === 'inc') return { ...state, n: state.n + 1 };
  if (action.type === 'same') return state;
  return state;
};
const flag = (state = { on: false }, action) => (action.type === 'toggle' ? { on: !state.on } : state);

test('单一 store：dispatch 走纯 reducer，不可变更新，状态可读', () => {
  const store = createStore(counter);
  const before = store.getState();
  assert.deepEqual(before, { n: 0, tag: 'a' });
  store.dispatch({ type: 'inc' });
  assert.equal(store.getState().n, 1);
  assert.notEqual(store.getState(), before);
  assert.equal(before.n, 0, '旧状态不得被就地修改');
});

test('订阅只在状态引用变化时通知；退订后不再通知', () => {
  const store = createStore(counter);
  let calls = 0;
  const off = store.subscribe(() => { calls += 1; });
  store.dispatch({ type: 'same' });
  assert.equal(calls, 0, '状态未变不通知');
  store.dispatch({ type: 'inc' });
  assert.equal(calls, 1);
  off();
  store.dispatch({ type: 'inc' });
  assert.equal(calls, 1);
});

test('选择器订阅：只有选中值变化才通知（精确订阅）', () => {
  const store = createStore(combineReducers({ counter, flag }));
  const seen = [];
  const off = store.select((s) => s.counter.n, (next, prev) => seen.push([prev, next]));
  store.dispatch({ type: 'toggle' }); // 只动 flag，不动 counter.n
  assert.deepEqual(seen, []);
  store.dispatch({ type: 'inc' });
  store.dispatch({ type: 'inc' });
  assert.deepEqual(seen, [[0, 1], [1, 2]]);
  off();
});

test('选择器订阅支持自定义 equals（浅比较数组）', () => {
  const store = createStore(combineReducers({ counter, flag }));
  let calls = 0;
  store.select((s) => [s.counter.n], () => { calls += 1; }, { equals: (a, b) => a.length === b.length && a.every((v, i) => v === b[i]) });
  store.dispatch({ type: 'toggle' });
  assert.equal(calls, 0);
  store.dispatch({ type: 'inc' });
  assert.equal(calls, 1);
});

test('combineReducers：未变化切片保持原引用，全未变返回原根状态', () => {
  const root = combineReducers({ counter, flag });
  const s0 = root(undefined, { type: '@@store/INIT' });
  const s1 = root(s0, { type: 'noop' });
  assert.equal(s1, s0);
  const s2 = root(s0, { type: 'inc' });
  assert.equal(s2.flag, s0.flag);
  assert.notEqual(s2.counter, s0.counter);
});

test('createSelector：输入不变不重算', () => {
  const store = createStore(combineReducers({ counter, flag }));
  let runs = 0;
  const selectDouble = createSelector([(s) => s.counter.n], (n) => { runs += 1; return n * 2; });
  assert.equal(selectDouble(store.getState()), 0);
  assert.equal(selectDouble(store.getState()), 0);
  assert.equal(runs, 1);
  store.dispatch({ type: 'toggle' });
  assert.equal(selectDouble(store.getState()), 0);
  assert.equal(runs, 1, '无关切片变化不重算');
  store.dispatch({ type: 'inc' });
  assert.equal(selectDouble(store.getState()), 2);
  assert.equal(runs, 2);
});

test('内置 thunk：异步流经 dispatch(dispatch, getState)，且 dispatch 期间禁止重入', async () => {
  const store = createStore(counter);
  await store.dispatch(async (dispatch, getState) => {
    assert.equal(getState().n, 0);
    dispatch({ type: 'inc' });
  });
  assert.equal(store.getState().n, 1);
  assert.throws(() => store.dispatch({}), /带 type/);
  const bad = createStore((state = 0, action) => (action.type === 'x' ? undefined : state));
  assert.throws(() => bad.dispatch({ type: 'x' }), /reducer 返回/);
  const reentrant = createStore((state = { ok: true }, action) => {
    if (action.type === 'evil') reentrant.dispatch({ type: 'evil' });
    return state;
  });
  assert.throws(() => reentrant.dispatch({ type: 'evil' }), /reducer 执行期间/);
});

test('replaceReducer 可热替换根 reducer（保留现状由新 reducer 接管）', () => {
  const store = createStore(counter);
  store.dispatch({ type: 'inc' });
  store.replaceReducer((state, action) => (action.type === 'reset' ? { n: 99, tag: 'b' } : state));
  store.dispatch({ type: 'reset' });
  assert.deepEqual(store.getState(), { n: 99, tag: 'b' });
});