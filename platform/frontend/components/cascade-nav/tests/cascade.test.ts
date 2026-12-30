import assert from 'node:assert/strict';
import test from 'node:test';
import { initialCascadeState, resolveCascade, selectBrowse, selectCascade } from '../src/cascade.ts';
import type { CascadeLevelDef } from '../src/cascade.ts';

const opt = (id: string, label = id) => ({ id, label });

/** 热铁盒语义：功能(browse) › 模块(open) › 界面(open 的状态由打开路径决定)。 */
const levels: readonly CascadeLevelDef[] = [
  { id: 'fn', ariaLabel: '功能', action: 'browse', options: () => [opt('shelf', '货架'), opt('rbac', '权限')] },
  { id: 'mod', ariaLabel: '模块', action: 'open', options: (path) => path[0] === 'rbac'
    ? [opt('roles', '角色'), opt('users', '用户')]
    : [opt('goods', '商品'), opt('stock', '库存')] },
  { id: 'view', ariaLabel: '界面', action: 'browse', options: (path) => path[1] === 'users'
    ? [opt('list', '列表'), opt('detail', '详情')]
    : [opt('main', '主界面')] },
];

test('任意多级：候选由上一级决定，切换一级时更深层回到新分支首项', () => {
  let state = initialCascadeState(levels);
  assert.deepEqual(state.browse, ['shelf', 'goods', 'main']);
  assert.equal(resolveCascade(levels, state).levels[1]?.options.length, 2);

  state = selectCascade(state, levels, 0, 'rbac');
  assert.deepEqual(state.browse, ['rbac', 'roles', 'main']);
  assert.deepEqual(resolveCascade(levels, state).levels[1]?.options.map((x) => x.id), ['roles', 'users']);
});

test('browse 与 open 分离：只浏览一级不覆盖已打开的工作', () => {
  let state = initialCascadeState(levels);
  state = selectCascade(state, levels, 1, 'goods');
  assert.deepEqual(resolveCascade(levels, state).openPath, ['shelf', 'goods']);

  // 在功能栏翻到 rbac：openPath 仍指向已打开的 shelf/goods
  state = selectCascade(state, levels, 0, 'rbac');
  const view = resolveCascade(levels, state);
  assert.deepEqual(view.openPath, ['shelf', 'goods']);
  assert.equal(view.levels[0]?.honest, false);
  assert.equal(view.levels[1]?.honest, false);
  assert.equal(view.levels[1]?.opened, '');
  assert.equal(view.levels[1]?.selected, 'roles');

  // 回到 shelf/goods 的浏览路径后，诚实高亮恢复
  state = selectCascade(state, levels, 0, 'shelf');
  const back = resolveCascade(levels, state);
  assert.equal(back.levels[0]?.opened, ''); // browse 级不冒充打开态
  assert.equal(back.levels[1]?.opened, 'goods');
});

test('打开新模块会推进打开路径，且更深层候选同步切换', () => {
  let state = initialCascadeState(levels);
  state = selectCascade(state, levels, 0, 'rbac');
  state = selectCascade(state, levels, 1, 'users');
  const view = resolveCascade(levels, state);
  assert.deepEqual(view.openPath, ['rbac', 'users']);
  assert.deepEqual(view.levels[2]?.options.map((x) => x.id), ['list', 'detail']);
});

test('非法选择被拒绝，不破坏唯一真相源', () => {
  const state = initialCascadeState(levels);
  assert.equal(selectCascade(state, levels, 1, 'not-exist'), state);
  assert.equal(selectCascade(state, levels, -1, 'shelf'), state);
  assert.equal(selectCascade(state, levels, 9, 'shelf'), state);
});

test('初始深链只接受各级真实存在的选项', () => {
  const state = initialCascadeState(levels, ['rbac', 'users', 'detail']);
  assert.deepEqual(state.browse, ['rbac', 'users', 'detail']);
  const fallback = initialCascadeState(levels, ['rbac', 'goods', 'detail']);
  assert.deepEqual(fallback.browse, ['rbac', 'roles', 'main']);
});

test('全部级都是 open 时，总览式三级级联逐级决定打开路径', () => {
  const overview: readonly CascadeLevelDef[] = [
    { id: 'shell', ariaLabel: '外壳', action: 'open', options: () => [opt('console'), opt('topnav')] },
    { id: 'facet', ariaLabel: '资产面', action: 'open', options: () => [opt('theme', '主题'), opt('slot', '槽位')] },
    { id: 'item', ariaLabel: '下一级', action: 'open', options: (path) => path[1] === 'theme'
      ? [opt('light', '浅色'), opt('dark', '深色')]
      : [opt('primary-nav', '主导航'), opt('main', '主内容')] },
  ];
  let state = initialCascadeState(overview);
  assert.deepEqual(state.browse, ['console', 'theme', 'light']);
  state = selectCascade(state, overview, 1, 'slot');
  assert.deepEqual(state.browse, ['console', 'slot', 'primary-nav']);
  assert.deepEqual(resolveCascade(overview, state).openPath, ['console', 'slot', 'primary-nav']);
});

test('悬停预览只改 browse，下一列候选跟着换而打开路径不动', () => {
  let state = initialCascadeState(levels);
  state = selectCascade(state, levels, 1, 'goods');
  const preview = selectBrowse(state, levels, 0, 'rbac');
  const view = resolveCascade(levels, preview);
  assert.deepEqual(view.openPath, ['shelf', 'goods']);
  assert.equal(view.levels[0]?.selected, 'rbac');
  assert.deepEqual(view.levels[1]?.options.map((x) => x.id), ['roles', 'users']);
  assert.equal(view.levels[1]?.opened, '');
  assert.equal(view.levels[1]?.honest, false);

  // 点击 open 级确认后，open 才推进到预览分支
  const confirmed = selectCascade(preview, levels, 1, 'roles');
  assert.deepEqual(resolveCascade(levels, confirmed).openPath, ['rbac', 'roles']);
  // 非法预览不破坏状态
  assert.equal(selectBrowse(state, levels, 0, 'not-exist'), state);
});
