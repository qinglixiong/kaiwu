/** 浏览器入口：事件与网络请求；HTML 全部由 render.ts 纯函数产出。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import { createViewModel, visibleTabs } from './view-model.ts';
import { renderPage } from './render.ts';
import type { ViewUser, ViewData, ScopeInfo, UserItem, RoleItem, DeptItem, PostItem, MenuItem, DictTypeItem, DictDataItem, ConfigItem, OperLogItem, GenTableItem, OperStats, Dashboard } from './types.d.ts';

interface AppState {
  user: ViewUser | null;
  perms: string[];
  activeTab: string;
  token: string | null;
  data: ViewData;
  banner: string | null;
  error: string | null;
  loginError: string | null;
}

const state: AppState = {
  user: null,
  perms: [],
  activeTab: 'dashboard',
  token: null,
  data: {},
  banner: null,
  error: null,
  loginError: null,
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formObject(event: Event): Record<string, string> {
  const elements = (event.target as { elements?: Iterable<{ name?: string; value?: string }> } | null)?.elements;
  const out: Record<string, string> = {};
  for (const el of elements ?? []) if (el.name) out[el.name] = el.value ?? '';
  return out;
}

async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (state.token) headers.authorization = `Bearer ${state.token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const init: RequestInit = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(path, init);
  const payload = await res.json() as { ok?: boolean; data?: unknown; error?: { code?: string; message?: string } };
  if (!payload.ok) throw new Error(payload.error?.code === ERROR_CODES.UNAUTHORIZED ? '请先登录' : payload.error?.message ?? '请求失败');
  return payload.data as T;
}

async function loadTab(): Promise<void> {
  const tab = state.activeTab;
  const data: ViewData = {};
  if (tab === 'dashboard') {
    data.dashboard = await api<Dashboard>(CONSTANTS.DASHBOARD_PATH);
    data.depts = (await api<{ depts: DeptItem[] }>('/api/depts')).depts;
  } else if (tab === 'users') {
    const res = await api<{ users: UserItem[]; scope: ScopeInfo }>('/api/users');
    data.users = res.users;
    data.scope = res.scope;
    data.depts = (await api<{ depts: DeptItem[] }>('/api/depts')).depts;
    data.roles = (await api<{ roles: RoleItem[] }>('/api/roles')).roles;
  } else if (tab === 'roles') data.roles = (await api<{ roles: RoleItem[] }>('/api/roles')).roles;
  else if (tab === 'depts') data.depts = (await api<{ depts: DeptItem[] }>('/api/depts')).depts;
  else if (tab === 'posts') data.posts = (await api<{ posts: PostItem[] }>('/api/posts')).posts;
  else if (tab === 'menus') data.menus = (await api<{ menus: MenuItem[] }>('/api/menus')).menus;
  else if (tab === 'dicts') {
    data.dictTypes = (await api<{ types: DictTypeItem[] }>('/api/dict/types')).types;
    data.dictData = (await api<{ data: DictDataItem[] }>('/api/dict/data')).data;
  } else if (tab === 'configs') data.configs = (await api<{ configs: ConfigItem[] }>('/api/configs')).configs;
  else if (tab === 'logs') {
    data.operLogs = (await api<{ rows: OperLogItem[] }>('/api/monitor/oper-logs')).rows;
    data.operStats = await api<OperStats>('/api/monitor/oper-logs/stats');
  } else if (tab === 'codegen') {
    data.genTables = (await api<{ tables: GenTableItem[] }>('/api/tool/gen/tables')).tables;
    data.genImportable = (await api<{ tables: GenTableItem[] }>('/api/tool/gen/importable')).tables;
  }
  state.data = data;
}

function paint(): void {
  const root = document.getElementById('app');
  if (!root) return;
  const model = createViewModel({
    user: state.user, perms: state.perms, activeTab: state.activeTab,
    data: state.data, banner: state.banner, error: state.error,
  });
  root.innerHTML = renderPage(model, Boolean(state.user), state.loginError);
  bind();
}

async function refresh(): Promise<void> {
  const [navRes, meRes] = await Promise.all([
    api<{ perms: string[] }>(CONSTANTS.NAV_PATH),
    api<{ user: ViewUser }>(CONSTANTS.SESSION_PATH),
  ]);
  state.perms = navRes.perms;
  state.user = meRes.user;
  const tabs = visibleTabs(state.perms);
  if (!tabs.some((t) => t.id === state.activeTab)) state.activeTab = tabs[0]?.id ?? 'dashboard';
  await loadTab();
}

function bind(): void {
  document.getElementById('login-form')?.addEventListener('submit', (event: Event) => {
    event.preventDefault();
    void (async () => {
      state.loginError = null;
      try {
        const result = await api<{ token: string }>(CONSTANTS.LOGIN_PATH, 'POST', formObject(event));
        state.token = result.token;
        try { sessionStorage.setItem('scaffold_token', result.token); } catch { /* 内存态 */ }
        await refresh();
        paint();
      } catch (error) {
        state.loginError = errorMessage(error);
        paint();
      }
    })();
  });

  document.getElementById('logout')?.addEventListener('click', () => {
    void (async () => {
      await api(CONSTANTS.LOGOUT_PATH, 'POST').catch(() => undefined);
      state.token = null;
      state.user = null;
      state.perms = [];
      state.banner = null;
      state.error = null;
      state.loginError = null;
      try { sessionStorage.removeItem('scaffold_token'); } catch { /* 忽略 */ }
      paint();
    })();
  });

  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((node) => {
    node.addEventListener('click', () => {
      state.activeTab = node.dataset.tab ?? '';
      state.banner = null;
      state.error = null;
      void (async () => {
        try { await loadTab(); } catch (error) { state.error = errorMessage(error); }
        paint();
      })();
    });
  });

  document.getElementById('user-add-form')?.addEventListener('submit', (event: Event) => {
    event.preventDefault();
    void (async () => {
      const form = formObject(event);
      state.error = null;
      try {
        await api('/api/users', 'POST', {
          username: form.username, nickname: form.nickname, password: form.password,
          deptId: Number(form.deptId), roleId: Number(form.roleId), status: 1,
        });
        await loadTab();
        state.banner = `用户「${form.username}」已新增`;
        paint();
      } catch (error) { state.error = errorMessage(error); paint(); }
    })();
  });

  document.getElementById('gen-import-form')?.addEventListener('submit', (event: Event) => {
    event.preventDefault();
    void (async () => {
      const form = formObject(event);
      state.error = null;
      try {
        const result = await api<{ imported: number }>('/api/tool/gen/import', 'POST', { tableNames: [form.tableNames] });
        await loadTab();
        state.banner = `已导入 ${result.imported} 张表`;
        paint();
      } catch (error) { state.error = errorMessage(error); paint(); }
    })();
  });
}

async function boot(): Promise<void> {
  let token: string | null = null;
  try { token = sessionStorage.getItem('scaffold_token'); } catch { /* 忽略 */ }
  if (token) {
    state.token = token;
    try { await refresh(); paint(); return; } catch { state.token = null; }
  }
  paint();
}

void boot();
