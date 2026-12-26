/**
 * 内化版 CoolAdmin · 演示数据（按 cool-admin 模型：用户-角色-菜单/按钮＋各业务模块种子）。
 * 结构与 cool-admin 的 base_sys_user / role / menu / user_role / role_menu 及 dict / space / recycle / task / helper / user 模块对应；
 * 菜单树、文案、排序对齐源站 show.cool-admin.com（源视图见 src/modules/{base,dict,space,recycle,task,helper,user,demo}）。
 * 权限判定走 D09 纯内核（collectPerms / visibleMenus / buildMenuTree / isAdminRole / isSuperRole）。
 */
import { buildMenuTree, collectPerms, isAdminRole, isSuperRole, visibleMenus } from './permission.ts';
import type {
  AdminUser, AppUserRow, DeptRow, DictItemRow, DictTypeRow, FileRow, LogRow, MenuRow, ParamRow,
  PermissionView, PluginRow, RecycleRow, RoleMenuEdge, RoleRow, SpaceRow, TaskRow,
} from './types.d.ts';

/** 菜单：type 0-目录 1-菜单 2-按钮；perms 逗号分隔（cool-admin 语义）；路由/图标/排序对齐源站 base 菜单种子 */
export const MENUS: MenuRow[] = [
  { id: 1, parentId: null, name: '首页', router: '/', viewPath: 'demo/views/home/index', perms: null, type: 1, icon: 'home', orderNum: 0, isShow: false, keepAlive: true },
  { id: 2, parentId: null, name: '系统管理', router: '/sys', viewPath: '', perms: null, type: 0, icon: 'set', orderNum: 2, isShow: true, keepAlive: true },
  { id: 3, parentId: 2, name: '权限管理', router: '', viewPath: '', perms: null, type: 0, icon: 'auth', orderNum: 1, isShow: true, keepAlive: true },
  { id: 4, parentId: 3, name: '用户列表', router: '/sys/user', viewPath: 'base/views/user', perms: 'base:sys:user:page', type: 1, icon: 'user', orderNum: 1, isShow: true, keepAlive: true },
  { id: 5, parentId: 3, name: '菜单列表', router: '/sys/menu', viewPath: 'base/views/menu', perms: 'base:sys:menu:page', type: 1, icon: 'menu', orderNum: 2, isShow: true, keepAlive: true },
  { id: 6, parentId: 3, name: '角色列表', router: '/sys/role', viewPath: 'base/views/role', perms: 'base:sys:role:page', type: 1, icon: 'role', orderNum: 3, isShow: true, keepAlive: true },
  { id: 7, parentId: 4, name: '新建用户', perms: 'base:sys:user:add', type: 2, orderNum: 1, isShow: true },
  { id: 8, parentId: 4, name: '编辑用户', perms: 'base:sys:user:update', type: 2, orderNum: 2, isShow: true },
  { id: 9, parentId: 4, name: '删除用户', perms: 'base:sys:user:delete', type: 2, orderNum: 3, isShow: true },
  { id: 10, parentId: 4, name: '转移用户', perms: 'base:sys:user:move', type: 2, orderNum: 4, isShow: true },
  { id: 11, parentId: 5, name: '新建菜单', perms: 'base:sys:menu:add', type: 2, orderNum: 1, isShow: true },
  { id: 12, parentId: 5, name: '编辑菜单', perms: 'base:sys:menu:update', type: 2, orderNum: 2, isShow: true },
  { id: 13, parentId: 5, name: '删除菜单', perms: 'base:sys:menu:delete', type: 2, orderNum: 3, isShow: true },
  { id: 14, parentId: 6, name: '新建角色', perms: 'base:sys:role:add', type: 2, orderNum: 1, isShow: true },
  { id: 15, parentId: 6, name: '编辑角色', perms: 'base:sys:role:update', type: 2, orderNum: 2, isShow: true },
  { id: 16, parentId: 6, name: '删除角色', perms: 'base:sys:role:delete', type: 2, orderNum: 3, isShow: true },
  { id: 17, parentId: 2, name: '参数配置', router: '', viewPath: '', perms: null, type: 0, icon: 'params', orderNum: 2, isShow: true, keepAlive: true },
  { id: 18, parentId: 17, name: '参数列表', router: '/sys/param', viewPath: 'base/views/param', perms: 'base:sys:param:page', type: 1, icon: 'params', orderNum: 1, isShow: true, keepAlive: true },
  { id: 19, parentId: 2, name: '监控管理', router: '', viewPath: '', perms: null, type: 0, icon: 'monitor', orderNum: 3, isShow: true, keepAlive: true },
  { id: 20, parentId: 19, name: '请求日志', router: '/sys/log', viewPath: 'base/views/log', perms: 'base:sys:log:page', type: 1, icon: 'monitor', orderNum: 1, isShow: true, keepAlive: true },
  { id: 21, parentId: 20, name: '清空日志', perms: 'base:sys:log:clear', type: 2, orderNum: 1, isShow: true },
  { id: 22, parentId: 2, name: '任务管理', router: '', viewPath: '', perms: null, type: 0, icon: 'flag', orderNum: 4, isShow: true, keepAlive: true },
  { id: 23, parentId: 22, name: '任务列表', router: '/task/list', viewPath: 'task/views/list', perms: 'task:info:page', type: 1, icon: 'flag', orderNum: 1, isShow: true, keepAlive: true },
  { id: 24, parentId: null, name: '数据管理', router: '', viewPath: '', perms: null, type: 0, icon: 'activity', orderNum: 7, isShow: true, keepAlive: true },
  { id: 25, parentId: 24, name: '字典管理', router: '/dict/list', viewPath: 'dict/views/list', perms: 'dict:info:page', type: 1, icon: 'dict', orderNum: 1, isShow: true, keepAlive: true },
  { id: 26, parentId: 24, name: '文件管理', router: '/upload/list', viewPath: 'space/views/list', perms: 'space:info:page', type: 1, icon: 'file', orderNum: 2, isShow: true, keepAlive: true },
  { id: 27, parentId: 24, name: '数据回收站', router: '/recycle/data', viewPath: 'recycle/views/data', perms: 'recycle:data:page', type: 1, icon: 'trash', orderNum: 3, isShow: true, keepAlive: true },
  { id: 28, parentId: null, name: '扩展管理', router: '', viewPath: '', perms: null, type: 0, icon: 'star', orderNum: 8, isShow: true, keepAlive: true },
  { id: 29, parentId: 28, name: '插件列表', router: '/helper/plugins', viewPath: 'helper/views/plugins', perms: 'helper:plugin:page', type: 1, icon: 'menu', orderNum: 1, isShow: true, keepAlive: true },
  { id: 30, parentId: null, name: '用户管理', router: '', viewPath: '', perms: null, type: 0, icon: 'user', orderNum: 11, isShow: true, keepAlive: true },
  { id: 31, parentId: 30, name: '用户列表', router: '/user/list', viewPath: 'user/views/list', perms: 'user:info:page', type: 1, icon: 'dept', orderNum: 1, isShow: true, keepAlive: true },
  { id: 32, parentId: null, name: '框架教程', router: '/tutorial', viewPath: '', perms: null, type: 0, icon: 'approve', orderNum: 98, isShow: true, keepAlive: true },
  { id: 33, parentId: 32, name: '文档官网', router: 'https://cool-js.com', viewPath: 'https://cool-js.com', perms: null, type: 1, icon: 'doc', orderNum: 1, isShow: true, keepAlive: false },
  { id: 34, parentId: 32, name: 'crud 示例', router: '/demo/crud', viewPath: 'demo/views/crud/index', perms: null, type: 1, icon: 'star', orderNum: 2, isShow: true, keepAlive: true },
  { id: 35, parentId: null, name: '通用', router: '/', viewPath: '', perms: null, type: 0, icon: 'set', orderNum: 99, isShow: false, keepAlive: true },
];

