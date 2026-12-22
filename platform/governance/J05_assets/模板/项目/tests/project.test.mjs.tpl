// {{projectTitle}} · 脚手架起步测试（证明 server.mjs 动作与契约声明可用）
import test from 'node:test';
import assert from 'node:assert/strict';
import server from '../server.mjs';

test('示例动作 items.list 存在且权限声明正确', () => {
  const action = server.actions['items.list'];
  assert.ok(action, '缺 items.list 动作');
  assert.deepEqual(action.require, ['view', 'business']);
  const rows = [{ id: 'item-1', name: '示例条目' }];
  const ctx = { require() {}, db: { list: (name) => (name === 'items' ? rows : []) } };
  assert.deepEqual(action.run({ ctx, input: {} }), { rows });
});
