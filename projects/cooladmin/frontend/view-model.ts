/** 前端视图模型：cool-admin 权限视图投影与菜单树展平，纯函数。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };

export interface ViewModel {
  title: string;
  user: { id: number; username: string; name: string; nickName: string } | null;
  perms: string[];
  menuTree: any[];
  activePage: string;
  data: Record<string, any>;
  can: (perm: string) => boolean;
  banner: string | null;
  error: string | null;
}

export function flattenMenu(menus: any[], depth = 0): Array<any & { depth: number }> {
  return (menus ?? []).flatMap((m) => [{ ...m, depth }, ...flattenMenu(m.children ?? [], depth + 1)]);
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