/** 组织架构部门树（cool-admin: base_sys_department；系统用户列表左侧树） */
export const DEPTS: DeptRow[] = [
  { id: 1, name: 'COOL', parentId: null, orderNum: 1 },
  { id: 2, name: '开发', parentId: 1, orderNum: 2 },
  { id: 3, name: '测试', parentId: 1, orderNum: 3 },
  { id: 4, name: '游客', parentId: 1, orderNum: 4 },
];

/** 首页仪表盘（cool-admin 首页 demo：demo/views/home 四统计卡 + 销售柱状 + 热门商品 + 类别占比） */
export const DASHBOARD = {
  totalUsers: 20110, userGrowth: '+12%', dailyNew: 69,
  visits: 142, visitTrend: [820, 760, 980, 1180, 920, 1340, 1120, 1500, 1320, 1680, 1500, 1820],
  payments: 9757, conversion: '60%',
  sales: 3198601, weekYoY: '-4%', dayYoY: '+7%',
  monthly: [7800, 3800, 2400, 8000, 2800, 8400, 9000, 8800, 9400, 200, 8500, 9900],
  hotGoods: [
    { rank: 1, name: 'COOL 旗舰版授权', amount: 399800, orders: 120, dayRate: '+32%', onSale: '2024-09-11' },
    { rank: 2, name: '企业级定制开发', amount: 298000, orders: 56, dayRate: '+18%', onSale: '2024-09-11' },
    { rank: 3, name: 'CRUD 高级模板', amount: 199900, orders: 89, dayRate: '+25%', onSale: '2024-09-11' },
    { rank: 4, name: 'AI 极速编码服务', amount: 159600, orders: 72, dayRate: '+41%', onSale: '2024-09-11' },
    { rank: 5, name: '专属技术支持包', amount: 128000, orders: 64, dayRate: '+8%', onSale: '2024-09-11' },
    { rank: 6, name: '主题定制服务', amount: 99600, orders: 51, dayRate: '+12%', onSale: '2024-09-11' },
    { rank: 7, name: '小程序插件套装', amount: 86400, orders: 47, dayRate: '-3%', onSale: '2024-09-11' },
    { rank: 8, name: '私有化部署方案', amount: 72000, orders: 39, dayRate: '+6%', onSale: '2024-09-11' },
    { rank: 9, name: '数据大屏模板', amount: 58000, orders: 33, dayRate: '+15%', onSale: '2024-09-11' },
    { rank: 10, name: '培训课程套餐', amount: 43200, orders: 28, dayRate: '+4%', onSale: '2024-09-11' },
  ],
  categories: [
    { name: '电子产品', value: 387 },
    { name: '服装', value: 314 },
    { name: '家居用品', value: 253 },
    { name: '书籍', value: 198 },
    { name: '其他', value: 123 },
  ],
};

