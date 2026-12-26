/** 驾驶舱后端类型声明：仅类型，无运行时逻辑。 */
import type {
  Artifact, AuditEntry, Category, DesignRecord, HelpScope, LedgerEntry, Project, Role, RoleInfo, ServiceInfo, Settings,
} from '../contracts/types.d.ts';

export interface AppContext {
  serviceName: string;
}

/** 账号落盘记录：比对外账号多一个口令哈希字段。 */
export interface AccountRecord {
  id: string;
  username: string;
  name: string;
  role: Role;
  active: boolean;
  passwordHash: string;
}

/** 业务动作可操作的集合名（与 CockpitDatabase 的数组字段一一对应）。 */
export type CollectionKey =
  | 'projects' | 'categories' | 'ledger' | 'artifacts' | 'services'
  | 'design-assets' | 'help' | 'settings' | 'roles' | 'accounts';

/** 服务内存数据库：全部集合均为数组，持久化为整体快照。 */
export interface CockpitDatabase {
  projects: Project[];
  categories: Category[];
  ledger: LedgerEntry[];
  artifacts: Artifact[];
  services: ServiceInfo[];
  'design-assets': DesignRecord[];
  help: HelpScope[];
  settings: Settings[];
  roles: RoleInfo[];
  accounts: AccountRecord[];
  audit: AuditEntry[];
}
