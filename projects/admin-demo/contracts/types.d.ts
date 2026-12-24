/** 管理后台演示（独立迁移版）· 纯类型声明，无运行时逻辑。 */

export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'BAD_JSON'
  | 'METHOD_NOT_ALLOWED'
  | 'INTERNAL_ERROR'
  | 'CONFLICT';

export type Role = 'admin' | 'manager' | 'viewer';
export type Permission = string;

export interface NavItem {
  id: string;
  label: string;
  perm: Permission;
  children: NavItem[];
}

export interface UserInfo {
  id: string;
  username: string;
  displayName: string;
  role: Role;
}

export interface StoredUser extends UserInfo {
  passwordHash: string;
}

export interface Session {
  token: string;
  user: UserInfo;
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
  entryMode: string;
  users: number;
  sessions: number;
}

export interface LoginData {
  token: string;
  user: UserInfo;
}

export interface NavData {
  nav: NavItem[];
  perms: Permission[];
}

export interface UsersData {
  users: UserInfo[];
}

export interface RolesData {
  roles: Role[];
}

export interface MessageData {
  message: string;
}
