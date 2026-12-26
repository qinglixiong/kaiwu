/** admin-scaffold 后端领域类型声明（仅类型，无运行时逻辑）。 */

export type DataScopeName = 'ALL' | 'DEPT' | 'DEPT_AND_CHILD' | 'CUSTOM' | 'SELF';

export interface Dept {
  id: number;
  parentId: number;
  ancestors: string;
  name: string;
  leader: string;
  sort: number;
  status: number;
}

export interface Post {
  id: number;
  code: string;
  name: string;
  sort: number;
  status: number;
}

export interface Role {
  id: number;
  code: string;
  name: string;
  dataScope: string;
  sort: number;
  status: number;
  builtin: number;
}

export interface SeedUser {
  id: number;
  username: string;
  nickname: string;
  deptId: number;
  status: number;
  password: string;
  phone: string;
  email: string;
  createTime: string;
  lastLogin: string;
}

export interface UserRecord {
  id: number;
  username: string;
  nickname: string;
  deptId: number;
  status: number;
  password?: string | undefined;
  passwordHash: string;
  phone: string;
  email: string;
  createTime: string;
  lastLogin: string;
}

export interface UserRow {
  id: number;
  username: string;
  nickname: string;
  deptId: number;
  deptName: string;
  postName: string;
  roleName: string;
  phone: string;
  email: string;
  status: number;
  createTime: string;
  lastLogin: string;
}

export interface UserRole {
  userId: number;
  roleId: number;
}

export interface UserPost {
  userId: number;
  postId: number;
}

export interface Menu {
  id: number;
  parentId: number;
  name: string;
  menuType: string;
  icon?: string | undefined;
  permission?: string | undefined;
  path?: string | undefined;
  sort: number;
  visible: number;
  status: number;
}

export interface MenuTreeNode extends Menu {
  children: MenuTreeNode[];
}

export interface RoleMenu {
  roleId: number;
  menuId: number;
}

export interface RoleDept {
  roleId: number;
  deptId: number;
}

export interface DictType {
  id: number;
  name: string;
  type: string;
  status: number;
}

export interface DictData {
  id: number;
  type: string;
  label: string;
  value: string;
  sort: number;
  status: number;
  tone: string;
  isDefault: number;
}

export interface Config {
  id: number;
  name: string;
  key: string;
  value: string;
  type: string;
  builtin: number;
}

export interface OperLog {
  id: number;
  module: string;
  action: string;
  requestMethod: string;
  requestUrl: string;
  requestParams: string;
  operName: string;
  deptName: string;
  ip: string;
  location: string;
  cost: number;
  result: number;
  errorMsg: string;
  operTime: string;
}

export interface LoginLog {
  id: number;
  username: string;
  ip: string;
  location: string;
  browser: string;
  os: string;
  status: number;
  msg: string;
  loginTime: string;
}

export interface GenDbTable {
  tableName: string;
  tableComment: string;
}

export interface GenDbColumn {
  columnName: string;
  dataType: string;
  columnComment: string;
  nullable: string;
  sort: number;
}

export interface GenTable {
  id: number;
  tableName: string;
  tableComment: string;
  className: string;
  module: string;
  businessName: string;
  synced: number;
}

export interface GenColumn {
  id: number;
  tableId: number;
  columnName: string;
  javaField: string;
  javaType: string;
  jdbcType: string;
  columnComment: string;
  insert: number;
  edit: number;
  list: number;
  query: number;
  queryType: string;
  formType: string;
  required: number;
  sort: number;
}

export interface SessionUser {
  id: number;
  username: string;
  nickname: string;
  status: number;
  deptId: number;
}

export interface SessionInfo {
  token: string;
  user: { id: number; username: string; nickname: string };
}

export interface ScopeCriteria {
  allScope: boolean;
  userId: number | null;
  deptIds: readonly number[];
}

export interface ScopeUser {
  id: number;
  deptId?: number | null | undefined;
}

export interface ScopeRole {
  id?: number | null | undefined;
  dataScope?: string | null | undefined;
}

export interface ScopeDept {
  id?: number | null | undefined;
  ancestors?: string | readonly (string | number)[] | null | undefined;
}

export interface RoleDeptGrant {
  roleId: number;
  deptId?: number | null | undefined;
}

export interface ResolveScopeInput {
  user?: ScopeUser | null | undefined;
  roles?: readonly ScopeRole[] | null | undefined;
  depts?: readonly ScopeDept[] | null | undefined;
  roleDepts?: readonly RoleDeptGrant[] | null | undefined;
}

export interface ScopeRow {
  id?: number | null | undefined;
  deptId?: number | null | undefined;
}

export interface TenantRow extends ScopeRow {
  tenantId?: string | number | null | undefined;
}

export interface MenuLike {
  id: number;
  parentId?: number | null | undefined;
  permission?: string | null | undefined;
  menuType?: string | null | undefined;
  status?: number | null | undefined;
  visible?: number | null | undefined;
  sort?: number | null | undefined;
}

export interface MenuLikeNode extends MenuLike {
  children: MenuLikeNode[];
}

export interface CoolMenuLike {
  id: number;
  parentId?: number | null | undefined;
  perms?: string | null | undefined;
  orderNum?: number | null | undefined;
}

export interface CoolMenuNode extends CoolMenuLike {
  children: CoolMenuNode[];
}

export interface PermissionQuery {
  roleIds?: readonly number[] | null | undefined;
  menus?: readonly MenuLike[] | null | undefined;
  roleMenus?: readonly RoleMenu[] | null | undefined;
  roleCodes?: readonly string[] | null | undefined;
}

