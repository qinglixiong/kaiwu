/** 浏览器入口：验证码登录、权限菜单与业务数据请求；HTML 由 render.ts 纯函数产出。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { ApiEnvelope } from '../contracts/types.d.ts';
import { createViewModel, flattenMenu } from './view-model.ts';
import type { ViewModel } from './view-model.ts';
import { renderPage } from './render.ts';

interface AppState {
  user: ViewModel['user'];
  perms: string[];
  menuTree: ViewModel['menuTree'];
  activePage: string;
  token: string | null;
  data: Record<string, unknown>;
  banner: string | null;
  error: string | null;
  loginError: string | null;
}

interface ListPayload {
  list: unknown[];
}

interface PermMenu {
  user: NonNullable<ViewModel['user']>;
  perms: string[];
  menus: ViewModel['menuTree'];
}

interface LoginResult {
  token: string;
}

const state: AppState = {
  user: null, perms: [], menuTree: [], activePage: 'home',
  token: null, data: {}, banner: null, error: null, loginError: null,
};

function formObject(event: Event): Record<string, string> {
  const out: Record<string, string> = {};
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return out;
  for (const el of Array.from(form.elements)) {
    if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement || el instanceof HTMLButtonElement) {
      if (el.name) out[el.name] = el.value;
    }
  }
  return out;
}

async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (state.token) headers.authorization = `Bearer ${state.token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = (await res.json()) as ApiEnvelope<T>;
  if (payload.code !== CONSTANTS.OK_CODE) throw new Error(payload.message ?? '请求失败');
  return payload.data;
}

async function loadCaptcha(): Promise<void> {
  state.data = { ...state.data, captcha: await api(CONSTANTS.CAPTCHA_PATH) };
}

async function loadPage(): Promise<void> {
  const page = state.activePage;
  const data: Record<string, unknown> = {};
  if (page === 'home') data.dashboard = await api('/admin-api/base/sys/dashboard');
  else if (page === 'sys/user') data.users = (await api<ListPayload>('/admin-api/base/sys/user/list')).list;
  else if (page === 'sys/role') data.roles = (await api<ListPayload>('/admin-api/base/sys/role/list')).list;
  else if (page === 'sys/param') data.params = (await api<ListPayload>('/admin-api/base/sys/param/list')).list;
  else if (page === 'sys/log') data.logs = (await api<ListPayload>('/admin-api/base/sys/log/list')).list;
  else if (page === 'task/list') data.tasks = (await api<ListPayload>('/admin-api/task/info/list')).list;
  else if (page === 'dict/list') data.dictTypes = (await api<ListPayload>('/admin-api/dict/type/list')).list;
  else if (page === 'recycle/data') data.recycle = (await api<ListPayload>('/admin-api/recycle/data/list')).list;
  else if (page === 'demo/crud') data.demo = await api('/admin-api/demo/crud/get');
  state.data = { ...state.data, ...data };
}

function paint(): void {
  const root = document.getElementById('app');
  if (!root) return;
  root.innerHTML = renderPage(createViewModel({
    user: state.user, perms: state.perms, menuTree: state.menuTree, activePage: state.activePage,
    data: state.data, banner: state.banner, error: state.error,
  }), Boolean(state.user), state.loginError);
  bind();
}

function bind(): void {
  document.getElementById('refresh-captcha')?.addEventListener('click', () => {
    void (async () => { await loadCaptcha(); paint(); })();
  });
  document.getElementById('login-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    void (async () => {
      state.loginError = null;
      try {
        const result = await api<LoginResult>(CONSTANTS.LOGIN_PATH, 'POST', formObject(event));
        state.token = result.token;
        try { sessionStorage.setItem('cooladmin_token', result.token); } catch { /* 内存态 */ }
        const permmenu = await api<PermMenu>(CONSTANTS.PERMMENU_PATH);
        state.user = permmenu.user;
        state.perms = permmenu.perms;
        state.menuTree = permmenu.menus;
        const routes = flattenMenu(state.menuTree).filter((m) => m.type === 1).map((m) => m.router);
        state.activePage = routes.includes('home') ? 'home' : (routes[0] ?? 'home');
        await loadPage();
        paint();
      } catch (error) {
        state.loginError = error instanceof Error ? error.message : String(error);
        await loadCaptcha();
        paint();
      }
    })();
  });

  document.getElementById('logout')?.addEventListener('click', () => {
    void (async () => {
      await api(CONSTANTS.LOGOUT_PATH, 'POST').catch(() => undefined);
      state.token = null; state.user = null; state.perms = []; state.menuTree = [];
      state.banner = null; state.error = null;
      try { sessionStorage.removeItem('cooladmin_token'); } catch { /* 忽略 */ }
      await loadCaptcha();
      paint();
    })();
  });

  document.querySelectorAll<HTMLElement>('[data-router]').forEach((node) => {
    node.addEventListener('click', () => {
      state.activePage = node.dataset.router ?? '';
      state.banner = null; state.error = null;
      void (async () => {
        try { await loadPage(); } catch (error) { state.error = error instanceof Error ? error.message : String(error); }
        paint();
      })();
    });
  });

  document.getElementById('user-add-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    void (async () => {
      const form = formObject(event);
      state.error = null;
      try {
        await api('/admin-api/base/sys/user/add', 'POST', form);
        await loadPage();
        state.banner = `用户「${form.username}」已新建`;
        paint();
      } catch (error) { state.error = error instanceof Error ? error.message : String(error); paint(); }
    })();
  });
}

async function boot(): Promise<void> {
  await loadCaptcha();
  let token: string | null = null;
  try { token = sessionStorage.getItem('cooladmin_token'); } catch { /* 忽略 */ }
  if (token) {
    state.token = token;
    try {
      const permmenu = await api<PermMenu>(CONSTANTS.PERMMENU_PATH);
      state.user = permmenu.user; state.perms = permmenu.perms; state.menuTree = permmenu.menus;
      await loadPage();
    } catch {
      state.token = null; state.user = null; state.perms = []; state.menuTree = [];
    }
  }
  paint();
}

void boot();
