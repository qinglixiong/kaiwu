/**
 * scaffold-master 内化演示 · 种子数据（数据事实取自源项目 V1/V2 SQL，用户自有 MIT 项目）。
 * 与原种子一致：11 部门 / 9 岗位 / 6 角色 / 3 用户 / 完整菜单权限码 / 字典 / 参数。
 * 演示授权：原种子仅超管有 role_menu；为使非超管角色可观察「数据范围」过滤，
 *          此处给 sys_admin/biz_admin/auditor 样例菜单授权（等同管理员在角色管理里分配），并给 auditor 自定义部门。
 *          内核 Golden Master 测试仍用原始种子（D09/tests/scaffold-seed.mjs），不受此演示授权影响。
 */

export const DEPTS = [
  { id: 1, parentId: 0, ancestors: '0', name: '云原科技集团', leader: '周明远', sort: 1, status: 1 },
  { id: 2, parentId: 1, ancestors: '0,1', name: '研发中心', leader: '陈思远', sort: 1, status: 1 },
  { id: 3, parentId: 1, ancestors: '0,1', name: '产品中心', leader: '赵晴', sort: 2, status: 1 },
  { id: 4, parentId: 1, ancestors: '0,1', name: '职能中心', leader: '钱伟', sort: 3, status: 1 },
  { id: 5, parentId: 2, ancestors: '0,1,2', name: '平台架构部', leader: '李维', sort: 1, status: 1 },
  { id: 6, parentId: 2, ancestors: '0,1,2', name: '应用开发部', leader: '吴敏', sort: 2, status: 1 },
  { id: 7, parentId: 2, ancestors: '0,1,2', name: '测试质量部', leader: '韩雪', sort: 3, status: 1 },
  { id: 8, parentId: 3, ancestors: '0,1,3', name: '产品设计部', leader: '孙浩', sort: 1, status: 1 },
  { id: 9, parentId: 3, ancestors: '0,1,3', name: '用户研究部', leader: '马玲', sort: 2, status: 0 },
  { id: 10, parentId: 4, ancestors: '0,1,4', name: '人力资源部', leader: '冯婷', sort: 1, status: 1 },
  { id: 11, parentId: 4, ancestors: '0,1,4', name: '财务部', leader: '蒋文', sort: 2, status: 1 },
];

export const POSTS = [
  { id: 1, code: 'ceo', name: '董事长', sort: 1, status: 1 },
  { id: 2, code: 'gm', name: '总经理', sort: 2, status: 1 },
  { id: 3, code: 'tech_dir', name: '技术总监', sort: 3, status: 1 },
  { id: 4, code: 'pm', name: '产品经理', sort: 4, status: 1 },
  { id: 5, code: 'arch', name: '架构师', sort: 5, status: 1 },
  { id: 6, code: 'dev', name: '研发工程师', sort: 6, status: 1 },
  { id: 7, code: 'qa', name: '测试工程师', sort: 7, status: 1 },
  { id: 8, code: 'hr', name: '人事专员', sort: 8, status: 1 },
  { id: 9, code: 'finance', name: '财务专员', sort: 9, status: 0 },
];

export const ROLES = [
  { id: 1, code: 'super_admin', name: '超级管理员', dataScope: 'ALL', sort: 1, status: 1, builtin: 1 },
  { id: 2, code: 'sys_admin', name: '系统管理员', dataScope: 'DEPT_AND_CHILD', sort: 2, status: 1, builtin: 0 },
  { id: 3, code: 'biz_admin', name: '业务管理员', dataScope: 'DEPT', sort: 3, status: 1, builtin: 0 },
  { id: 4, code: 'developer', name: '研发工程师', dataScope: 'SELF', sort: 4, status: 1, builtin: 0 },
  { id: 5, code: 'auditor', name: '审计专员', dataScope: 'CUSTOM', sort: 5, status: 1, builtin: 0 },
  { id: 6, code: 'guest', name: '只读访客', dataScope: 'SELF', sort: 6, status: 0, builtin: 0 },
];

export const USERS = [
  { id: 1, username: 'admin', nickname: '周明远', deptId: 5, status: 1, password: 'admin123' },
  { id: 2, username: 'chensy', nickname: '陈思远', deptId: 5, status: 1, password: 'admin123' },
  { id: 3, username: 'wumin', nickname: '吴敏', deptId: 6, status: 1, password: 'admin123' },
];

export const USER_ROLE = [{ userId: 1, roleId: 1 }, { userId: 2, roleId: 2 }, { userId: 3, roleId: 3 }];
export const USER_POST = [{ userId: 1, postId: 3 }, { userId: 2, postId: 5 }, { userId: 3, postId: 6 }];