/** 角色：label 含 admin 即超管（isAdmin）；id=1 为超管角色（getPerms 特例） */
export const ROLES: RoleRow[] = [
  { id: 1, name: '超级管理员', label: 'admin', remark: '系统内置', menuIdList: [], departmentIdList: [], createTime: '2025-01-01 00:00:00', updateTime: '2025-01-01 00:00:00' },
  { id: 2, name: '运营', label: 'operation', remark: '可看用户/角色/菜单', menuIdList: [1, 2, 3, 4, 5, 6, 7], departmentIdList: [], createTime: '2025-01-02 09:00:00', updateTime: '2025-02-10 10:00:00' },
  { id: 3, name: '普通用户', label: 'user', remark: '仅系统用户只读', menuIdList: [1, 2, 3, 4], departmentIdList: [], createTime: '2025-01-03 09:00:00', updateTime: '2025-02-10 10:00:00' },
];

/** 用户（演示口令均为 123456） */
export const USERS: AdminUser[] = [
  { id: 1, username: 'admin', password: '123456', nickName: '管理员', name: '管理员', avatar: '', roleIds: [1], departmentId: 1, status: 1, createTime: '2025-01-01 00:00:00' },
  { id: 2, username: 'operation', password: '123456', nickName: '运营同学', name: '运营同学', avatar: '', roleIds: [2], departmentId: 2, status: 1, createTime: '2025-01-02 09:00:00' },
  { id: 3, username: 'user', password: '123456', nickName: '普通用户', name: '普通用户', avatar: '', roleIds: [3], departmentId: 4, status: 1, createTime: '2025-01-03 09:00:00' },
  { id: 4, username: 'juzi', password: '123456', nickName: '🍊', name: '小橘子', avatar: '', roleIds: [3], departmentId: 1, status: 1, createTime: '2025-01-04 09:00:00' },
  { id: 5, username: 'shenxian', password: '123456', nickName: '神仙', name: '神仙', avatar: '', roleIds: [3], departmentId: 1, status: 1, createTime: '2025-01-05 09:00:00' },
];

