/** 驾驶舱（独立迁移版）· 纯类型声明，无运行时逻辑。 */

export type ErrorCode =
  | 'UNAUTHORIZED' | 'FORBIDDEN' | 'VALIDATION_FAILED' | 'NOT_FOUND'
  | 'CONFLICT' | 'BAD_JSON' | 'METHOD_NOT_ALLOWED' | 'INTERNAL_ERROR';

export type Role = 'admin' | 'operator' | 'viewer';
export type Section = 'business' | 'manage';
export type Access = 'view' | 'write';
export type LedgerDirection = '收入' | '支出';
export type ProjectStatus = '规划中' | '进行中' | '已完成' | '已归档';
export type ArtifactStatus = '草稿' | '已完成' | '已发布';

export interface Project {
  id: string;
  name: string;
  code: string;
  owner: string;
  status: ProjectStatus;
  progress: number;
  summary: string;
  repo: string;
  archived?: boolean;
}

export interface Category {
  id: string;
  name: string;
  description?: string;
  rule?: string;
  tone: string;
  order: number;
}

export interface LedgerEntry {
  id?: string;
  date: string;
  projectId: string;
  categoryId: string;
  direction: LedgerDirection;
  amount: number;
  title: string;
  note: string;
}

export interface Artifact {
  id?: string;
  name: string;
  projectId: string;
  version: string;
  kind: string;
  status: ArtifactStatus;
  path: string;
  note: string;
}

export interface ServiceInfo {
  id: string;
  name: string;
  kind: string;
  status: string;
  note: string;
}

export interface Account {
  id: string;
  username: string;
  name: string;
  role: Role;
  active: boolean;
}

export interface RoleInfo {
  id: string;
  name: string;
  permissions: string[];
}

export interface AuditEntry {
  id: number;
  action: string;
  detail: string;
  actor: string;
  at: string;
}

export interface Settings {
  id: 'site';
  siteName: string;
  brand: string;
  locale: string;
  announcement: string;
  maintenance: boolean;
}

export interface SessionUser {
  id: string;
  username: string;
  name: string;
  role: Role;
}

export interface ApiOk<T> {
  ok: true;
  data: T;
}

/** 设计资产分组条目。 */
export interface DesignGroupItem {
  name: string;
  title?: string;
}

export interface DesignGroup {
  id: string;
  title: string;
  items: DesignGroupItem[];
}

export interface DesignComponent {
  name: string;
  zh: string;
  summary: string;
  useCases?: string[];
}

/** 设计资产记录（design-assets 集合的单行）。 */
export interface DesignRecord {
  id?: string;
  groups: DesignGroup[];
  components: DesignComponent[];
  recipes?: unknown[];
}

/** 帮助文档正文块：段落 / 标题 / 代码 / 列表。 */
export interface HelpBlock {
  t?: string;
  text?: string;
  items?: string[];
}

export interface HelpDoc {
  id?: string;
  title: string;
  blocks?: HelpBlock[];
}

export interface HelpTopic {
  atomId: string;
  title: string;
  intro: string;
  docs?: HelpDoc[];
}

/** 帮助分区（help 集合的单行）。 */
export interface HelpScope {
  scope: string;
  title: string;
  topics: HelpTopic[];
}

export interface ApiErrorBody {
  ok: false;
  error: { code: ErrorCode; message: string };
}

export interface HealthData {
  status: 'ok';
  service: string;
  projects: number;
  ledger: number;
  audit: number;
}

export interface ActionData {
  message?: string;
  rows?: unknown[];
}
