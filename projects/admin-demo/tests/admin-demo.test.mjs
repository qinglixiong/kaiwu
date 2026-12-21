/** 管理后台演示核心测试（node:test，零依赖）。证明登录/权限/角色差异/CRUD 真实可用。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppState, NAV_ITEMS, ROLE_PERMISSIONS } from '../shared/core.mjs';

test('演示账号可登录，错误口令拒绝', () => {
  const app = createAppState();
  const ok = app.login('admin', 'admin123');
  assert.ok(ok && ok.token && ok.user.role === 'admin');
  assert.equal(app.login('admin', 'wrong'), null);
  assert.equal(app.currentUser(ok.token).username, 'admin');
  app.logout(ok.token);
  assert.equal(app.currentUser(ok.token), null);
});

test('角色差异：admin 看全菜单，viewer 看子集，manager 居中', () => {
  const app = createAppState();
  const admin = app.login('admin', 'admin123').user;
  const manager = app.login('manager', 'manager123').user;
  const viewer = app.login('viewer', 'viewer123').user;
  const ids = (u) => app.visibleNav(u).map((x) => x.id);
  assert.deepEqual(ids(admin), NAV_ITEMS.map((x) => x.id), 'admin 通配看全部');
  assert.ok(ids(manager).includes('users'), 'manager 可见用户管理');
  assert.ok(!ids(manager).includes('settings'), 'manager 不可见系统设置');
  assert.deepEqual(ids(viewer), ['dashboard', 'users', 'reports'], 'viewer 只看只读菜单');
  assert.ok(app.visibleNav(viewer).find((x) => x.id === 'users').children.length === 0, 'viewer 看不到写按钮');
  assert.ok(app.visibleNav(manager).find((x) => x.id === 'users').children.length > 0, 'manager 看到写按钮');
});

test('D09 内核判定：can / permissionsOf 走角色权限表', () => {
  const app = createAppState();
  const admin = app.login('admin', 'admin123').user;
  const viewer = app.login('viewer', 'viewer123').user;
  assert.equal(app.can(admin, 'anything:at:all'), true, 'admin 通配');
  assert.equal(app.can(viewer, 'user:read'), true, 'viewer 可读');
  assert.equal(app.can(viewer, 'user:write'), false, 'viewer 不可写');
  assert.equal(app.can(null, 'user:read'), false, '未登录拒绝');
  assert.ok(app.permissionsOf(admin).includes('*'), 'admin 权限点含通配');
});

test('用户 CRUD 与角色变更', () => {
  const app = createAppState();
  const admin = app.login('admin', 'admin123').user;
  const created = app.addUser({ username: 'newbie', password: 'p', role: 'viewer', displayName: '新人' });
  assert.equal(created.role, 'viewer');
  assert.equal(app.listUsers().length, 4, '初始 3 + 新增 1');
  assert.equal(app.setUserRole('newbie', 'manager').role, 'manager', '角色变更生效');
  assert.equal(app.login('newbie', 'p').user.role, 'manager', '重登后已是新角色');
  assert.throws(() => app.removeUser('admin'), /内置管理员/, '内置管理员不可删');
  assert.equal(app.removeUser('newbie'), true);
  assert.equal(app.listUsers().length, 3);
});

test('角色表封闭：非法角色被拒', () => {
  const app = createAppState();
  assert.throws(() => app.addUser({ username: 'x', password: 'p', role: 'superadmin' }), /角色非法/);
  assert.deepEqual(app.roles(), Object.keys(ROLE_PERMISSIONS));
});