/** 参数配置（base/views/param：dataType 0-字符串 1-富文本 2-文件 3-JSON） */
export const PARAMS: ParamRow[] = [
  { id: 1, name: '测试', keyName: 'text', data: '这是一段字符串', dataType: 0, remark: '', createTime: '2025-01-10 10:00:00' },
  { id: 2, name: '文件', keyName: 'file', data: 'undefined', dataType: 2, remark: '', createTime: '2025-01-10 10:00:00' },
  { id: 3, name: 'JSON参数', keyName: 'json', data: '{ "code": 111233 }', dataType: 3, remark: '', createTime: '2025-01-10 10:00:00' },
  { id: 4, name: '富文本参数', keyName: 'rich', data: '<h3><strong>这是一个富文本参数</strong></h3>', dataType: 1, remark: '', createTime: '2025-01-10 10:00:00' },
];

/** 请求日志（base/views/log；14 行对齐源站基准） */
export const LOGS: LogRow[] = [
  { id: 14, userId: 1, name: '管理员', action: '/admin-api/base/sys/user/page', params: '{"page":1,"size":20}', ip: '127.0.0.1', createTime: '2026-12-21 08:42:10' },
  { id: 13, userId: 1, name: '管理员', action: '/admin-api/base/sys/role/list', params: '{}', ip: '127.0.0.1', createTime: '2026-12-21 08:41:52' },
  { id: 12, userId: 1, name: '管理员', action: '/admin-api/base/sys/menu/list', params: '{}', ip: '127.0.0.1', createTime: '2026-12-21 08:40:31' },
  { id: 11, userId: 1, name: '管理员', action: '/admin-api/base/sys/param/page', params: '{"page":1,"size":20}', ip: '127.0.0.1', createTime: '2026-12-21 08:38:17' },
  { id: 10, userId: 1, name: '管理员', action: '/admin-api/base/sys/log/page', params: '{"page":1,"size":20}', ip: '127.0.0.1', createTime: '2026-12-21 08:35:04' },
  { id: 9, userId: 1, name: '管理员', action: '/admin-api/base/comm/permmenu', params: '{}', ip: '127.0.0.1', createTime: '2026-12-21 08:30:00' },
  { id: 8, userId: 1, name: '管理员', action: '/admin-api/dict/info/page', params: '{"typeId":1}', ip: '127.0.0.1', createTime: '2026-12-20 18:22:41' },
  { id: 7, userId: 2, name: '运营同学', action: '/admin-api/base/sys/user/page', params: '{"page":1,"size":20}', ip: '127.0.0.1', createTime: '2026-12-20 17:05:33' },
  { id: 6, userId: 1, name: '管理员', action: '/admin-api/space/info/page', params: '{"spaceId":1}', ip: '127.0.0.1', createTime: '2026-12-20 16:40:12' },
  { id: 5, userId: 1, name: '管理员', action: '/admin-api/task/info/page', params: '{"page":1,"size":20}', ip: '127.0.0.1', createTime: '2026-12-20 15:11:09' },
  { id: 4, userId: 1, name: '管理员', action: '/admin-api/recycle/data/page', params: '{"page":1,"size":20}', ip: '127.0.0.1', createTime: '2026-12-20 14:02:55' },
  { id: 3, userId: 1, name: '管理员', action: '/admin-api/helper/plugin/page', params: '{}', ip: '127.0.0.1', createTime: '2026-12-20 11:30:27' },
  { id: 2, userId: 1, name: '管理员', action: '/admin-api/user/info/page', params: '{"page":1,"size":20}', ip: '127.0.0.1', createTime: '2026-12-20 10:15:48' },
  { id: 1, userId: 3, name: '普通用户', action: '/admin-api/base/sys/user/page', params: '{"page":1,"size":20}', ip: '127.0.0.1', createTime: '2026-12-20 09:21:06' },
];
export const LOG_KEEP_DAYS = 31;

