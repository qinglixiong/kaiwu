/**
 * scaffold-master 内化演示 · API 级等价测试（消费 D09 内核的端到端行为）。
 * 锁定：登录鉴权、超管/非超管权限门、数据范围过滤后的用户可见集（演示授权种子）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppState } from '../core.mjs';

const login = (state, username) => {
  const r = state.login(username, 'admin123');
  assert.ok(r, `${username} 应能登录`);
  return state.currentUser(r.token);
};

test('登录：正确口令放行，错误口令/停用拒绝', () => {
  const s = createAppState();
  assert.ok(s.login('admin', 'admin123'));
  assert.equal(s.login('admin', 'wrong'), null);
  assert.equal(s.login('nobody', 'admin123'), null);
});

test('admin（超管/ALL）：全权限放行，可见全部 3 用户', () => {
  const s = createAppState(); const u = login(s, 'admin');
  assert.ok(s.can(u, 'system:user:list'));
  assert.ok(s.can(u, 'tool:gen:list')); // 超管 bypass
  assert.deepEqual(s.listUsers(u).map((x) => x.id), [1, 2, 3]);
  assert.equal(s.scopeOf(u).allScope, true);
});

test('chensy（sys_admin/本部门及以下，dept5 无子）：可见用户 1,2；无代码生成权限', () => {
  const s = createAppState(); const u = login(s, 'chensy');
  assert.ok(s.can(u, 'system:user:list'));
  assert.ok(!s.can(u, 'tool:gen:list'));
  assert.deepEqual(s.scopeOf(u).deptIds, [5]);
  assert.deepEqual(s.listUsers(u).map((x) => x.id), [1, 2]);
});

test('wumin（biz_admin/本部门，dept6）：仅可见用户 3；无角色管理权限', () => {
  const s = createAppState(); const u = login(s, 'wumin');
  assert.ok(s.can(u, 'system:user:list'));
  assert.ok(!s.can(u, 'system:role:list'));
  assert.deepEqual(s.scopeOf(u).deptIds, [6]);
  assert.deepEqual(s.listUsers(u).map((x) => x.id), [3]);
});

test('菜单导航按角色授权差异：admin 全菜单，wumin 仅工作台/用户/部门/字典', () => {
  const s = createAppState();
  const adminNav = s.visibleNav(login(s, 'admin'));
  assert.deepEqual(adminNav.map((n) => n.id), [1, 100, 200, 300]);
  const wuminNav = s.visibleNav(login(s, 'wumin'));
  // biz_admin 演示授权 [1,100,101,104,106] → 根：工作台(1)、系统管理(100，含用户101/部门104/字典106)
  assert.deepEqual(wuminNav.map((n) => n.id), [1, 100]);
  const sys = wuminNav.find((n) => n.id === 100);
  assert.deepEqual(sys.children.map((n) => n.id), [101, 104, 106]);
});

test('双跑确定性：两次建实例同账号结果一致', () => {
  const a = createAppState(); const b = createAppState();
  const ua = login(a, 'chensy'); const ub = login(b, 'chensy');
  assert.deepEqual(a.listUsers(ua), b.listUsers(ub));
  assert.deepEqual(a.permissionsOf(ua), b.permissionsOf(ub));
});