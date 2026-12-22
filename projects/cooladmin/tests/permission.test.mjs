/** 内化版 CoolAdmin · 权限视图测试（node:test，零依赖）。走 D09 内核验证三角色差异。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { USERS, permissionViewOf } from '../shared/data.mjs';

const u = (name) => USERS.find((x) => x.username === name);

test('超级管理员：isAdmin，权限含全部菜单项', () => {
  const v = permissionViewOf(u('admin'));
  assert.equal(v.isAdmin, true);
  assert.ok(v.perms.includes('base:sys:user:page'));
  assert.ok(v.perms.includes('base:sys:user:add'));
  assert.ok(v.perms.includes('base:sys:role:page'));
  assert.ok(v.perms.includes('base:sys:menu:page'));
});

test('运营：有用户/角色/菜单页权限与新建用户，无超管', () => {
  const v = permissionViewOf(u('operation'));
  assert.equal(v.isAdmin, false);
  const got = [...v.perms].sort().join(',');
  assert.equal(got, 'base:sys:menu:page,base:sys:role:page,base:sys:user:add,base:sys:user:page');
});

test('普通用户：只有用户页只读权限，无新建用户', () => {
  const v = permissionViewOf(u('user'));
  assert.equal(v.isAdmin, false);
  assert.deepEqual(v.perms, ['base:sys:user:page']);
  assert.ok(!v.perms.includes('base:sys:user:add'));
});

test('菜单树：根含 系统管理，系统管理下有 权限管理，权限管理下有 用户/菜单/角色 列表', () => {
  const v = permissionViewOf(u('admin'));
  const names = v.menuTree.map((m) => m.name);
  assert.ok(names.includes('系统管理'));
  assert.ok(names.includes('数据管理'));
  assert.ok(names.includes('扩展管理'));
  assert.ok(names.includes('用户管理'));
  assert.ok(names.includes('框架教程'));
  const sys = v.menuTree.find((m) => m.name === '系统管理');
  const childNames = sys.children.map((m) => m.name);
  for (const n of ['权限管理', '参数配置', '监控管理', '任务管理']) assert.ok(childNames.includes(n));
  const auth = sys.children.find((m) => m.name === '权限管理');
  const leafNames = auth.children.map((m) => m.name);
  assert.ok(leafNames.includes('用户列表'));
  assert.ok(leafNames.includes('菜单列表'));
  assert.ok(leafNames.includes('角色列表'));
});

test('普通用户菜单树：系统管理→权限管理 下只含 用户列表', () => {
  const v = permissionViewOf(u('user'));
  const top = v.menuTree.map((m) => m.name);
  assert.ok(top.includes('系统管理'));
  assert.ok(!top.includes('数据管理'));
  assert.ok(!top.includes('扩展管理'));
  const sys = v.menuTree.find((m) => m.name === '系统管理');
  assert.deepEqual(sys.children.map((m) => m.name), ['权限管理']);
  assert.deepEqual(sys.children[0].children.map((m) => m.name), ['用户列表']);
});