/** 任务列表（task/views/list：status 0-停止 1-运行中；taskType 0-cron 1-固定间隔） */
export const TASKS: TaskRow[] = [
  { id: 1, name: 'cron任务，5秒执行一次', service: 'taskDemoService.test()', taskType: 0, cron: '0/5 * * * * *', status: 0, every: 0, createTime: '2025-02-19 13:27:02' },
  { id: 2, name: '每秒执行一次', service: 'taskDemoService.test(1,2)', taskType: 1, cron: '', status: 0, every: 1000, createTime: '2025-02-19 13:27:02' },
];

/** 字典管理（dict/views/list：左侧类型 + 右侧字典项） */
export const DICT_TYPES: DictTypeRow[] = [
  { id: 1, name: '品牌', key: 'brand', createTime: '2025-01-10 10:00:00' },
  { id: 2, name: '职业', key: 'occupation', createTime: '2025-01-10 10:00:00' },
];
export const DICT_ITEMS: DictItemRow[] = [
  { id: 22, typeId: 1, name: '闪酷', value: 'https://show.cool-admin.com', orderNum: 2, parentId: null, createTime: '2025-01-10 10:00:00' },
  { id: 21, typeId: 1, name: 'COOL', value: 'cool', orderNum: 1, parentId: null, createTime: '2025-01-10 10:00:00' },
  { id: 23, typeId: 2, name: '程序员', value: 'coder', orderNum: 1, parentId: null, createTime: '2025-01-10 10:00:00' },
  { id: 24, typeId: 2, name: '设计师', value: 'designer', orderNum: 2, parentId: null, createTime: '2025-01-10 10:00:00' },
  { id: 25, typeId: 2, name: '产品经理', value: 'pm', orderNum: 3, parentId: null, createTime: '2025-01-10 10:00:00' },
];

/** 文件管理（space/views/list：左侧分类 + 右侧文件卡片网格） */
export const SPACES: SpaceRow[] = [
  { id: 1, name: '头像', createTime: '2025-01-10 10:00:00' },
  { id: 2, name: '背景', createTime: '2025-01-10 10:00:00' },
];
export const FILES: FileRow[] = [
  { id: 1, spaceId: 1, name: 'cd9ff5cd6b1b7b5af3e4', ext: 'JPG', size: 15420, url: '', err: true, createTime: '2026-12-18 10:22:00' },
  { id: 2, spaceId: 1, name: '5.jpg', ext: 'JPG', size: 86740, url: '', err: true, createTime: '2026-12-18 10:22:00' },
  { id: 3, spaceId: 1, name: '1.jpg', ext: 'JPG', size: 101420, url: '', err: true, createTime: '2026-12-18 10:22:00' },
  { id: 4, spaceId: 2, name: 'bg-01', ext: 'JPG', size: 204800, url: '', err: true, createTime: '2026-12-18 10:25:00' },
];

/** 数据回收站（recycle/views/data） */
export const RECYCLE: RecycleRow[] = [
  { id: 4, userId: 1, name: '管理员', data: '{ "id": 3, "name": "JSON参数" }', url: '/admin-api/base/sys/param/delete', params: '{ "id": 3 }', count: 1, createTime: '2026-12-19 11:23:10' },
  { id: 3, userId: 1, name: '管理员', data: '{ "id": 2, "nickname": "测试用户" }', url: '/admin-api/user/info/delete', params: '{ "id": 2 }', count: 1, createTime: '2026-12-19 10:02:41' },
  { id: 2, userId: 2, name: '运营同学', data: '{ "id": 6, "name": "临时角色" }', url: '/admin-api/base/sys/role/delete', params: '{ "ids": [6] }', count: 1, createTime: '2026-12-18 17:45:12' },
  { id: 1, userId: 1, name: '管理员', data: '{ "id": 9, "name": "旧插件" }', url: '/admin-api/helper/plugin/delete', params: '{ "id": 9 }', count: 1, createTime: '2026-12-17 09:12:30' },
];

