/** 项目级单测：契约、三角色权限视图、菜单树与前端纯函数（不依赖平台宿主）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.ts';
import type { AdminUser } from '../backend/types.d.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();
const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8')) as {
  OK_CODE: number; ERR_CODE: number; MENU_TYPES: number[];
};
const errorCodes = JSON.parse(await readFile(join(root, 'contracts/error-codes.json'), 'utf8')) as Record<string, string>;
const typesDecl = await readFile(join(root, 'contracts/types.d.ts'), 'utf8');

/** 构建产物（dist/*.mjs）在类型层按对应源码模块取类型，运行期由 Node 直接加载。 */
const loadDist = <T>(specifier: string): Promise<T> => import(specifier) as Promise<T>;
const { USERS, ROLES, MENUS, permissionViewOf, snapshot, restore } = await loadDist<typeof import('../backend/data.ts')>('../backend/dist/data.mjs');
const vm = await loadDist<typeof import('../frontend/view-model.ts')>('../frontend/dist/view-model.mjs');
const render = await loadDist<typeof import('../frontend/render.ts')>('../frontend/dist/render.mjs');

const userOf = (name: string): AdminUser => {
  const user = USERS.find((u) => u.username === name);
  if (!user) throw new Error(`未找到用户：${name}`);
  return user;
};

test('contracts 仅含声明且彼此一致', () => {
  for (const code of Object.values(errorCodes)) assert.ok(typesDecl.includes(`'${code}'`), `ErrorCode 缺少 ${code}`);
  for (const name of ['ErrorCode', 'CoolUser', 'MenuNode', 'Role', 'PermMenu', 'ApiEnvelope', 'HealthData']) {
    assert.ok(typesDecl.includes(name), `types.d.ts 缺少 ${name}`);
  }
  assert.equal(constants.OK_CODE, 1000);
  assert.equal(constants.ERR_CODE, 1001);
  assert.deepEqual(constants.MENU_TYPES, [0, 1, 2]);
});

test('权限视图：三角色差异与菜单树', () => {
  const admin = permissionViewOf(userOf('admin'));
  assert.equal(admin.isAdmin, true);
  assert.ok(admin.perms.includes('base:sys:user:add'));
  assert.ok(admin.perms.includes('base:sys:role:page'));
  const operation = permissionViewOf(userOf('operation'));
  assert.equal(operation.isAdmin, false);
  assert.deepEqual([...operation.perms].sort(), ['base:sys:menu:page', 'base:sys:role:page', 'base:sys:user:add', 'base:sys:user:page']);
  const ordinary = permissionViewOf(userOf('user'));
  assert.deepEqual(ordinary.perms, ['base:sys:user:page']);
  const names = admin.menuTree.map((m) => m.name);
  for (const n of ['系统管理', '数据管理', '扩展管理', '用户管理', '框架教程']) assert.ok(names.includes(n));
  const sys = admin.menuTree.find((m) => m.name === '系统管理');
  assert.ok(sys);
  const auth = sys.children.find((m) => m.name === '权限管理');
  assert.ok(auth);
  for (const n of ['用户列表', '菜单列表', '角色列表']) assert.ok(auth.children.some((c) => c.name === n));
  const userSys = permissionViewOf(userOf('user')).menuTree.find((m) => m.name === '系统管理');
  assert.ok(userSys);
  const firstChild = userSys.children[0];
  assert.ok(firstChild);
  assert.deepEqual(firstChild.children.map((m) => m.name), ['用户列表']);
  assert.equal(ROLES.length, 3);
  assert.equal(MENUS.length, 35);
});

test('本地持久化快照与恢复', () => {
  const snap = snapshot();
  assert.equal(snap.USERS.length, USERS.length);
  const original = USERS.length;
  USERS.push({
    id: 9999, username: 'tmp', password: 'p', nickName: '临时',
    name: '临时', avatar: '', roleIds: [3], departmentId: 1, status: 1, createTime: '2025-01-01 00:00:00',
  });
  restore(snap);
  assert.equal(USERS.length, original);
});

test('前端纯函数：菜单展平与 HTML 转义', () => {
  const view = permissionViewOf(userOf('admin'));
  const flat = vm.flattenMenu(view.menuTree);
  assert.ok(flat.length > 20);
  assert.equal(vm.can(['*'], 'any:perm'), true);
  assert.equal(vm.can(['base:sys:user:page'], 'base:sys:user:add'), false);
  const model = vm.createViewModel({
    user: { id: 1, username: 'admin', name: '超管', nickName: '<script>x</script>' },
    perms: ['*'], menuTree: view.menuTree, activePage: 'home',
    data: { dashboard: { totalUsers: 20110, visits: 142, payments: 9757, sales: 3198601, hotGoods: [] } },
    banner: null, error: null,
  });
  const html = render.renderPage(model, true);
  assert.ok(html.includes('20110'));
  assert.ok(!html.includes('<script>x</script>'));
  assert.ok(html.includes('&lt;script&gt;x&lt;/script&gt;'));
  assert.equal(html, render.renderPage(model, true));
});
