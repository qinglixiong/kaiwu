/** 前端类型声明：仅类型，无运行时逻辑。 */
import type {
  Account, Artifact, AuditEntry, Category, DesignRecord, HelpScope, LedgerEntry, Project, RoleInfo, ServiceInfo, Settings,
} from '../contracts/types.d.ts';

export interface EventLike {
  preventDefault(): void;
  target: unknown;
}

export interface ElementLike {
  value: string;
  hidden: boolean;
  dataset: Record<string, string>;
  querySelectorAll(selector: string): Iterable<ElementLike>;
  addEventListener(type: string, listener: (event: EventLike) => void): void;
}

/** 登录态用户（前端只消费这三个字段）。 */
export interface ViewUser {
  username: string;
  name: string;
  role: string;
}

/** 各页签加载到内存的视图数据。 */
export interface ViewData {
  projects?: Project[] | undefined;
  ledger?: LedgerEntry[] | undefined;
  categories?: Category[] | undefined;
  artifacts?: Artifact[] | undefined;
  'design-assets'?: DesignRecord[] | undefined;
  designKeyword?: string | undefined;
  designGroup?: string | undefined;
  help?: HelpScope[] | undefined;
  helpScope?: string | undefined;
  helpAtom?: string | undefined;
  accounts?: Account[] | undefined;
  roles?: RoleInfo[] | undefined;
  audit?: AuditEntry[] | undefined;
  services?: ServiceInfo[] | undefined;
  settings?: Settings | undefined;
}
