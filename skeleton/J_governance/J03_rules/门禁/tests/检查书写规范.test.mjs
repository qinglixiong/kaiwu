#!/usr/bin/env node
// 自测：检查书写规范.mjs 的 R-SEC-01 actions 解析/守卫判定（零依赖 node:test）。
// 运行：node --test skeleton/J_governance/J03_rules/门禁/tests/检查书写规范.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions } from '../检查书写规范.mjs';

function oneAction(body) {
  const src = `export default { actions: { ${body} } };`;
  const parsed = parseActions(src);
  assert.equal(parsed.found, true);
  assert.equal(parsed.parseError, null);
  assert.equal(parsed.entries.length, 1);
  return parsed.entries[0];
}

test('旧方法简写判为未迁移对象形态', () => {
  const e = oneAction(`'projects.save'({ ctx }) { return {}; }`);
  assert.match(e.reason, /未迁移为对象形态/);
});

test('迁移后对象形态 + write 守卫通过', () => {
  const e = oneAction(`'projects.save': { require: ['write', 'business'], run({ ctx }) { return {}; } }`);
  assert.equal(e.reason, null);
});

test('写动作 require[0] 非 write 判违规', () => {
  const e = oneAction(`'projects.remove': { require: ['view', 'business'], run({ ctx }) { return {}; } }`);
  assert.match(e.reason, /require\[0\] 必须为 write/);
});

test('写动作 self:true 仅 accounts.password 放行', () => {
  const bad = oneAction(`'projects.archive': { self: true, run({ ctx }) { return {}; } }`);
  assert.match(bad.reason, /不允许 self:true/);
  const ok = oneAction(`'accounts.password': { self: true, run({ ctx }) { return {}; } }`);
  assert.equal(ok.reason, null);
});

test('accounts.password 走 write 二元组也合法', () => {
  const e = oneAction(`'accounts.password': { require: ['write', 'accounts'], run({ ctx }) { return {}; } }`);
  assert.equal(e.reason, null);
});

test('读动作 view 守卫合法；缺守卫判违规', () => {
  const ok = oneAction(`'projects.list': { require: ['view', 'business'], run({ ctx }) { return {}; } }`);
  assert.equal(ok.reason, null);
  const bad = oneAction(`'projects.list': { run({ ctx }) { return {}; } }`);
  assert.match(bad.reason, /缺访问守卫/);
});

test('无 actions 块返回 found:false（handler 式 server）', () => {
  const parsed = parseActions(`export default { handler }`);
  assert.equal(parsed.found, false);
  assert.equal(parsed.entries.length, 0);
});

test('actions 括号不配对报 parseError 且不崩溃', () => {
  const parsed = parseActions(`export default { actions: { 'a': { run() {`);
  assert.equal(parsed.found, true);
  assert.ok(parsed.parseError);
});
