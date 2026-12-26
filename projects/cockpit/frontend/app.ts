/** 浏览器入口：事件与网络；HTML 由 render.ts 纯函数产出。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import { createViewModel, visibleTabs } from './view-model.ts';
import { renderPage } from './render.ts';
import type { ViewData, ViewUser } from './types.d.ts';
import type { Account, Artifact, AuditEntry, Category, DesignRecord, HelpScope, LedgerEntry, Project, RoleInfo, ServiceInfo, Settings } from '../contracts/types.d.ts';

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
  activeTab: 'projects',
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

interface ApiPayload {
  ok?: boolean;
  data?: unknown;
  error?: { code?: string; message?: string };
}

async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (state.token) headers.authorization = `Bearer ${state.token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const init: RequestInit = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(path, init);
  const payload = await res.json() as ApiPayload;
  if (!payload.ok) {
    throw new Error(payload.error?.code === ERROR_CODES.FORBIDDEN
      ? `无权操作：${payload.error?.message ?? ''}`
      : payload.error?.message ?? '请求失败');
  }
  return payload.data as T;
}

async function loadTab(): Promise<void> {
  const tab = state.activeTab;
  const data: ViewData = { ...state.data };
  const load = async <T>(action: string): Promise<T> => (await api<{ rows: T }>(`/api/${action}`)).rows;
  if (tab === 'projects') { data.projects = await load<Project[]>('projects.list'); }
  else if (tab === 'ledger') { data.ledger = await load<LedgerEntry[]>('ledger.list'); data.projects = await load<Project[]>('projects.list'); }
  else if (tab === 'categories') data.categories = await load<Category[]>('categories.list');
  else if (tab === 'artifacts') data.artifacts = await load<Artifact[]>('artifacts.list');
  else if (tab === 'design') data['design-assets'] = await load<DesignRecord[]>('design-assets.list');
  else if (tab === 'help') data.help = await load<HelpScope[]>('help.list');
  else if (tab === 'accounts') { data.accounts = await load<Account[]>('accounts.list'); data.roles = await load<RoleInfo[]>('roles.list'); }
  else if (tab === 'audit') data.audit = await load<AuditEntry[]>('audit.list');
  else if (tab === 'settings') { data.services = await load<ServiceInfo[]>('services.list'); data.settings = (await api<{ row: Settings }>('/api/settings.get')).row; }
  state.data = data;
}

function paint(): void {
  const root = document.getElementById('app');
  if (!root) return;
  root.innerHTML = renderPage(createViewModel({
    user: state.user, perms: state.perms, tabs: visibleTabs(state.perms),
    activeTab: state.activeTab, data: state.data, banner: state.banner, error: state.error,
  }), Boolean(state.user), state.loginError);
  bind();
}

function bind(): void {
  document.getElementById('login-form')?.addEventListener('submit', (event: Event) => {
    event.preventDefault();
    void (async () => {
      state.loginError = null;
      try {
        const result = await api<{ token: string }>(CONSTANTS.LOGIN_PATH, 'POST', formObject(event));
        state.token = result.token;
        try { sessionStorage.setItem('cockpit_token', result.token); } catch { /* 内存态 */ }
        await refresh();
        paint();
      } catch (error) { state.loginError = errorMessage(error); paint(); }
    })();
  });

  document.getElementById('logout')?.addEventListener('click', () => {
    void (async () => {
      await api(CONSTANTS.LOGOUT_PATH, 'POST').catch(() => undefined);
      state.token = null; state.user = null; state.perms = []; state.banner = null; state.error = null;
      try { sessionStorage.removeItem('cockpit_token'); } catch { /* 忽略 */ }
      paint();
    })();
  });

  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((node) => {
    node.addEventListener('click', () => {
      state.activeTab = node.dataset.tab ?? '';
      state.banner = null; state.error = null;
      void (async () => {
        try { await loadTab(); } catch (error) { state.error = errorMessage(error); }
        paint();
      })();
    });
  });

  const bindForm = (id: string, action: string, transform: (form: Record<string, string>) => unknown = (x) => x): void => {
    document.getElementById(id)?.addEventListener('submit', (event: Event) => {
      event.preventDefault();
      void (async () => {
        state.error = null; state.banner = null;
        try {
          const result = await api<{ message?: string }>(`/api/${action}`, 'POST', transform(formObject(event)));
          await loadTab();
          state.banner = result.message ?? '已保存';
          paint();
        } catch (error) { state.error = errorMessage(error); paint(); }
      })();
    });
  };
  bindForm('project-form', 'projects.save');
  bindForm('ledger-form', 'ledger.save', (f) => ({ ...f, amount: Number(f.amount) }));
  bindForm('account-form', 'accounts.create');

  document.getElementById('design-search')?.addEventListener('submit', (event: Event) => {
    event.preventDefault();
    void (async () => {
      const form = formObject(event);
      state.data.designKeyword = form.q;
      state.data.designGroup = form.group;
      await loadTab();
      paint();
    })();
  });

  document.querySelectorAll<HTMLElement>('[data-help-scope]').forEach((node) => {
    node.addEventListener('click', () => { state.data.helpScope = node.dataset.helpScope; paint(); });
  });
  document.querySelectorAll<HTMLElement>('[data-help-atom]').forEach((node) => {
    node.addEventListener('click', () => { state.data.helpAtom = node.dataset.helpAtom; paint(); });
  });
}

async function refresh(): Promise<void> {
  const [nav, session] = await Promise.all([
    api<{ perms: string[] }>(CONSTANTS.NAV_PATH),
    api<{ user: ViewUser }>(CONSTANTS.SESSION_PATH),
  ]);
  state.perms = nav.perms;
  state.user = session.user;
  const tabs = visibleTabs(state.perms);
  if (!tabs.some((t) => t.id === state.activeTab)) state.activeTab = tabs[0]?.id ?? 'projects';
  await loadTab();
}

async function boot(): Promise<void> {
  let token: string | null = null;
  try { token = sessionStorage.getItem('cockpit_token'); } catch { /* 忽略 */ }
  if (token) {
    state.token = token;
    try { await refresh(); paint(); return; } catch { state.token = null; }
  }
  paint();
}

void boot();
