/** 业务装配套（独立迁移版）· 纯类型声明，无运行时逻辑。 */

export type ErrorCode =
  | 'UNAUTHORIZED' | 'FORBIDDEN' | 'VALIDATION_FAILED' | 'NOT_FOUND'
  | 'CONFLICT' | 'BAD_JSON' | 'METHOD_NOT_ALLOWED' | 'INTERNAL_ERROR';

export type Role = 'admin' | 'sales' | 'viewer';
export type OrderStatus = 'draft' | 'submitted' | 'paid' | 'cancelled';

export interface FieldDef {
  name: string;
  label: string;
  type: 'string' | 'number' | 'integer' | 'boolean' | 'enum' | 'json' | 'file';
  required?: boolean;
  unique?: boolean;
  sensitive?: boolean;
  encrypted?: boolean;
  enum?: string[];
  min?: number;
  max?: number;
  maxLength?: number;
  default?: unknown;
}

export interface ResourceContract {
  name: string;
  title: string;
  fields: FieldDef[];
  softDelete?: boolean;
  timestamps?: boolean;
  audit?: boolean;
  dataScope?: { ownerField: string; deptField: string };
  workflow?: Record<string, { from: string | string[]; to: string; permission: string; guards?: string[] }>;
  useCases?: Array<{ name: string; permission: string }>;
  approvals?: Array<{ name: string; permission: string }>;
  automations?: Array<{ name: string; event: string; when: { field: string; op: string; value: number }; maxAttempts: number; backoffMs: number }>;
}

export interface Actor {
  id: string;
  account: string;
  name: string;
  role: Role;
  deptIds: string[];
  permissions: string[];
  allScope: boolean;
}

export interface ApiOk<T> {
  ok: true;
  data: T;
}

export interface ApiErrorBody {
  ok: false;
  error: { code: ErrorCode; message: string; fields?: Record<string, string> };
}

export interface HealthData {
  status: 'ok';
  service: string;
  contracts: number;
  tenants: string[];
  events: number;
}
