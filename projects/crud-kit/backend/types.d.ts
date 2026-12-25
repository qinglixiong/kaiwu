/** 后端共享类型声明（纯类型，不参与构建产物）。 */
import type { Actor, ResourceContract, Role } from '../contracts/types.d.ts';

export interface ApiContext {
  serviceName: string;
}

/** actorOf 只依赖请求头（真实 IncomingMessage 与测试伪请求都满足）。 */
export interface AuthRequest {
  headers: Record<string, string | string[] | undefined>;
}

/** 资源行：字段由 resources.schema.json 契约驱动，行内是动态键值。 */
export type Row = Record<string, unknown>;

export interface Account {
  id: string;
  account: string;
  name: string;
  role: Role;
  deptIds: string[];
  passwordHash: string;
}

export interface OutboxEvent {
  id: string;
  position: number;
  tenantId: string;
  event: { type: string; resource: string; id: string; actor: string };
  at: string;
}

export interface DomainEvent {
  type: string;
  id: string;
  tenantId: string;
  actor: string;
  at: string;
}

export interface Notification {
  id: string;
  subject: string;
  amount: unknown;
}

export interface InboxItem {
  id: string;
  kind: string;
  to: string;
  title: string;
  body: string;
}

export interface Webhook {
  id: string;
  connector: string;
  payload: Record<string, unknown>;
}

export interface ApprovalLevel {
  name: string;
  mode: string;
  roles: string[];
  decisions: unknown[];
}

export interface Approval {
  id: string;
  name: string;
  orderId: string;
  status: string;
  currentLevel: number;
  tenantId: string;
  levels: ApprovalLevel[];
}

export interface StoredFile {
  contentType: string;
  size: number;
}

/** 14 个契约资源的数据桶；具名键保证常用资源读写不因索引签名变可选。 */
export interface ServiceData {
  customers: Row[];
  orders: Row[];
  'order-items': Row[];
  inventory: Row[];
  products: Row[];
  organizations: Row[];
  departments: Row[];
  dictionaries: Row[];
  menus: Row[];
  roles: Row[];
  users: Row[];
  parameters: Row[];
  'notification-templates': Row[];
  'audit-logs': Row[];
  [resource: string]: Row[];
}

/** createOrderWithItems 返回（含幂等重放标记）。 */
export interface OrderWithItemsResult {
  order: Row;
  items: Row[];
  stock: unknown;
  idempotentReplay?: boolean;
}

export interface ServiceState {
  seq: number;
  accounts: Account[];
  sessions: Record<string, string>;
  data: ServiceData;
  outbox: OutboxEvent[];
  events: DomainEvent[];
  notifications: Notification[];
  inbox: InboxItem[];
  webhooks: Webhook[];
  approvals: Approval[];
  idempotency: Record<string, OrderWithItemsResult>;
  files: Record<string, StoredFile>;
}

/** createOrderOps 依赖的内核能力（由 service.ts 注入）。 */
export interface OrderOpsContext {
  state: ServiceState;
  RESOURCES: ResourceContract[];
  CONTRACT_BY_NAME: Record<string, ResourceContract>;
  rowsOf: (resource: string, tenant: string) => Row[];
  bucket: (resource: string) => Row[];
  inScope: (row: Row, actor: Actor, contract: ResourceContract, allScope?: boolean) => boolean;
  audit: (actor: Actor, tenant: string, resource: string, action: string, id: string, before: Row | null, after: Row | null) => void;
  commit: () => void;
  now: () => string;
  nextId: (prefix: string) => string;
  require: (actor: Actor, perm: string) => void;
  maskRow: (row: Row, actor: Actor, contract: ResourceContract) => Row;
}
