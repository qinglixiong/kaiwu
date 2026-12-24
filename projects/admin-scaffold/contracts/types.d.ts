/** Scaffold 管理后台（独立迁移版）· 纯类型声明，无运行时逻辑。 */

export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'BAD_JSON'
  | 'METHOD_NOT_ALLOWED'
  | 'INTERNAL_ERROR';

export type PermissionSetName = 'scaffold' | 'cooladmin';
export type DataScope = 'ALL' | 'DEPT' | 'DEPT_AND_CHILD' | 'CUSTOM' | 'SELF';
export type MenuType = 'dir' | 'menu' | 'btn';
export type UserStatus = 0 | 1;

export interface ScaffoldUser {
  id: number;
  username: string;
  nickname: string;
  deptId: number;
  deptName?: string;
  postName?: string;
  roleName?: string;
  phone?: string;
  email?: string;
  status: UserStatus;
  createTime?: string;
  lastLogin?: string;
}

export interface MenuNode {
  id: number;
  label?: string;
  name?: string;
  children?: MenuNode[];
  [key: string]: unknown;
}

export interface ScopeCriteria {
  allScope: boolean;
  userId: number | null;
  deptIds: number[];
}

export interface Paginated<T> {
  rows: T[];
  total: number;
  pageNum: number;
  pageSize: number;
}

export interface ApiOk<T> {
  ok: true;
  data: T;
}

export interface ApiErrorBody {
  ok: false;
  error: { code: ErrorCode; message: string };
}

export interface HealthData {
  status: 'ok';
  service: string;
  users: number;
  roles: number;
  depts: number;
}

export interface LoginData {
  token: string;
  user: { id: number; username: string; nickname: string };
}

export interface NavData {
  nav: MenuNode[];
  perms: string[];
}
