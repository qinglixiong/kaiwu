/** 项目级单测：契约一致性 + RBAC 内核 + 本地持久化服务（不依赖平台宿主）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.ts';
import type { Role, UserInfo } from '../contracts/types.d.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();

const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8')) as { ROLE_PERMISSIONS: Record<string, string[]>; ROLES: string[]; NAV_ITEMS: unknown[] };
const errorCodes = JSON.parse(await readFile(join(root, 'contracts/error-codes.json'), 'utf8')) as Record<string, string>;
const typesDecl = await readFile(join(root, 'contracts/types.d.ts'), 'utf8');

async function importDist<T>(specifier: string): Promise<T> {
  return (await import(specifier)) as T;
}

const { can, visibleNav, permissionsOf, ROLES, NAV_ITEMS } = await importDist<typeof import('../backend/policy.ts')>('../backend/dist/policy.mjs');
const { createStore } = await importDist<typeof import('../backend/store.ts')>('../backend/dist/store.mjs');
const { createAppState } = await importDist<typeof import('../backend/service.ts')>('../backend/dist/service.mjs');
const vm = await importDist<typeof import('../frontend/view-model.ts')>('../frontend/dist/view-model.mjs');
const render = await importDist<typeof import('../frontend/render.ts')>('../frontend/dist/render.mjs');

test('contracts 仅含声明且彼此一致', () => {
  for (const code of Object.values(errorCodes)) assert.ok(typesDecl.includes(`'${code}'`), `ErrorCode 缺少 ${code}`);
  assert.deepEqual(constants.ROLE_PERMISSIONS.admin, ['*']);
  assert.deepEqual(ROLES, constants.ROLES);
  assert.equal(NAV_ITEMS.length, constants.NAV_ITEMS.length);
  for (const name of ['ErrorCode', 'UserInfo', 'NavItem', 'ApiOk', 'ApiErrorBody', 'HealthData']) {
    assert.ok(typesDecl.includes(name), `types.d.ts 缺少 ${name}`);
  }
});

test('RBAC 内核：三角色菜单与按钮差异', () => {
  const as = (role: Role): UserInfo => ({ id: 'u1', username: 'x', displayName: 'X', role });
  assert.deepEqual(visibleNav(as('admin')).map((i) => i.id), NAV_ITEMS.map((i) => i.id));
  assert.deepEqual(visibleNav(as('viewer')).map((i) => i.id), ['dashboard', 'users', 'reports']);
  assert.equal(visibleNav(as('viewer')).find((i) => i.id === 'users')!.children.length, 0);
  assert.ok(visibleNav(as('manager')).find((i) => i.id === 'users')!.children.length > 0);
  assert.ok(!visibleNav(as('manager')).some((i) => i.id === 'settings'));
  assert.equal(can(as('admin'), 'anything:at:all'), true);
  assert.equal(can(as('viewer'), 'user:write'), false);
  assert.equal(can(null, 'user:read'), false);
  assert.ok(permissionsOf(as('admin')).includes('*'));
});

test('服务：登录、用户 CRUD、角色变更与本地持久化', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'admin-demo-unit-'));
  try {
    const file = join(dir, 'admin-demo.json');
    const state = await createAppState(createStore(file));
    assert.equal(state.listUsers().length, 3);
    assert.equal(state.login('admin', 'wrong'), null);
    const admin = state.login('admin', 'admin123');
    assert.ok(admin && admin.user.role === 'admin');
    assert.equal(state.currentUser(admin.token)!.username, 'admin');
    const created = await state.addUser({ username: 'newbie', password: 'p', role: 'viewer', displayName: '新人' });
    assert.equal(created.role, 'viewer');
    assert.equal((await state.setUserRole('newbie', 'manager')).role, 'manager');
    const newbieLogin = state.login('newbie', 'p');
    assert.ok(newbieLogin);
    assert.equal(newbieLogin.user.role, 'manager');
    await assert.rejects(() => state.addUser({ username: 'admin', password: 'p', role: 'viewer' }), /用户已存在/);
    await assert.rejects(() => state.addUser({ username: 'x', password: 'p', role: 'superadmin' }), /角色非法/);
    await assert.rejects(() => state.removeUser('admin'), /内置管理员/);
    assert.equal(await state.removeUser('newbie'), true);
    state.logout(admin.token);
    assert.equal(state.currentUser(admin.token), null);

    // 重新启动从磁盘恢复（新增用户保留）
    const reloaded = await createAppState(createStore(file));
    const reloadedLogin = reloaded.login('admin', 'admin123');
    assert.ok(reloadedLogin);
    assert.equal(reloadedLogin.user.role, 'admin');
    assert.equal(reloaded.listUsers().length, 3);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('前端纯函数：视图模型与 HTML 渲染按权限输出并转义', () => {
  const viewer: UserInfo = { id: 'u3', username: 'viewer', displayName: '访客', role: 'viewer' };
  const model = vm.createViewModel({
    user: viewer, nav: visibleNav(viewer), perms: permissionsOf(viewer),
    users: [{ ...viewer, displayName: '<script>alert(1)</script>' }], roles: ROLES, activeNavId: 'users',
  });
  assert.equal(model.canWrite, false);
  assert.equal(vm.validateCreateUser({ username: ' ', password: 'p', role: 'viewer' }), '用户名不能为空');
  const html = render.renderApp(model);
  assert.ok(html.includes('访客'));
  assert.ok(!html.includes('新建用户'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.equal(html, render.renderApp(model));
});
