/** 后端共享类型声明（纯类型，不参与构建产物）。 */
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface ApiContext {
  serviceName: string;
}

/** 系统用户行（base_sys_user 内化模型） */
export interface AdminUser {
  id: number;
  username: string;
  password: string;
  nickName: string;
  name: string;
  avatar: string;
  roleIds: number[];
  departmentId: number;
  status: number;
  createTime: string;
}

/** 角色行（base_sys_role 内化模型） */
export interface RoleRow {
  id: number;
  name: string;
  label: string;
  remark: string;
  menuIdList: number[];
  departmentIdList: number[];
  createTime: string;
  updateTime: string;
}

/** 菜单行（base_sys_menu 内化模型；按钮行无路由/视图/图标字段） */
export interface MenuRow {
  id: number;
  parentId: number | null;
  name: string;
  router?: string;
  viewPath?: string;
  perms: string | null;
  type: number;
  icon?: string;
  orderNum: number;
  isShow?: boolean;
  keepAlive?: boolean;
}

/** 菜单树节点（buildMenuTree 输出） */
export interface MenuTreeNode extends MenuRow {
  children: MenuTreeNode[];
}

/** role_menu 关联边 */
export interface RoleMenuEdge {
  roleId: number;
  menuId: number;
}

export interface DeptRow {
  id: number;
  name: string;
  parentId: number | null;
  orderNum: number;
}

export interface ParamRow {
  id: number;
  name: string;
  keyName: string;
  data: string;
  dataType: number;
  remark: string;
  createTime: string;
}

export interface LogRow {
  id: number;
  userId: number;
  name: string;
  action: string;
  params: string;
  ip: string;
  createTime: string;
}

export interface TaskRow {
  id: number;
  name: string;
  service: string;
  taskType: number;
  cron: string;
  status: number;
  every: number;
  createTime: string;
}

export interface DictTypeRow {
  id: number;
  name: string;
  key: string;
  createTime: string;
}

export interface DictItemRow {
  id: number;
  typeId: number;
  name: string;
  value: string;
  orderNum: number;
  parentId: number | null;
  createTime: string;
}

export interface SpaceRow {
  id: number;
  name: string;
  createTime: string;
}

export interface FileRow {
  id: number;
  spaceId: number;
  name: string;
  ext: string;
  size: number;
  url: string;
  err: boolean;
  createTime: string;
}

export interface RecycleRow {
  id: number;
  userId: number;
  name: string;
  data: string;
  url: string;
  params: string;
  count: number;
  createTime: string;
}

export interface PluginRow {
  id: string;
  name: string;
  title: string;
  version: string;
  isVue: boolean;
  installed: boolean;
  status: number;
  enable: boolean;
  desc: string;
  author: string;
  createTime: string;
  doc: string;
  example: string;
}

export interface AppUserRow {
  id: number;
  nickname: string;
  avatar: string;
  phone: string;
  gender: number;
  loginType: string;
  status: number;
  createTime: string;
}

/** 权限视图（permissionViewOf 输出） */
export interface PermissionView {
  isAdmin: boolean;
  perms: string[];
  menus: MenuRow[];
  menuTree: MenuTreeNode[];
}

/** 路由处理器上下文（http.ts 注入，各路由域共用） */
export interface RouteContext {
  req: IncomingMessage;
  res: ServerResponse;
  p: string;
  method: string;
  q: Record<string, string>;
  user: AdminUser;
  guard: (perm: string) => boolean;
  persist?: (() => void) | undefined;
}
