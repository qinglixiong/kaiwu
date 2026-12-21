/**
 * 内化版 CoolAdmin · 演示数据（按 cool-admin 模型：用户-角色-菜单/按钮）。
 * 结构与 cool-admin 的 base_sys_user / role / menu / user_role / role_menu 对应；
 * 权限判定走 D09 纯内核（collectPerms / visibleMenus / buildMenuTree / isAdminRole / isSuperRole）。
 */
import {
  buildMenuTree,
  collectPerms,
  isAdminRole,
  isSuperRole,
  visibleMenus,
} from '../../../skeleton/D_domain/D09_policy/src/index.mjs';

/** 菜单：type 0-目录 1-菜单 2-按钮；perms 逗号分隔（cool-admin 语义） */
export const MENUS = [
  { id: 1, parentId: null, name: '工作台', router: '/home', perms: null, type: 1, icon: 'home', orderNum: 1, viewPath: 'home/index', isShow: true },
  { id: 2, parentId: null, name: '系统管理', router: '', perms: null, type: 0, icon: 'setting', orderNum: 2, isShow: true },
  { id: 3, parentId: 2, name: '用户管理', router: '/sys/user', perms: 'base:sys:user:page', type: 1, icon: 'user', orderNum: 3, viewPath: 'sys/user', isShow: true },
  { id: 4, parentId: 3, name: '新建用户', perms: 'base:sys:user:add', type: 2, orderNum: 4, isShow: true },
  { id: 5, parentId: 3, name: '编辑用户', perms: 'base:sys:user:update', type: 2, orderNum: 5, isShow: true },
  { id: 6, parentId: 2, name: '角色管理', router: '/sys/role', perms: 'base:sys:role:page', type: 1, icon: 'role', orderNum: 6, viewPath: 'sys/role', isShow: true },
  { id: 7, parentId: 6, name: '新建角色', perms: 'base:sys:role:add', type: 2, orderNum: 7, isShow: true },
  { id: 8, parentId: 2, name: '菜单管理', router: '/sys/menu', perms: 'base:sys:menu:page', type: 1, icon: 'menu', orderNum: 8, viewPath: 'sys/menu', isShow: true },
  /* 以下为 cool-admin 外观演示菜单（仅超管可见，不入 operation/user 的 menuIdList，权限等价测试不受影响） */
  { id: 9, parentId: 2, name: '参数配置', router: '/sys/param', perms: 'base:sys:param:page', type: 1, icon: 'slider', orderNum: 9, viewPath: 'sys/param', isShow: true },
  { id: 10, parentId: 2, name: '监控管理', router: '/sys/monitor', perms: 'base:sys:monitor:page', type: 1, icon: 'monitor', orderNum: 10, viewPath: 'sys/monitor', isShow: true },
  { id: 11, parentId: 2, name: '任务管理', router: '/sys/task', perms: 'base:sys:task:page', type: 1, icon: 'flag', orderNum: 11, viewPath: 'sys/task', isShow: true },
  { id: 12, parentId: null, name: '数据管理', router: '', perms: null, type: 0, icon: 'data', orderNum: 12, isShow: true },
  { id: 13, parentId: null, name: '扩展管理', router: '', perms: null, type: 0, icon: 'star', orderNum: 13, isShow: true },
  { id: 14, parentId: null, name: '用户管理', router: '', perms: null, type: 0, icon: 'user', orderNum: 14, isShow: true },
  { id: 15, parentId: null, name: '框架教程', router: '', perms: null, type: 0, icon: 'book', orderNum: 15, isShow: true },
  { id: 16, parentId: 3, name: '删除用户', perms: 'base:sys:user:delete', type: 2, orderNum: 16, isShow: true },
];

/** 组织架构部门树（cool-admin: base_sys_department；演示用户列表左侧树） */
export const DEPTS = [
  { id: 1, name: 'COOL', parentId: null },
  { id: 2, name: '开发', parentId: 1 },
  { id: 3, name: '测试', parentId: 1 },
  { id: 4, name: '游客', parentId: 1 },
];

/** 工作台仪表盘统计（cool-admin 首页演示数据） */
export const DASHBOARD = {
  totalUsers: 20110, userGrowth: '+12%', dailyNew: 69,
  visits: 142, visitTrend: [3200, 3100, 3300, 4200, 3600, 3000, 3050, 3100, 3300, 4100, 3900],
  payments: 9757, conversion: '60%',
  sales: 3198601, weekYoY: '-4%', dayYoY: '+7%',
  monthly: [7800, 3800, 2400, 8000, 2800, 8400, 9000, 8800, 9400, 200, 8500, 9900],
};

/** 角色：label 含 admin 即超管（isAdmin）；id=1 为超管角色（getPerms 特例） */
export const ROLES = [
  { id: 1, name: '超级管理员', label: 'admin', remark: '系统内置', menuIdList: [], departmentIdList: [], relevance: false },
  { id: 2, name: '运营', label: 'operation', remark: '可看用户/角色/菜单', menuIdList: [1, 2, 3, 4, 6, 8], departmentIdList: [], relevance: false },
  { id: 3, name: '普通用户', label: 'user', remark: '仅工作台与用户只读', menuIdList: [1, 3], departmentIdList: [], relevance: false },
];

/** 用户（演示口令均为 123456） */
export const USERS = [
  { id: 1, username: 'admin', password: '123456', nickName: '管理员', name: '管理员', roleIds: [1], departmentId: 1, status: 1 },
  { id: 2, username: 'operation', password: '123456', nickName: '运营同学', name: '运营同学', roleIds: [2], departmentId: 2, status: 1 },
  { id: 3, username: 'user', password: '123456', nickName: '普通用户', name: '普通用户', roleIds: [3], departmentId: 4, status: 1 },
  { id: 4, username: 'juzi', password: '123456', nickName: '🍊', name: '小橘子', roleIds: [3], departmentId: 1, status: 1 },
  { id: 5, username: 'shenxian', password: '123456', nickName: '神仙', name: '神仙', roleIds: [3], departmentId: 1, status: 1 },
];

/** 由角色的 menuIdList 展开 role_menu 关联（cool-admin: base_sys_role_menu） */
export function roleMenusOf(roles = ROLES) {
  const edges = [];
  for (const r of roles) for (const menuId of r.menuIdList || []) edges.push({ roleId: r.id, menuId });
  return edges;
}

/** 取用户的角色对象列表 */
export function rolesOfUser(user, roles = ROLES) {
  return (roles || []).filter((r) => (user.roleIds || []).includes(r.id));
}

/**
 * 计算某用户的权限视图（全部走 D09 内核）。
 * 返回 { isAdmin, perms, menus, menuTree }
 */
export function permissionViewOf(user, { menus = MENUS, roles = ROLES } = {}) {
  const userRoles = rolesOfUser(user, roles);
  const roleIds = userRoles.map((r) => r.id);
  const isAdmin = isAdminRole(userRoles.map((r) => r.label));
  const roleMenus = roleMenusOf(roles);
  const perms = collectPerms({ roleIds, menus, roleMenus });
  const visible = visibleMenus({ roleIds, menus, roleMenus, isAdmin: isAdmin || isSuperRole(roleIds) });
  const shown = visible.filter((m) => m.isShow !== false);
  return { isAdmin, perms, menus: shown, menuTree: buildMenuTree(shown) };
}