export const MENUS = [
  { id: 1, parentId: 0, name: '工作台', menuType: 'menu', icon: 'dashboard', permission: '', path: '/dashboard', sort: 1, visible: 1, status: 1 },
  { id: 100, parentId: 0, name: '系统管理', menuType: 'dir', icon: 'gear', permission: '', path: '/system', sort: 2, visible: 1, status: 1 },
  { id: 101, parentId: 100, name: '用户管理', menuType: 'menu', icon: 'users', permission: 'system:user:list', path: '/system/user', sort: 1, visible: 1, status: 1 },
  { id: 1011, parentId: 101, name: '新增用户', menuType: 'btn', permission: 'system:user:add', sort: 1, visible: 1, status: 1 },
  { id: 1012, parentId: 101, name: '编辑用户', menuType: 'btn', permission: 'system:user:edit', sort: 2, visible: 1, status: 1 },
  { id: 1013, parentId: 101, name: '删除用户', menuType: 'btn', permission: 'system:user:remove', sort: 3, visible: 1, status: 1 },
  { id: 1014, parentId: 101, name: '重置密码', menuType: 'btn', permission: 'system:user:resetPwd', sort: 4, visible: 1, status: 1 },
  { id: 102, parentId: 100, name: '角色管理', menuType: 'menu', icon: 'role', permission: 'system:role:list', path: '/system/role', sort: 2, visible: 1, status: 1 },
  { id: 1021, parentId: 102, name: '新增角色', menuType: 'btn', permission: 'system:role:add', sort: 1, visible: 1, status: 1 },
  { id: 1022, parentId: 102, name: '编辑角色', menuType: 'btn', permission: 'system:role:edit', sort: 2, visible: 1, status: 1 },
  { id: 1023, parentId: 102, name: '删除角色', menuType: 'btn', permission: 'system:role:remove', sort: 3, visible: 1, status: 1 },
  { id: 103, parentId: 100, name: '菜单管理', menuType: 'menu', icon: 'menu', permission: 'system:menu:list', path: '/system/menu', sort: 3, visible: 1, status: 1 },
  { id: 104, parentId: 100, name: '部门管理', menuType: 'menu', icon: 'dept', permission: 'system:dept:list', path: '/system/dept', sort: 4, visible: 1, status: 1 },
  { id: 105, parentId: 100, name: '岗位管理', menuType: 'menu', icon: 'post', permission: 'system:post:list', path: '/system/post', sort: 5, visible: 1, status: 1 },
  { id: 106, parentId: 100, name: '字典管理', menuType: 'menu', icon: 'dict', permission: 'system:dict:list', path: '/system/dict', sort: 6, visible: 1, status: 1 },
  { id: 107, parentId: 100, name: '参数配置', menuType: 'menu', icon: 'gear', permission: 'system:config:list', path: '/system/config', sort: 7, visible: 1, status: 1 },
  { id: 200, parentId: 0, name: '系统监控', menuType: 'dir', icon: 'log', permission: '', path: '/monitor', sort: 3, visible: 1, status: 1 },
  { id: 201, parentId: 200, name: '操作日志', menuType: 'menu', icon: 'file', permission: 'monitor:operlog:list', path: '/monitor/oper-log', sort: 1, visible: 1, status: 1 },
  { id: 202, parentId: 200, name: '登录日志', menuType: 'menu', icon: 'lock', permission: 'monitor:loginlog:list', path: '/monitor/login-log', sort: 2, visible: 1, status: 1 },
  { id: 300, parentId: 0, name: '系统工具', menuType: 'dir', icon: 'tool', permission: '', path: '/tool', sort: 4, visible: 1, status: 1 },
  { id: 301, parentId: 300, name: '代码生成', menuType: 'menu', icon: 'command', permission: 'tool:gen:list', path: '/tool/generator', sort: 1, visible: 1, status: 1 },
];

// 超管拥有全部菜单（原种子）
const superMenu = MENUS.map((m) => ({ roleId: 1, menuId: m.id }));
// 演示授权：sys_admin 授系统管理全部；biz_admin 授用户/部门/字典；auditor 授监控日志
const demoMenu = [
  ...[100, 101, 1011, 1012, 1013, 1014, 102, 1021, 1022, 1023, 103, 104, 105, 106, 107].map((id) => ({ roleId: 2, menuId: id })),
  ...[1, 100, 101, 104, 106].map((id) => ({ roleId: 3, menuId: id })),
  ...[1, 200, 201, 202].map((id) => ({ roleId: 5, menuId: id })),
];
export const ROLE_MENU = [...superMenu, ...demoMenu];

// 演示：auditor（CUSTOM）自定义部门＝产品中心(3)＋职能中心(4)
export const ROLE_DEPTS = [{ roleId: 5, deptId: 3 }, { roleId: 5, deptId: 4 }];

export const DICT_TYPES = [
  { id: 1, name: '用户性别', type: 'sys_user_sex', status: 1 },
  { id: 2, name: '系统开关', type: 'sys_normal_disable', status: 1 },
  { id: 3, name: '是否', type: 'sys_yes_no', status: 1 },
];
export const DICT_DATA = [
  { id: 1, type: 'sys_user_sex', label: '男', value: '0', sort: 1, status: 1, tone: 'info', isDefault: 1 },
  { id: 2, type: 'sys_user_sex', label: '女', value: '1', sort: 2, status: 1, tone: 'purple', isDefault: 0 },
  { id: 3, type: 'sys_user_sex', label: '未知', value: '2', sort: 3, status: 1, tone: 'neutral', isDefault: 0 },
  { id: 4, type: 'sys_normal_disable', label: '正常', value: '1', sort: 1, status: 1, tone: 'ok', isDefault: 1 },
  { id: 5, type: 'sys_normal_disable', label: '停用', value: '0', sort: 2, status: 1, tone: 'danger', isDefault: 0 },
  { id: 6, type: 'sys_yes_no', label: '是', value: 'Y', sort: 1, status: 1, tone: 'ok', isDefault: 1 },
  { id: 7, type: 'sys_yes_no', label: '否', value: 'N', sort: 2, status: 1, tone: 'neutral', isDefault: 0 },
];
export const CONFIGS = [
  { id: 1, name: '用户管理-账号初始密码', key: 'sys.user.initPassword', value: 'Yy@123456', type: 'Y', builtin: 1 },
  { id: 2, name: '账号自助-验证码开关', key: 'sys.account.captchaEnabled', value: 'true', type: 'Y', builtin: 1 },
  { id: 3, name: '主框架-默认外观', key: 'sys.index.appearance', value: 'light', type: 'N', builtin: 0 },
];