/** 插件列表（helper/views/plugins：isVue=true 显示 Vue 徽标，否则显示 后端 徽标） */
export const PLUGINS: PluginRow[] = [
  { id: 'wx', name: 'wx', title: '通用微信SDK', version: 'v1.0.1', isVue: false, installed: true, status: 1, enable: true, desc: '通用微信SDK，开发公众号小程序等', author: 'COOL官方', createTime: '2025-02-19 13:27:02', doc: 'https://cool-js.com', example: '' },
  { id: 'dify', name: 'dify', title: 'Dify AI开发', version: 'v1.0.0', isVue: false, installed: true, status: 1, enable: true, desc: '方便调用dify的api接口', author: 'COOL官方', createTime: '2025-02-19 13:26:33', doc: 'https://cool-js.com', example: '' },
  { id: 'ollama', name: 'ollama', title: 'Ollama本地大模型', version: 'v1.0.1', isVue: false, installed: true, status: 1, enable: true, desc: 'Ollama调用本地大模型，聊天与向量化', author: 'COOL官方', createTime: '2025-02-19 13:26:30', doc: 'https://cool-js.com', example: '' },
  { id: 'element-ui', name: 'element-ui', title: 'Element Ui', version: 'v1.0.0', isVue: true, installed: true, status: 1, enable: false, desc: 'Element Plus 变量、样式配置', author: 'COOL', createTime: '2024-07-22', doc: 'https://cool-js.com', example: '' },
  { id: 'i18n', name: 'i18n', title: 'i18n', version: 'v1.0.0', isVue: true, installed: true, status: 1, enable: false, desc: '国际化组件', author: 'COOL', createTime: '2025-01-11', doc: 'https://cool-js.com', example: '' },
  { id: 'tailwind', name: 'tailwind', title: 'Tailwind', version: 'v1.0.0', isVue: true, installed: true, status: 1, enable: false, desc: 'Tailwind 样式，提供现代化的响应式设计工具', author: 'COOL', createTime: '2025-01-11', doc: 'https://cool-js.com', example: '' },
  { id: 'crud', name: 'crud', title: 'CRUD', version: 'v1.1.2', isVue: true, installed: true, status: 1, enable: false, desc: '快速增删改查及一系列辅助组件', author: 'COOL', createTime: '2024-12-31', doc: 'https://cool-js.com', example: 'https://show.cool-admin.com/#/demo/crud' },
  { id: 'echarts', name: 'echarts', title: 'ECharts 图表', version: 'v1.0.0', isVue: true, installed: true, status: 1, enable: true, desc: 'echarts、vue-echarts 配置', author: 'COOL', createTime: '2024-07-22', doc: 'https://cool-js.com', example: '' },
  { id: 'theme', name: 'theme', title: '主题', version: 'v1.0.0', isVue: true, installed: true, status: 1, enable: true, desc: '自定义主色、菜单分组、暗黑模式', author: 'COOL', createTime: '2024-07-22', doc: 'https://cool-js.com', example: '' },
  { id: 'distpicker', name: 'distpicker', title: '省市区选择器', version: 'v1.0.1', isVue: true, installed: true, status: 1, enable: false, desc: '快速增删改查及一系列辅助组件', author: 'COOL', createTime: '2024-02-04', doc: 'https://cool-js.com', example: 'https://show.cool-admin.com' },
  { id: 'editor-preview', name: 'editor-preview', title: '编辑器内容预览', version: 'v1.0.1', isVue: true, installed: true, status: 1, enable: false, desc: '基于 monaco、wang 等编辑器的内容预览', author: 'COOL', createTime: '2024-02-27', doc: 'https://cool-js.com', example: 'https://show.cool-admin.com' },
  { id: 'editor-wang', name: 'editor-wang', title: 'Wang 编辑器', version: 'v1.0.0', isVue: true, installed: true, status: 1, enable: true, desc: '基于 wangEditor 封装的富文本编辑器', author: 'COOL', createTime: '2024-07-22', doc: 'https://cool-js.com', example: 'https://show.cool-admin.com' },
  { id: 'excel', name: 'excel', title: 'Excel', version: 'v1.0.1', isVue: true, installed: true, status: 1, enable: true, desc: '表格的导入、导出组件', author: 'COOL', createTime: '2024-07-22', doc: 'https://cool-js.com', example: '' },
  { id: 'iconfont', name: 'iconfont', title: 'Iconfont', version: 'v1.0.0', isVue: true, installed: true, status: 1, enable: true, desc: '图标字体插件，提供多种图标字体的支持', author: 'COOL', createTime: '2024-07-22', doc: 'https://cool-js.com', example: '' },
  { id: 'upload', name: 'upload', title: '文件上传', version: 'v1.2.2', isVue: true, installed: true, status: 1, enable: true, desc: '文件上传组件，支持多种文件类型的上传，包括图片、视频、音频等', author: 'COOL', createTime: '2024-07-22', doc: 'https://cool-js.com', example: '' },
  { id: 'space', name: 'space', title: '空间管理', version: 'v1.0.0', isVue: true, installed: true, status: 1, enable: true, desc: '多空间文件管理组件', author: 'COOL', createTime: '2024-07-22', doc: 'https://cool-js.com', example: '' },
  { id: 'user', name: 'user', title: '会员管理', version: 'v1.0.0', isVue: true, installed: true, status: 1, enable: true, desc: '客户端用户管理组件', author: 'COOL', createTime: '2024-07-22', doc: 'https://cool-js.com', example: '' },
  { id: 'task', name: 'task', title: '任务调度', version: 'v1.0.0', isVue: true, installed: true, status: 1, enable: true, desc: '定时任务管理组件', author: 'COOL', createTime: '2024-07-22', doc: 'https://cool-js.com', example: '' },
  { id: 'helper', name: 'helper', title: '助手', version: 'v1.0.0', isVue: true, installed: true, status: 1, enable: true, desc: '插件管理、AI极速编码等辅助工具', author: 'COOL', createTime: '2024-07-22', doc: 'https://cool-js.com', example: '' },
  { id: 'recycle', name: 'recycle', title: '数据回收站', version: 'v1.0.0', isVue: true, installed: true, status: 1, enable: true, desc: '被删除数据的回收与恢复', author: 'COOL', createTime: '2024-07-22', doc: 'https://cool-js.com', example: '' },
];

