/** 浏览器入口：只处理事件与网络；页面 HTML 由 render.ts 纯函数产出。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import type { ApiErrorBody, ApiOk, NavData, RolesData, UsersData } from '../contracts/types.d.ts';
import { renderPage } from './render.ts';
import { createViewModel, validateCreateUser } from './view-model.ts';
import type { EventLike, ElementLike } from './types.d.ts';

interface PageState {
  user: import('../contracts/types.d.ts').UserInfo | null;
  nav: NavData['nav'];
  perms: NavData['perms'];
  users: UsersData['users'];
  roles: string[];
  activeNavId: string;
  token: string | null;
  error: string | null;
  notice: string | null;
  loginError: string | null;
}

const state: PageState = {
  user: null, nav: [], perms: [], users: [], roles: [], activeNavId: '',
  token: null, error: null, notice: null, loginError: null,
};

function formObject(event: EventLike): Record<string, string> {
  const form = event.target as unknown as { elements: Array<{ name: string; value: string }> };
  const out: Record<string, string> = {};
  for (const el of form.elements ?? []) if (el.name) out[el.name] = el.value;
  return out;
}

async function api<T>(path: string, method: 'GET' | 'POST' | 'DELETE' = 'GET', body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (state.token) headers.authorization = `Bearer ${state.token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const init: RequestInit = { method, headers, credentials: 'same-origin' };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(path, init);
  const payload = (await res.json()) as ApiOk<T> | ApiErrorBody;
  if (!payload.ok) throw new Error(payload.error.code === ERROR_CODES.UNAUTHORIZED ? `请先登录：${payload.error.message}` : payload.error.message);
  return payload.data;
}

function paint(): void {
  const root = document.getElementById('app');
  if (!root) return;
  const model = createViewModel({
    user: state.user, nav: state.nav, perms: state.perms, users: state.users, roles: state.roles,
    activeNavId: state.activeNavId, error: state.error, notice: state.notice,
  });
  root.innerHTML = renderPage(model, Boolean(state.user), state.loginError);
  bind();
}

async function refreshData(): Promise<void> {
  const [navData, meData] = await Promise.all([api<NavData>(CONSTANTS.NAV_PATH), api<{ user: PageState['user'] }>(CONSTANTS.SESSION_PATH)]);
  state.nav = navData.nav;
  state.perms = navData.perms;
  state.user = meData.user;
  if (!state.nav.some((item) => item.id === state.activeNavId)) state.activeNavId = state.nav[0]?.id ?? '';
  const [usersData, rolesData] = await Promise.all([
    state.perms.includes('user:read') || state.perms.includes('*') ? api<UsersData>(CONSTANTS.USERS_PATH) : Promise.resolve({ users: state.users }),
    api<RolesData>(CONSTANTS.ROLES_PATH),
  ]);
  state.users = usersData.users;
  state.roles = rolesData.roles;
}

function bind(): void {
  const loginForm = document.getElementById('login-form');
  loginForm?.addEventListener('submit', ((event: EventLike) => {
    event.preventDefault();
    void (async () => {
      state.loginError = null;
      try {
        const body = formObject(event);
        const result = await api<{ token: string }>(CONSTANTS.LOGIN_PATH, 'POST', body);
        state.token = result.token;
        try { sessionStorage.setItem('demo_token', result.token); } catch { /* 无 storage 时内存态运行 */ }
        await refreshData();
        paint();
      } catch (error) {
        state.loginError = (error as Error).message;
        paint();
      }
    })();
  }) as unknown as EventListener);

  document.getElementById('logout')?.addEventListener('click', () => {
    void (async () => {
      await api(CONSTANTS.LOGOUT_PATH, 'POST').catch(() => undefined);
      state.token = null;
      state.user = null;
      state.nav = [];
      state.perms = [];
      state.error = null;
      state.notice = null;
      try { sessionStorage.removeItem('demo_token'); } catch { /* 忽略 */ }
      paint();
    })();
  });

  document.querySelectorAll('[data-nav]').forEach((node) => {
    (node as unknown as ElementLike).addEventListener('click', () => {
      state.activeNavId = (node as unknown as ElementLike).dataset.nav ?? '';
      state.error = null;
      state.notice = null;
      paint();
    });
  });

  const userForm = document.getElementById('user-form');
  userForm?.addEventListener('submit', ((event: EventLike) => {
    event.preventDefault();
    void (async () => {
      const input = formObject(event);
      const problem = validateCreateUser(input);
      if (problem) { state.error = problem; paint(); return; }
      state.error = null;
      state.notice = null;
      try {
        await api(CONSTANTS.USERS_PATH, 'POST', input);
        await refreshData();
        state.notice = `用户「${input.username}」已新建`;
        paint();
      } catch (error) {
        state.error = (error as Error).message;
        paint();
      }
    })();
  }) as unknown as EventListener);

  document.querySelectorAll('[data-role-user]').forEach((node) => {
    (node as unknown as ElementLike).addEventListener('click', () => {
      void (async () => {
        const el = node as unknown as ElementLike;
        try {
          await api(CONSTANTS.USERS_ROLE_PATH, 'POST', { username: el.dataset.roleUser, role: el.dataset.roleValue });
          await refreshData();
          state.notice = '角色已更新';
          paint();
        } catch (error) {
          state.error = (error as Error).message;
          paint();
        }
      })();
    });
  });

  document.querySelectorAll('[data-remove-user]').forEach((node) => {
    (node as unknown as ElementLike).addEventListener('click', () => {
      void (async () => {
        const el = node as unknown as ElementLike;
        try {
          await api(`${CONSTANTS.USERS_PATH}/${encodeURIComponent(String(el.dataset.removeUser))}`, 'DELETE');
          await refreshData();
          state.notice = '用户已删除';
          paint();
        } catch (error) {
          state.error = (error as Error).message;
          paint();
        }
      })();
    });
  });

  document.querySelectorAll('[data-action]').forEach((node) => {
    (node as unknown as ElementLike).addEventListener('click', () => {
      const el = node as unknown as ElementLike;
      state.notice = `${el.dataset.action}（需 ${el.dataset.perm} 权限）`;
      paint();
    });
  });
}

async function boot(): Promise<void> {
  let token: string | null = null;
  try { token = sessionStorage.getItem('demo_token'); } catch { /* 忽略 */ }
  if (token) {
    state.token = token;
    try {
      await refreshData();
      paint();
      return;
    } catch {
      state.token = null;
      try { sessionStorage.removeItem('demo_token'); } catch { /* 忽略 */ }
    }
  }
  paint();
}

void boot();
