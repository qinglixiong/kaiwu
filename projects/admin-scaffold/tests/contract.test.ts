/** 项目级单测：契约声明 + 权限套/数据范围 + 领域内核（纯函数，不依赖平台）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();
const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8')) as { DATA_SCOPES: string[]; MAX_PAGE_SIZE: number };
const errorCodes = JSON.parse(await readFile(join(root, 'contracts/error-codes.json'), 'utf8')) as Record<string, string>;
const typesDecl = await readFile(join(root, 'contracts/types.d.ts'), 'utf8');

async function importDist<T>(specifier: string): Promise<T> {
  return (await import(specifier)) as T;
}

const { createAppState } = await importDist<typeof import('../backend/core.ts')>('../backend/dist/core.mjs');
const { resolvePermissionSet } = await importDist<typeof import('../backend/policy.ts')>('../backend/dist/policy.mjs');
const { resolveDataScope, filterByScope } = await importDist<typeof import('../backend/data-scope.ts')>('../backend/dist/data-scope.mjs');
const logView = await importDist<typeof import('../backend/log-view.ts')>('../backend/dist/log-view.mjs');
const vm = await importDist<typeof import('../frontend/view-model.ts')>('../frontend/dist/view-model.mjs');

test('contracts 仅含声明且彼此一致', () => {
  for (const code of Object.values(errorCodes)) assert.ok(typesDecl.includes(`'${code}'`), `ErrorCode 缺少 ${code}`);
  for (const name of ['ErrorCode', 'ScaffoldUser', 'MenuNode', 'ScopeCriteria', 'Paginated', 'ApiOk', 'ApiErrorBody']) {
    assert.ok(typesDecl.includes(name), `types.d.ts 缺少 ${name}`);
  }
  assert.deepEqual(constants.DATA_SCOPES, ['ALL', 'DEPT', 'DEPT_AND_CHILD', 'CUSTOM', 'SELF']);
  assert.equal(resolvePermissionSet({}).name, 'scaffold');
  assert.equal(resolvePermissionSet({ permissionSet: 'cooladmin' }).name, 'cooladmin');
});

test('权限与数据范围：超管 ALL、部门及以下、本部门差异', () => {
  const state = createAppState(constants);
  const as = (username: string) => {
    const session = state.login(username, 'admin123');
    assert.ok(session);
    return state.currentUser(session.token);
  };
  const admin = as('admin');
  const chensy = as('chensy');
  const wumin = as('wumin');
  assert.ok(admin);
  assert.ok(chensy);
  assert.ok(wumin);
  assert.equal(state.can(admin, 'tool:gen:list'), true);
  assert.equal(state.can(chensy, 'tool:gen:list'), false);
  assert.equal(state.can(wumin, 'system:role:list'), false);
  assert.equal(state.scopeOf(admin).allScope, true);
  assert.deepEqual(state.scopeOf(chensy).deptIds, [5]);
  assert.deepEqual(state.scopeOf(wumin).deptIds, [6]);
  assert.deepEqual(state.listUsers(chensy).map((u) => u.id), [1, 2]);
  assert.deepEqual(state.listUsers(wumin).map((u) => u.id), [3]);
  assert.equal(filterByScope([{ id: 1, deptId: 5 }, { id: 2, deptId: 6 }], resolveDataScope({ user: { id: 9, deptId: 5 }, roles: [{ dataScope: 'DEPT' }], depts: [] })).length, 1);
  assert.deepEqual(state.visibleNav(admin).map((n) => n.id), [1, 100, 200, 300]);
  assert.deepEqual(state.visibleNav(wumin).find((n) => n.id === 100)!.children.map((n) => n.id), [101, 104, 106]);
});

test('CRUD 守卫、日志统计、代码生成与确定性', async () => {
  const state = createAppState(constants);
  const adminSession = state.login('admin', 'admin123');
  assert.ok(adminSession);
  const admin = state.currentUser(adminSession.token);
  assert.ok(admin);
  assert.throws(() => state.removeUser(admin, 1), /内置管理员/);
  assert.throws(() => state.removeDept(admin, 6), /已关联用户/);
  assert.throws(() => state.removeRole(admin, 4), /已分配用户/);
  const post = state.createPost(admin, { name: '新岗', code: 'new_post', sort: 9 });
  assert.ok(post.id);
  assert.equal(state.removePost(admin, post.id).ok, true);
  const created = state.createUser(admin, { username: 'tmpuser', nickname: '临时', password: 'admin123', deptId: 6, postId: 4, roleId: 6, status: 1 });
  assert.equal(state.resetPassword(admin, created.id, 'newpass123').ok, true);
  assert.ok(state.login('tmpuser', 'newpass123'));
  assert.equal(state.removeUser(admin, created.id).ok, true);
  assert.equal(state.operStats('24h').series.length, 25);
  assert.ok(state.loginHeatmap(30).anomalies.some((a) => a.key === '10.0.0.99'));
  const imp = state.genImport(admin, ['biz_product']);
  assert.equal(imp.imported, 1);
  const pv = state.genPreview(imp.ids[0]);
  assert.equal(pv.files.length, 7);
  assert.equal(state.genImport(admin, ['biz_product']).ids[0], imp.ids[0]);
  assert.equal(logView.normalizePage({ pageNum: 0, pageSize: 999 }).pageSize, constants.MAX_PAGE_SIZE);

  const dir = await mkdtemp(join(tmpdir(), 'admin-scaffold-state-'));
  try {
    const snap = state.snapshot();
    const other = createAppState(constants);
    other.restore(snap);
    assert.deepEqual(other.listUsers(admin).map((u) => u.id), state.listUsers(admin).map((u) => u.id));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('前端视图模型按权限裁剪标签页', () => {
  const adminTabs = vm.visibleTabs(['*']);
  assert.equal(adminTabs.length, vm.TABS.length);
  assert.deepEqual(vm.visibleTabs(['system:user:list']).map((t) => t.id), ['dashboard', 'users']);
  assert.ok(vm.scopeLabel({ allScope: false, deptIds: [5] }).includes('5'));
});
