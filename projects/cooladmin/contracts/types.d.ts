/** CoolAdmin 内化版（独立迁移版）· 纯类型声明，无运行时逻辑。 */

export type ErrorCode =
  | 'NOT_FOUND' | 'BAD_JSON' | 'VALIDATION_FAILED' | 'METHOD_NOT_ALLOWED' | 'INTERNAL_ERROR';

export type MenuType = 0 | 1 | 2;
export type UserStatus = 0 | 1;

export interface CoolUser {
  id: number;
  username: string;
  nickName: string;
  name?: string;
  password?: string;
  roleIdList?: number[];
  departmentIdList?: number[];
  status?: UserStatus;
}

export interface MenuNode {
  id: number;
  parentId: number | null;
  name: string;
  router?: string;
  perms?: string | null;
  type: MenuType;
  icon?: string;
  orderNum?: number;
  isShow?: boolean;
  children?: MenuNode[];
}

export interface Role {
  id: number;
  name: string;
  label: string;
  remark?: string;
  menuIdList?: number[];
}

export interface PermMenu {
  menus: MenuNode[];
  perms: string[];
  user: { id: number; username: string; name: string; nickName: string };
}

export interface ApiEnvelope<T> {
  code: number;
  message: string;
  data: T;
}

export interface HealthData {
  status: 'ok';
  service: string;
  users: number;
  roles: number;
  sessions: number;
}

export interface ApiErrorBody {
  ok: false;
  error: { code: ErrorCode; message: string };
}
