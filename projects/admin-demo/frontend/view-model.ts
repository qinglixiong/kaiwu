/** 前端视图模型：按后端下发的权限点裁剪菜单与按钮，纯函数。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { NavItem, Permission, UserInfo } from '../contracts/types.d.ts';

export interface ViewModel {
  title: string;
  user: UserInfo | null;
  nav: NavItem[];
  perms: Permission[];
  users: UserInfo[];
  roles: readonly string[];
  activeNavId: string;
  canWrite: boolean;
  error: string | null;
  notice: string | null;
  demoAccounts: string;
}

export function can(perms: Permission[], required: string): boolean {
  return perms.includes('*') || perms.includes(required);
}

export function createViewModel(input: {
  user: UserInfo | null;
  nav: NavItem[];
  perms: Permission[];
  users: UserInfo[];
  roles: readonly string[];
  activeNavId: string;
  error?: string | null;
  notice?: string | null;
}): ViewModel {
  const active = input.nav.find((item) => item.id === input.activeNavId) ?? input.nav[0] ?? null;
  const accounts = CONSTANTS.DEMO_ACCOUNTS as Record<string, { password: string }>;
  const demoAccounts = Object.keys(accounts)
    .map((name) => `${name}/${accounts[name]!.password}`)
    .join(' · ');
  return {
    title: CONSTANTS.PAGE_TITLE,
    user: input.user,
    nav: input.nav,
    perms: input.perms,
    users: input.users,
    roles: input.roles,
    activeNavId: active?.id ?? '',
    canWrite: can(input.perms, 'user:write'),
    error: input.error ?? null,
    notice: input.notice ?? null,
    demoAccounts,
  };
}

export function validateCreateUser(input: Record<string, string>): string | null {
  const username = (input.username ?? '').trim().toLowerCase();
  if (!username) return '用户名不能为空';
  if (username.length > CONSTANTS.MAX_USERNAME_LENGTH) return '用户名过长';
  if (!(input.password ?? '').trim()) return '口令不能为空';
  if (!(CONSTANTS.ROLES as string[]).includes(input.role ?? '')) return '角色非法';
  return null;
}
