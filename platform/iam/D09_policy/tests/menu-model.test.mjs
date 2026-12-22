/** D09 菜单权限模型纯单测（等价内化 cool-admin 用户-角色-菜单模型；node --test 直接跑）。 */
import {
  MENU_TYPE,
  SUPER_ROLE_ID,
  allowedMenuIds,
  buildMenuTree,
  collectPerms,
  isAdminRole,
  isSuperRole,
  visibleMenus,
} from '../src/index.mjs';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const eq = (a, b, msg) => ok(Object.is(a, b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);

const MENUS = [
  { id: 1, parentId: null, name: '系统', perms: null, type: MENU_TYPE.DIR, orderNum: 1 },
  { id: 2, parentId: 1, name: '用户管理', perms: 'user:read', type: MENU_TYPE.MENU, orderNum: 2 },
  { id: 3, parentId: 2, name: '新建用户', perms: 'user:add', type: MENU_TYPE.BUTTON, orderNum: 3 },
  { id: 4, parentId: 1, name: '角色管理', perms: 'role:read,role:write', type: MENU_TYPE.MENU, orderNum: 4 },
  { id: 5, parentId: 1, name: '设置', perms: 'sys:set', type: MENU_TYPE.MENU, orderNum: 5 },
  { id: 6, parentId: 1, name: '空权限', perms: '', type: MENU_TYPE.MENU, orderNum: 6 },
];
const ROLE_MENUS = [
  { roleId: 2, menuId: 2 },
  { roleId: 2, menuId: 3 },
  { roleId: 2, menuId: 4 },
];

// 1) 角色/超管判断
eq(isSuperRole([SUPER_ROLE_ID]), true, '含超管角色 id 判为超管');
eq(isSuperRole([2, 3]), false, '不含超管 id 非超管');
eq(isAdminRole(['admin']), true, 'label 含 admin 判超管');
eq(isAdminRole(['editor']), false, 'label 不含 admin 不判超管');
eq(isAdminRole(null), false, '空值失败关闭');

// 2) 角色过滤的菜单集合
const allowed = allowedMenuIds([2], ROLE_MENUS);
eq(allowed.has(2), true, '角色 2 关联菜单 2 命中');
eq(allowed.has(5), false, '角色 2 未关联菜单 5');

// 3) getPerms 等价：普通角色只拿自己角色菜单的权限，去重
eq(collectPerms({ roleIds: [2], menus: MENUS, roleMenus: ROLE_MENUS }).join(','),
  'user:read,user:add,role:read,role:write', '普通角色权限点 = 关联菜单 perms 拆分去重');
eq(collectPerms({ roleIds: [], menus: MENUS, roleMenus: ROLE_MENUS }).length, 0, '空角色返回空权限');
eq(collectPerms({ roleIds: [2], menus: MENUS, roleMenus: [] }).length, 0, '无 role_menu 关联 → 空权限');

// 4) 超管特例：roleIds 含 1 → 全部菜单权限
eq(collectPerms({ roleIds: [1], menus: MENUS, roleMenus: [] }).join(','),
  'user:read,user:add,role:read,role:write,sys:set', '超管拿全部菜单权限（忽略 role_menu）');

// 5) 可见菜单：isAdmin 全部 + orderNum 升序 + 去重
const allMenus = visibleMenus({ roleIds: [2], menus: MENUS, roleMenus: ROLE_MENUS, isAdmin: true });
eq(allMenus.length, 6, 'isAdmin 可见全部菜单');
eq(allMenus.map((m) => m.id).join(','), '1,2,3,4,5,6', '按 orderNum 升序');
const roleMenus = visibleMenus({ roleIds: [2], menus: MENUS, roleMenus: ROLE_MENUS, isAdmin: false });
eq(roleMenus.map((m) => m.id).join(','), '2,3,4', '普通角色只见关联菜单');
eq(visibleMenus({ roleIds: [2], menus: [MENUS[2], MENUS[2]], roleMenus: [{ roleId: 2, menuId: 3 }] }).length, 1, '重复菜单去重');

// 6) 菜单树：parentId 组装
const tree = buildMenuTree(MENUS);
eq(tree.length, 1, '只有一个根（id 1）');
eq(tree[0].id, 1, '根是系统目录');
eq(tree[0].children.length, 4, '根下 4 个子节点（2/4/5/6）');
eq(tree[0].children[0].children[0].id, 3, '用户管理下有新建按钮（三级）');

if (failures.length) throw new Error(`D09 菜单权限模型测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);
