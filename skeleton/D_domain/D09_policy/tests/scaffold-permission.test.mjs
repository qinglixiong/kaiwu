/**
 * D09 scaffold-master 权限套 · 等价证据（纯断言 harness，零 node: 依赖，过内核纯性门禁）。
 * control 规格＝SystemPermissionResolver.hasPermission + 菜单可见规则；candidate＝本套纯函数。
 * Golden Master 锁种子三用户；状态门；超管按 role_code bypass；双跑确定性；纯函数不改入参。
 */
import {
  SUPER_ADMIN_CODE, SCAFFOLD_MENU_TYPE, isSuperAdmin, hasPermission,
  collectPermissions, visibleMenus, buildMenuTree,
} from '../src/sets/scaffold/scaffold-permission.mjs';
import { MENUS, ROLE_MENU, activeRolesOf, roleCodesOf, userById } from './scaffold-seed.mjs';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const eq = (a, b, msg) => ok(Object.is(a, b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);
const deepEq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);

const permsOf = (userId) => collectPermissions({ roleIds: activeRolesOf(userId).map((r) => r.id), menus: MENUS, roleMenus: ROLE_MENU, roleCodes: roleCodesOf(userId) });
const menusOf = (userId) => visibleMenus({ roleIds: activeRolesOf(userId).map((r) => r.id), menus: MENUS, roleMenus: ROLE_MENU, roleCodes: roleCodesOf(userId) });

// 超管按 role_code（区别于 cool-admin 套 label/roleId）
ok(isSuperAdmin(['super_admin']), 'role_code super_admin 判超管');
ok(!isSuperAdmin(['sys_admin']), 'sys_admin 非超管');
ok(!isSuperAdmin(['admin']), 'label 含 admin 不算（套差异）');
eq(SUPER_ADMIN_CODE, 'super_admin', '超管编码');
deepEq(SCAFFOLD_MENU_TYPE, { DIR: 'dir', MENU: 'menu', BTN: 'btn' }, '菜单类型词表');

// Golden Master · admin：超管＋status1 任意权限点放行
const adminCtx = { user: userById(1), roleCodes: roleCodesOf(1), permissions: permsOf(1) };
ok(hasPermission(adminCtx, 'system:user:list'), 'admin user:list');
ok(hasPermission(adminCtx, 'system:user:remove'), 'admin user:remove');
ok(hasPermission(adminCtx, 'tool:gen:list'), 'admin gen:list');
ok(hasPermission(adminCtx, 'anything:even:unlisted'), 'admin 超管 bypass 未列权限');

// admin 收集全部启用可见菜单权限点（含按钮，13 个）
eq(permsOf(1).length, 13, 'admin 权限点数 13');
for (const p of ['system:user:list', 'system:user:add', 'system:user:edit', 'system:user:remove', 'system:role:list', 'system:menu:list', 'system:dept:list', 'system:post:list', 'system:dict:list', 'system:config:list', 'monitor:operlog:list', 'monitor:loginlog:list', 'tool:gen:list']) {
  ok(permsOf(1).includes(p), `admin 含权限点 ${p}`);
}

// admin 可见菜单 14（dir/menu 排除 btn），树根
eq(menusOf(1).length, 14, 'admin 可见菜单 14');
ok(menusOf(1).every((m) => m.menuType !== 'btn'), '可见菜单不含 btn');
deepEq(buildMenuTree(menusOf(1)).map((n) => n.id), [1, 100, 200, 300], 'admin 菜单树根');
deepEq(buildMenuTree(menusOf(1)).find((n) => n.id === 100).children.map((n) => n.id), [101, 102, 103, 104, 105, 106, 107], '系统管理子菜单');

// chensy/wumin：种子未授菜单→无权限点无可见菜单
for (const uid of [2, 3]) {
  deepEq(permsOf(uid), [], `uid${uid} 无权限点`);
  deepEq(menusOf(uid), [], `uid${uid} 无可见菜单`);
  ok(!hasPermission({ user: userById(uid), roleCodes: roleCodesOf(uid), permissions: permsOf(uid) }, 'system:user:list'), `uid${uid} 拒绝 user:list`);
}

// 状态门：停用/缺失即便超管也拒绝
ok(!hasPermission({ user: { status: 0 }, roleCodes: ['super_admin'], permissions: [] }, 'x'), '停用用户拒绝');
ok(!hasPermission({ user: null, roleCodes: ['super_admin'], permissions: [] }, 'x'), 'null 用户拒绝');
ok(!hasPermission({}, 'x'), '空 ctx 拒绝');

// 非超管：仅授予的放行
const bizCtx = { user: { status: 1 }, roleCodes: ['biz_admin'], permissions: ['system:user:list', 'system:user:edit'] };
ok(hasPermission(bizCtx, 'system:user:list'), '非超管授予 list 放行');
ok(hasPermission(bizCtx, 'system:user:edit'), '非超管授予 edit 放行');
ok(!hasPermission(bizCtx, 'system:user:remove'), '非超管未授 remove 拒绝');

// 菜单过滤：停用/不可见不进权限点与可见菜单
const menus = [
  { id: 1, parentId: 0, menuType: 'menu', permission: 'a:list', status: 1, visible: 1, sort: 1 },
  { id: 2, parentId: 0, menuType: 'menu', permission: 'b:list', status: 0, visible: 1, sort: 2 },
  { id: 3, parentId: 0, menuType: 'menu', permission: 'c:list', status: 1, visible: 0, sort: 3 },
];
deepEq(collectPermissions({ roleCodes: ['super_admin'], menus, roleMenus: [] }), ['a:list'], '停用/不可见菜单不进权限点');
deepEq(visibleMenus({ roleCodes: ['super_admin'], menus, roleMenus: [] }).map((m) => m.id), [1], '停用/不可见菜单不进可见');

// 双跑确定性＋纯函数不改入参
const snapshot = JSON.stringify(MENUS);
for (const uid of [1, 2, 3]) {
  deepEq(permsOf(uid), permsOf(uid), `uid${uid} 权限点双跑一致`);
  deepEq(menusOf(uid), menusOf(uid), `uid${uid} 可见菜单双跑一致`);
}
eq(JSON.stringify(MENUS), snapshot, 'MENUS 入参未被改');

if (failures.length) throw new Error(`D09 scaffold-master 权限套测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);