export interface CoolPermissionQuery {
  roleIds?: readonly number[] | null | undefined;
  menus?: readonly CoolMenuLike[] | null | undefined;
  roleMenus?: readonly RoleMenu[] | null | undefined;
  adminRoleId?: number | undefined;
}

export interface CoolVisibleQuery {
  roleIds?: readonly number[] | null | undefined;
  menus?: readonly CoolMenuLike[] | null | undefined;
  roleMenus?: readonly RoleMenu[] | null | undefined;
  isAdmin?: boolean | undefined;
}

export interface PermissionCheckInput {
  user?: { status?: number | null | undefined } | null | undefined;
  roleCodes?: readonly string[] | null | undefined;
  permissions?: readonly string[] | null | undefined;
}

export interface AuditUser {
  id?: number | undefined;
  username?: string | undefined;
  deptId?: number | undefined;
}

export interface SeqCounters {
  user: number;
  role: number;
  dept: number;
  post: number;
  menu: number;
  dictType: number;
  dictData: number;
  config: number;
  genTable: number;
  genColumn: number;
  operLog: number;
  loginLog: number;
}

export type SeqKey = keyof SeqCounters;

export interface UserListQuery {
  keyword?: unknown;
  status?: unknown;
  deptId?: unknown;
}

export interface CreateUserInput {
  username: string;
  nickname: string;
  password: string;
  deptId: unknown;
  roleId?: unknown;
  postId?: unknown;
  status?: number | undefined;
  phone?: string | undefined;
  email?: string | undefined;
}

export interface UpdateUserInput {
  nickname: string;
  deptId: unknown;
  phone?: string | undefined;
  email?: string | undefined;
  status?: number | undefined;
  roleId?: unknown;
  postId?: unknown;
}

export interface CreateRoleInput {
  name: string;
  code: string;
  dataScope: string;
  sort?: number | undefined;
  status?: number | undefined;
  menuIds?: readonly unknown[] | null | undefined;
}

export interface UpdateRoleInput {
  name?: string | undefined;
  code?: string | undefined;
  dataScope?: string | undefined;
  sort?: number | undefined;
  status?: number | undefined;
  menuIds?: readonly unknown[] | null | undefined;
}

export interface CreateDeptInput {
  name: string;
  parentId?: unknown;
  leader?: string | undefined;
  sort?: number | undefined;
  status?: number | undefined;
}

export interface UpdateDeptInput {
  name?: string | undefined;
  leader?: string | undefined;
  sort?: number | undefined;
  status?: number | undefined;
}

export interface CreatePostInput {
  name: string;
  code: string;
  sort?: number | undefined;
  status?: number | undefined;
}

export interface UpdatePostInput {
  name?: string | undefined;
  code?: string | undefined;
  sort?: number | undefined;
  status?: number | undefined;
}

export interface CreateMenuInput {
  name: string;
  menuType: string;
  parentId?: unknown;
  icon?: string | undefined;
  permission?: string | undefined;
  path?: string | undefined;
  sort?: number | undefined;
  visible?: number | undefined;
  status?: number | undefined;
}

export interface DictTypeInput {
  name: string;
  type: string;
  status?: number | undefined;
}

export interface DictDataInput {
  type: string;
  label: string;
  value: unknown;
  sort?: number | undefined;
  status?: number | undefined;
  tone?: string | undefined;
  isDefault?: number | undefined;
}

export interface ConfigInput {
  name: string;
  key: string;
  value: unknown;
  type?: string | undefined;
}

export interface ConfigUpdateInput {
  name?: string | undefined;
  value?: unknown;
  type?: string | undefined;
}

export interface GenTableUpdateInput {
  tableComment?: string | undefined;
  synced?: unknown;
}

export interface UpdateMenuInput {
  name?: string | undefined;
  menuType?: string | undefined;
  icon?: string | undefined;
  permission?: string | undefined;
  path?: string | undefined;
  sort?: number | undefined;
  visible?: number | undefined;
  status?: number | undefined;
}

export interface CoreExtensionsContext {
  users: UserRecord[];
  roles: Role[];
  depts: Dept[];
  menus: Menu[];
  roleMenu: RoleMenu[];
  dictTypes: DictType[];
  dictData: DictData[];
  configs: Config[];
  operLogs: OperLog[];
  loginLogs: LoginLog[];
  genTables: GenTable[];
  genColumns: GenColumn[];
  audited: <T>(user: AuditUser | null | undefined, module: string, action: string, method: string, url: string, fn: () => T) => T;
  nextId: (key: SeqKey) => number;
  nowStr: () => string;
  deptName: (id: number | null | undefined) => string;
  roleNames: (userId: number) => string;
  scopeOf: (user: ScopeUser) => ScopeCriteria;
  roleIdsOf: (userId: number) => number[];
  roleCodesOf: (userId: number) => string[];
  visibleMenus: (query: PermissionQuery) => MenuLike[];
  alertThreshold: () => number;
}

export type AppState = ReturnType<typeof import('./core.ts').createAppState>;

export interface ApiContext {
  state: AppState;
  serviceName: string;
}

export interface JsonObject {
  [key: string]: unknown;
}

export interface RouteContext {
  res: import('node:http').ServerResponse;
  state: AppState;
  user: SessionUser;
  body: JsonObject;
  q: Record<string, string>;
  query: URLSearchParams;
  method: string;
  seg: string[];
  json: (res: import('node:http').ServerResponse, status: number, body: unknown) => void;
  need: (permission: string) => boolean;
  write: (fn: () => unknown) => void;
  methodNotAllowed: () => void;
}
