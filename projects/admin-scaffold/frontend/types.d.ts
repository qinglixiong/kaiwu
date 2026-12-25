export interface EventLike {
  preventDefault(): void;
  target: unknown;
}

export interface ElementLike {
  value: string;
  textContent: string;
  innerHTML: string;
  hidden: boolean;
  dataset: Record<string, string>;
  querySelectorAll(selector: string): Iterable<ElementLike>;
  addEventListener(type: string, listener: (event: EventLike) => void): void;
}

export interface ViewUser {
  id: number;
  username: string;
  nickname: string;
}

export interface ScopeInfo {
  allScope: boolean;
  deptIds: number[];
}

export type UserItem = {
  id: number;
  username: string;
  nickname: string;
  deptName?: string | undefined;
  roleName?: string | undefined;
  status: number | string;
};

export type RoleItem = {
  id: number;
  name: string;
  code: string;
  dataScope: string;
  remark?: string | undefined;
};

export type DeptItem = {
  id: number;
  name: string;
  ancestors: string;
  leader?: string | undefined;
};

export type PostItem = {
  id: number;
  name: string;
  code: string;
  sort: number;
};

export type MenuItem = {
  id: number;
  name: string;
  type?: string | undefined;
  menuType?: string | undefined;
  permission?: string | undefined;
  children?: MenuItem[] | undefined;
};

export type DictTypeItem = { id: number; name: string; type: string };
export type DictDataItem = { id: number; type: string; label: string; value: string };
export type ConfigItem = { id: number; name: string; key: string; value: string };
export type OperLogItem = { id: number; module: string; action: string; operName: string; result: number | string };

export type GenTableItem = {
  id?: number | undefined;
  tableName: string;
  tableComment: string;
  className: string;
};

export type OperStats = { total?: number | undefined; success?: number | undefined; failed?: number | undefined };

export type Dashboard = {
  roleName?: string | undefined;
  visibleUserCount?: number | undefined;
  totalUsers?: number | undefined;
  menuCount?: number | undefined;
  oper24h?: number | undefined;
  operFailed?: number | undefined;
  deptCount?: number | undefined;
  roleCount?: number | undefined;
};

export interface ViewData {
  users?: UserItem[] | undefined;
  roles?: RoleItem[] | undefined;
  depts?: DeptItem[] | undefined;
  posts?: PostItem[] | undefined;
  menus?: MenuItem[] | undefined;
  dictTypes?: DictTypeItem[] | undefined;
  dictData?: DictDataItem[] | undefined;
  configs?: ConfigItem[] | undefined;
  operLogs?: OperLogItem[] | undefined;
  operStats?: OperStats | undefined;
  genTables?: GenTableItem[] | undefined;
  genImportable?: GenTableItem[] | undefined;
  dashboard?: Dashboard | undefined;
  scope?: ScopeInfo | undefined;
}