/** 用户管理模块 · 应用用户（user/views/list：gender 0-未知 1-男 2-女；loginType miniprogram-小程序；status 1-正常 2-已注销） */
export const APP_USERS: AppUserRow[] = [
  { id: 5, nickname: '无法无天', avatar: '', phone: '17600000000', gender: 1, loginType: 'miniprogram', status: 1, createTime: '2025-02-01' },
  { id: 4, nickname: '小橘子', avatar: '', phone: '17600000001', gender: 2, loginType: 'miniprogram', status: 1, createTime: '2025-01-09' },
  { id: 3, nickname: '未知', avatar: '', phone: '', gender: 0, loginType: 'miniprogram', status: 2, createTime: '2025-01-03' },
  { id: 2, nickname: '神仙都没用', avatar: '', phone: '13200000000', gender: 0, loginType: 'miniprogram', status: 1, createTime: '2025-01-01' },
  { id: 1, nickname: 'icssoa', avatar: '', phone: '13200000001', gender: 1, loginType: 'miniprogram', status: 1, createTime: '2024-11-01' },
];

/** crud 示例（demo/views/crud：顶部分段 tab + 分组卡片） */
export const CRUD_DEMOS = {
  tabs: ['cl-crud', 'cl-table', 'cl-form', 'cl-upsert', 'cl-search', 'cl-adv-search', 'other'],
  panels: {
    'cl-crud': [
      { title: '基础', items: [
        { key: 'base', label: '起步', date: '2024-01-01' },
        { key: 'service', label: 'Service 配置', date: '2024-01-01' },
        { key: 'dict', label: '修改文案 / 接口', date: '2024-01-01' },
        { key: 'event', label: '事件监听', date: '2024-01-01' },
      ] },
      { title: '高级', items: [
        { key: 'all', label: '完整示例', date: '2024-01-01' },
        { key: 'user-select', label: '选择成员', date: '2025-02-07' },
        { key: 'select-table', label: '选择表格', date: '2025-02-07' },
      ] },
    ],
    'cl-table': [
      { title: '基础', items: ['base', 'formatter', 'op', 'search', 'selection', 'slot', 'dict', 'hidden', 'context-menu', 'summary', 'span-method', 'children'].map((k) => ({ key: k, label: k, date: '2024-01-01' })) },
      { title: '高级', items: ['plugin', 'page', 'tree', 'export'].map((k) => ({ key: k, label: k, date: '2025-02-07' })) },
    ],
    'cl-form': [
      { title: '基础', items: ['open', 'config', 'required', 'layout', 'options', 'hidden', 'disabled', 'event', 'group', 'children'].map((k) => ({ key: k, label: k, date: '2024-01-01' })) },
      { title: '高级', items: ['crud', 'rules', 'component', 'plugin', 'setFocus'].map((k) => ({ key: k, label: k, date: '2025-02-07' })) },
    ],
    'cl-upsert': [
      { title: '基础', items: ['base', 'event', 'mode', 'hook'].map((k) => ({ key: k, label: k, date: '2024-01-01' })) },
    ],
    'cl-search': [
      { title: '基础', items: ['base', 'custom', 'collapse', 'layout', 'plugin'].map((k) => ({ key: k, label: k, date: '2024-01-01' })) },
    ],
    'cl-adv-search': [
      { title: '基础', items: ['base', 'custom'].map((k) => ({ key: k, label: k, date: '2024-01-01' })) },
    ],
    other: [
      { title: '基础', items: ['tsx', 'tips', 'context-menu'].map((k) => ({ key: k, label: k, date: '2024-01-01' })) },
    ],
  },
};

