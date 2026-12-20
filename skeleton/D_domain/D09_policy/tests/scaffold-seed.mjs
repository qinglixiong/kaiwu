/**
 * scaffold-master 种子夹具（Golden Master 语料）。
 * 数据事实取自源项目 V2__seed_data.sql（用户自有 MIT 项目）；此处为自有数据表达，非源码搬运。
 * 用于锁定「现在是什么」：admin/chensy/wumin 的权限与数据范围预期。
 */

export const DEPTS = Object.freeze([
  { id: 1, parentId: 0, ancestors: '0', name: '云原科技集团', status: 1 },
  { id: 2, parentId: 1, ancestors: '0,1', name: '研发中心', status: 1 },
  { id: 3, parentId: 1, ancestors: '0,1', name: '产品中心', status: 1 },
  { id: 4, parentId: 1, ancestors: '0,1', name: '职能中心', status: 1 },
  { id: 5, parentId: 2, ancestors: '0,1,2', name: '平台架构部', status: 1 },
  { id: 6, parentId: 2, ancestors: '0,1,2', name: '应用开发部', status: 1 },
  { id: 7, parentId: 2, ancestors: '0,1,2', name: '测试质量部', status: 1 },
  { id: 8, parentId: 3, ancestors: '0,1,3', name: '产品设计部', status: 1 },
  { id: 9, parentId: 3, ancestors: '0,1,3', name: '用户研究部', status: 0 },
  { id: 10, parentId: 4, ancestors: '0,1,4', name: '人力资源部', status: 1 },
  { id: 11, parentId: 4, ancestors: '0,1,4', name: '财务部', status: 1 },
]);

export const ROLES = Object.freeze([
  { id: 1, code: 'super_admin', name: '超级管理员', dataScope: 'ALL', status: 1, builtin: 1 },
  { id: 2, code: 'sys_admin', name: '系统管理员', dataScope: 'DEPT_AND_CHILD', status: 1, builtin: 0 },
  { id: 3, code: 'biz_admin', name: '业务管理员', dataScope: 'DEPT', status: 1, builtin: 0 },
  { id: 4, code: 'developer', name: '研发工程师', dataScope: 'SELF', status: 1, builtin: 0 },
  { id: 5, code: 'auditor', name: '审计专员', dataScope: 'CUSTOM', status: 1, builtin: 0 },
  { id: 6, code: 'guest', name: '只读访客', dataScope: 'SELF', status: 0, builtin: 0 },
]);

export const USERS = Object.freeze([
  { id: 1, username: 'admin', nickname: '周明远', deptId: 5, status: 1 },
  { id: 2, username: 'chensy', nickname: '陈思远', deptId: 5, status: 1 },
  { id: 3, username: 'wumin', nickname: '吴敏', deptId: 6, status: 1 },
]);

export const USER_ROLE = Object.freeze([
  { userId: 1, roleId: 1 },
  { userId: 2, roleId: 2 },
  { userId: 3, roleId: 3 },
]);

/** 菜单（dir/menu/btn＋权限码）；超管拥有全部，其余角色种子未授权 */
export const MENUS = Object.freeze([
  { id: 1, parentId: 0, name: '工作台', menuType: 'menu', permission: '', path: '/dashboard', sort: 1, visible: 1, status: 1 },
  { id: 100, parentId: 0, name: '系统管理', menuType: 'dir', permission: '', path: '/system', sort: 2, visible: 1, status: 1 },
  { id: 101, parentId: 100, name: '用户管理', menuType: 'menu', permission: 'system:user:list', path: '/system/user', sort: 1, visible: 1, status: 1 },
  { id: 1011, parentId: 101, name: '新增用户', menuType: 'btn', permission: 'system:user:add', sort: 1, visible: 1, status: 1 },
  { id: 1012, parentId: 101, name: '编辑用户', menuType: 'btn', permission: 'system:user:edit', sort: 2, visible: 1, status: 1 },
  { id: 1013, parentId: 101, name: '删除用户', menuType: 'btn', permission: 'system:user:remove', sort: 3, visible: 1, status: 1 },
  { id: 102, parentId: 100, name: '角色管理', menuType: 'menu', permission: 'system:role:list', path: '/system/role', sort: 2, visible: 1, status: 1 },
  { id: 103, parentId: 100, name: '菜单管理', menuType: 'menu', permission: 'system:menu:list', path: '/system/menu', sort: 3, visible: 1, status: 1 },
  { id: 104, parentId: 100, name: '部门管理', menuType: 'menu', permission: 'system:dept:list', path: '/system/dept', sort: 4, visible: 1, status: 1 },
  { id: 105, parentId: 100, name: '岗位管理', menuType: 'menu', permission: 'system:post:list', path: '/system/post', sort: 5, visible: 1, status: 1 },
  { id: 106, parentId: 100, name: '字典管理', menuType: 'menu', permission: 'system:dict:list', path: '/system/dict', sort: 6, visible: 1, status: 1 },
  { id: 107, parentId: 100, name: '参数配置', menuType: 'menu', permission: 'system:config:list', path: '/system/config', sort: 7, visible: 1, status: 1 },
  { id: 200, parentId: 0, name: '系统监控', menuType: 'dir', permission: '', path: '/monitor', sort: 3, visible: 1, status: 1 },
  { id: 201, parentId: 200, name: '操作日志', menuType: 'menu', permission: 'monitor:operlog:list', path: '/monitor/oper-log', sort: 1, visible: 1, status: 1 },
  { id: 202, parentId: 200, name: '登录日志', menuType: 'menu', permission: 'monitor:loginlog:list', path: '/monitor/login-log', sort: 2, visible: 1, status: 1 },
  { id: 300, parentId: 0, name: '系统工具', menuType: 'dir', permission: '', path: '/tool', sort: 4, visible: 1, status: 1 },
  { id: 301, parentId: 300, name: '代码生成', menuType: 'menu', permission: 'tool:gen:list', path: '/tool/generator', sort: 1, visible: 1, status: 1 },
]);

/** 超管角色拥有全部菜单（种子：role_menu = SELECT 1, id FROM sys_menu） */
export const ROLE_MENU = Object.freeze(MENUS.map((m) => Object.freeze({ roleId: 1, menuId: m.id })));

/** 种子无 CUSTOM 角色部门授权（auditor 的自定义部门由管理员后续分配） */
export const ROLE_DEPTS = Object.freeze([]);

/** 取某用户的启用角色集合 */
export function activeRolesOf(userId) {
  const ids = USER_ROLE.filter((ur) => ur.userId === userId).map((ur) => ur.roleId);
  return ROLES.filter((r) => ids.includes(r.id) && r.status === 1);
}
export function roleCodesOf(userId) {
  return activeRolesOf(userId).map((r) => r.code);
}
export function userById(id) {
  return USERS.find((u) => u.id === id) || null;
}