/**
 * scaffold-master 内化演示 · API 级等价测试（消费 D09 内核的端到端行为）。
 * 锁定：登录鉴权、超管/非超管权限门、数据范围过滤、CRUD 守卫、日志统计、代码生成。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppState } from '../shared/core.mjs';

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
  assert.equal(s.login('sunhao', 'admin123'), null); // 停用账号
});

test('admin（超管/ALL）：全权限放行，可见全部 5 用户', () => {
  const s = createAppState(); const u = login(s, 'admin');
  assert.ok(s.can(u, 'system:user:list'));
  assert.ok(s.can(u, 'tool:gen:list')); // 超管 bypass
  assert.deepEqual(s.listUsers(u).map((x) => x.id), [1, 2, 3, 4, 5]);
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

test('菜单导航按角色授权差异：admin 全菜单，wumin 仅工作台/系统管理(用户/部门/字典)', () => {
  const s = createAppState();
  const adminNav = s.visibleNav(login(s, 'admin'));
  assert.deepEqual(adminNav.map((n) => n.id), [1, 100, 200, 300]);
  const wuminNav = s.visibleNav(login(s, 'wumin'));
  assert.deepEqual(wuminNav.map((n) => n.id), [1, 100]);
  const sys = wuminNav.find((n) => n.id === 100);
  assert.deepEqual(sys.children.map((n) => n.id), [101, 104, 106]);
});

test('CRUD 守卫：内置管理员禁删、部门/角色占用禁删、编码唯一', () => {
  const s = createAppState(); const admin = login(s, 'admin');
  assert.throws(() => s.removeUser(admin, 1), /内置管理员/);
  assert.throws(() => s.removeDept(admin, 6), /已关联用户/);
  assert.throws(() => s.removeRole(admin, 4), /已分配用户/);
  assert.throws(() => s.createPost(admin, { name: '重复', code: 'ceo' }), /已存在/);
  const ok = s.createPost(admin, { name: '新岗', code: 'new_post', sort: 9 });
  assert.ok(ok.id);
  assert.ok(s.updatePost(admin, ok.id, { name: '新岗改' }).id);
  assert.equal(s.removePost(admin, ok.id).ok, true);
});

test('CRUD 闭环：新增用户→编辑→重置密码→删除', () => {
  const s = createAppState(); const admin = login(s, 'admin');
  const created = s.createUser(admin, { username: 'tmpuser', nickname: '临时', password: 'admin123', deptId: 6, postId: 4, roleId: 6, status: 1 });
  assert.ok(created.id);
  assert.ok(s.updateUser(admin, created.id, { nickname: '临时改', deptId: 6 }).id);
  assert.equal(s.resetPassword(admin, created.id, 'newpass123').ok, true);
  assert.ok(s.login('tmpuser', 'newpass123')); // 新密码可登录
  assert.equal(s.removeUser(admin, created.id).ok, true);
});

test('日志统计与热力：确定性聚合，失败告警可检出', () => {
  const s = createAppState();
  const os = s.operStats('24h');
  assert.ok(os.total > 0);
  assert.equal(os.series.length, 25); // 24h 按小时 25 桶
  const ls = s.loginStats('7d');
  assert.ok(ls.total > 0);
  const heat = s.loginHeatmap(30);
  assert.ok(heat.cells.length > 0);
  assert.ok(heat.anomalies.some((a) => a.key === '10.0.0.99')); // guest 失败源
});

test('代码生成：导入→7 文件预览→文件映射', () => {
  const s = createAppState(); const admin = login(s, 'admin');
  const imp = s.genImport(admin, ['biz_product']);
  assert.equal(imp.imported, 1);
  const pv = s.genPreview(imp.ids[0]);
  assert.equal(pv.files.length, 7);
  assert.equal(pv.activeFile, 'BizProductController.java');
  assert.ok(pv.code.includes('class BizProductController'));
  const files = s.genFiles(imp.ids[0]);
  assert.equal(Object.keys(files).length, 7);
  assert.ok(Object.keys(files).some((k) => k.endsWith('BizProductController.java')));
  const again = s.genImport(admin, ['biz_product']); // 重复导入幂等：返回已有 id，不新建
  assert.deepEqual(again.ids, imp.ids);
});

test('双跑确定性：两次建实例同账号结果一致', () => {
  const a = createAppState(); const b = createAppState();
  const ua = login(a, 'chensy'); const ub = login(b, 'chensy');
  assert.deepEqual(a.listUsers(ua), b.listUsers(ub));
  assert.deepEqual(a.permissionsOf(ua), b.permissionsOf(ub));
  assert.deepEqual(a.operStats('24h'), b.operStats('24h'));
});