/** 由角色的 menuIdList 展开 role_menu 关联（cool-admin: base_sys_role_menu） */
export function roleMenusOf(roles: readonly RoleRow[] = ROLES): RoleMenuEdge[] {
  const edges: RoleMenuEdge[] = [];
  for (const r of roles) for (const menuId of r.menuIdList || []) edges.push({ roleId: r.id, menuId });
  return edges;
}

/** 取用户的角色对象列表 */
export function rolesOfUser(user: AdminUser, roles: readonly RoleRow[] = ROLES): RoleRow[] {
  return (roles || []).filter((r) => (user.roleIds || []).includes(r.id));
}

/** permissionViewOf 入参（缺省取种子数据） */
export interface PermissionViewParams {
  menus?: readonly MenuRow[];
  roles?: readonly RoleRow[];
}

/**
 * 计算某用户的权限视图（全部走 D09 内核）。
 * 返回 { isAdmin, perms, menus, menuTree }
 */
export function permissionViewOf(user: AdminUser, { menus = MENUS, roles = ROLES }: PermissionViewParams = {}): PermissionView {
  const userRoles = rolesOfUser(user, roles);
  const roleIds = userRoles.map((r) => r.id);
  const isAdmin = isAdminRole(userRoles.map((r) => r.label));
  const roleMenus = roleMenusOf(roles);
  const perms = collectPerms({ roleIds, menus, roleMenus });
  const visible = visibleMenus({ roleIds, menus, roleMenus, isAdmin: isAdmin || isSuperRole(roleIds) });
  const shown = visible.filter((m) => m.isShow !== false);
  return { isAdmin, perms, menus: shown, menuTree: buildMenuTree(shown) };
}

/** 项目内本地持久化：导出全部可变集合快照，供 server.ts 原子写盘与重启恢复。 */
export const PERSISTABLE = Object.freeze({
  USERS, ROLES, MENUS, DEPTS, PARAMS, LOGS, TASKS, DICT_TYPES, DICT_ITEMS,
  SPACES, FILES, RECYCLE, PLUGINS, APP_USERS, CRUD_DEMOS,
});

export function snapshot() {
  return structuredClone(PERSISTABLE);
}

export function restore(data: Record<string, unknown> | null): void {
  if (!data) return;
  for (const [key, value] of Object.entries(PERSISTABLE)) {
    const incoming = data[key];
    if (Array.isArray(value) && Array.isArray(incoming)) {
      const rows: unknown[] = value;
      rows.length = 0;
      rows.push(...structuredClone(incoming));
    } else if (value && typeof value === 'object' && incoming && typeof incoming === 'object') {
      Object.assign(value, structuredClone(incoming));
    }
  }
}
