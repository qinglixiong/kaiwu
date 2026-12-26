/** 前端视图模型：菜单授权投影、数据范围标签与统计卡片，纯函数。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { ViewData } from './types.d.ts';

export interface ViewModel {
  title: string;
  user: { id: number; username: string; nickname: string } | null;
  nav?: Array<{ id: number; label: string; name?: string; children?: Array<{ id: number; label: string; name?: string }> }> | undefined;
  perms: string[];
  activeTab: string;
  data: ViewData;
  can: (perm: string) => boolean;
  banner: string | null;
  error: string | null;
}

export const TABS = [
  { id: 'dashboard', label: '工作台', perm: null },
  { id: 'users', label: '用户管理', perm: 'system:user:list' },
  { id: 'roles', label: '角色管理', perm: 'system:role:list' },
  { id: 'depts', label: '部门管理', perm: 'system:dept:list' },
  { id: 'posts', label: '岗位管理', perm: 'system:post:list' },
  { id: 'menus', label: '菜单管理', perm: 'system:menu:list' },
  { id: 'dicts', label: '字典管理', perm: 'system:dict:list' },
  { id: 'configs', label: '参数配置', perm: 'system:config:list' },
  { id: 'logs', label: '日志监控', perm: 'monitor:operlog:list' },
  { id: 'codegen', label: '代码生成', perm: 'tool:gen:list' },
];

export function createViewModel(input: Omit<ViewModel, 'title' | 'can'>): ViewModel {
  return {
    ...input,
    title: CONSTANTS.PAGE_TITLE,
    can: (perm: string) => Boolean(input.user) && (input.perms.includes('*') || input.perms.includes(perm)),
  };
}

export function visibleTabs(perms: string[]): typeof TABS {
  return TABS.filter((tab) => !tab.perm || perms.includes('*') || perms.includes(tab.perm));
}

export function scopeLabel(scope: { allScope: boolean; deptIds: number[] }): string {
  if (scope.allScope) return 'ALL（全部数据）';
  if (scope.deptIds.length) return `部门 [${scope.deptIds.join(', ')}] ＋ 本人`;
  return '仅本人';
}
