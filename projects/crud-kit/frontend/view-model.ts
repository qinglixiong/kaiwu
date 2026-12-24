/** 前端视图模型：按角色权限投影资源菜单与工作流按钮，纯函数。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };

export interface ViewModel {
  title: string;
  user: { account: string; name: string; role: string } | null;
  perms: string[];
  resources: Array<{ name: string; title: string }>;
  activeResource: string;
  rows: any[];
  total: number;
  report?: { rows: any[] };
  modules?: any;
  banner: string | null;
  error: string | null;
  can: (perm: string) => boolean;
}

export function can(perms: string[], perm: string): boolean {
  return perms.includes('*') || perms.includes(perm);
}

export function createViewModel(input: Omit<ViewModel, 'title' | 'can'>): ViewModel {
  return {
    ...input,
    title: CONSTANTS.PAGE_TITLE,
    can: (perm: string) => Boolean(input.user) && can(input.perms, perm),
  };
}

export function statusBadge(status: string): string {
  return CONSTANTS.ORDER_STATUSES.includes(status) ? status : String(status ?? '');
}
