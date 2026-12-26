/** 前端视图模型：导航分区投影、台账汇总与帮助/设计资产检索，纯函数。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { DesignComponent, DesignGroup, DesignRecord } from '../contracts/types.d.ts';
import type { ViewData, ViewUser } from './types.d.ts';

export interface Tab {
  id: string;
  label: string;
  perm: string;
}

export interface ViewModel {
  title: string;
  user: ViewUser | null;
  perms: string[];
  tabs: Tab[];
  activeTab: string;
  data: ViewData;
  banner: string | null;
  error: string | null;
}

export const TABS: Tab[] = [
  { id: 'projects', label: '项目台账', perm: 'business:view' },
  { id: 'ledger', label: '收支流水', perm: 'business:view' },
  { id: 'categories', label: '类别管理', perm: 'business:view' },
  { id: 'artifacts', label: '交付物', perm: 'business:view' },
  { id: 'design', label: '设计资产', perm: 'business:view' },
  { id: 'help', label: '帮助文档', perm: 'business:view' },
  { id: 'accounts', label: '账号与角色', perm: 'manage:view' },
  { id: 'audit', label: '审计日志', perm: 'manage:view' },
  { id: 'settings', label: '系统设置与适配器', perm: 'manage:view' },
];

export function visibleTabs(perms: string[]): Tab[] {
  return TABS.filter((tab) => perms.includes('*') || perms.includes(tab.perm));
}

export function canWrite(perms: string[], perm: string): boolean {
  return perms.includes('*') || perms.includes(perm);
}

export function ledgerSummary(rows: Array<{ direction: string; amount: number }>): { income: number; expense: number } {
  return rows.reduce(
    (acc, row) => {
      if (row.direction === '收入') acc.income += Number(row.amount);
      else acc.expense += Number(row.amount);
      return acc;
    },
    { income: 0, expense: 0 },
  );
}

export function filterComponents(record: DesignRecord | undefined, keyword: string, groupId = ''): DesignComponent[] {
  const q = keyword.trim().toLowerCase();
  const groups: DesignGroup[] = record?.groups ?? [];
  const comps: DesignComponent[] = record?.components ?? [];
  const scope = groupId ? groups.filter((g) => g.id === groupId) : groups;
  return scope.flatMap((g) => g.items
    .map((it) => comps.find((c) => c.name === it.name))
    .filter((c): c is DesignComponent => c !== undefined && (!q || [c.zh, c.name, c.summary, ...(c.useCases ?? [])].join(' ').toLowerCase().includes(q))));
}

export function createViewModel(input: Omit<ViewModel, 'title' | 'tabs'> & { tabs?: Tab[] | undefined }): ViewModel {
  return { ...input, title: CONSTANTS.PAGE_TITLE, tabs: input.tabs ?? visibleTabs(input.perms) };
}
