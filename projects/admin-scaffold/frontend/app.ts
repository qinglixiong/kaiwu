/** 浏览器入口：事件与网络请求；HTML 全部由 render.ts 纯函数产出。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import { createViewModel, visibleTabs } from './view-model.ts';
import { renderPage } from './render.ts';
import type { EventLike } from './types.d.ts';

interface ModelData {
  users?: unknown[];
  roles?: unknown[];
  depts?: unknown[];
  posts?: unknown[];
  menus?: unknown[];
  dictTypes?: unknown[];
  dictData?: unknown[];
  configs?: unknown[];
  operLogs?: unknown[];
  operStats?: unknown;
  genTables?: unknown[];
  genImportable?: unknown[];
  dashboard?: unknown;
  scope?: { allScope: boolean; deptIds: number[] };
}

const state = {
  user: null,
  perms: [],
  activeTab: 'dashboard',
  token: null,
  data: {},
  banner: null,
  error: null,
  loginError: null,
};

function formObject(event) {
  const out = {};
  for (const el of (event.target?.elements ?? [])) if (el.name) out[el.name] = el.value;
  return out;
}

async function api(path, method = 'GET', body) {
  const headers = {};
  if (state.token) headers.authorization = `Bearer ${state.token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const payload = await res.json();
  if (!payload.ok) throw new Error(payload.error?.code === ERROR_CODES.UNAUTHORIZED ? '请先登录' : payload.error?.message ?? '请求失败');
  return payload.data;
}

async function loadTab() {
  const tab = state.activeTab;
  const data = {};
  if (tab === 'dashboard') {
    data.dashboard = await api(CONSTANTS.DASHBOARD_PATH);
    data.depts = (await api('/api/depts')).depts;
  } else if (tab === 'users') {
    const res = await api('/api/users');
    data.users = res.users;
    data.scope = res.scope;
    data.depts = (await api('/api/depts')).depts;
    data.roles = (await api('/api/roles')).roles;
  } else if (tab === 'roles') data.roles = (await api('/api/roles')).roles;
  else if (tab === 'depts') data.depts = (await api('/api/depts')).depts;
  else if (tab === 'posts') data.posts = (await api('/api/posts')).posts;
  else if (tab === 'menus') data.menus = (await api('/api/menus')).menus;
  else if (tab === 'dicts') {
    data.dictTypes = (await api('/api/dict/types')).types;
    data.dictData = (await api('/api/dict/data')).data;
  } else if (tab === 'configs') data.configs = (await api('/api/configs')).configs;
  else if (tab === 'logs') {
    data.operLogs = (await api('/api/monitor/oper-logs')).rows;
    data.operStats = await api('/api/monitor/oper-logs/stats');
  } else if (tab === 'codegen') {
    data.genTables = (await api('/api/tool/gen/tables')).tables;
    data.genImportable = (await api('/api/tool/gen/importable')).tables;
  }
  state.data = data;
}

function paint() {
  const root = document.getElementById('app');
  if (!root) return;
  const model = createViewModel({
    user: state.user, perms: state.perms, activeTab: state.activeTab,
    data: state.data, banner: state.banner, error: state.error,
  });
  root.innerHTML = renderPage(model, Boolean(state.user), state.loginError);
  bind();
}

async function refresh() {
  const [navRes, meRes] = await Promise.all([api(CONSTANTS.NAV_PATH), api(CONSTANTS.SESSION_PATH)]);
  state.perms = navRes.perms;
  state.user = meRes.user;
  const tabs = visibleTabs(state.perms);
  if (!tabs.some((t) => t.id === state.activeTab)) state.activeTab = tabs[0]?.id ?? 'dashboard';
  await loadTab();
}

function bind() {
  document.getElementById('login-form')?.addEventListener('submit', ((event) => {
    event.preventDefault();
    void (async () => {
      state.loginError = null;
      try {
        const result = await api(CONSTANTS.LOGIN_PATH, 'POST', formObject(event));
        state.token = result.token;
        try { sessionStorage.setItem('scaffold_token', result.token); } catch { /* 内存态 */ }
        await refresh();
        paint();
      } catch (error) {
        state.loginError = error.message;
        paint();
      }
    })();
  }) as unknown as EventListener);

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

  document.querySelectorAll('[data-tab]').forEach((node) => {
    (node as unknown as { addEventListener(type: string, fn: () => void): void }).addEventListener('click', () => {
      state.activeTab = node.dataset.tab;
      state.banner = null;
      state.error = null;
      void (async () => {
        try { await loadTab(); } catch (error) { state.error = error.message; }
        paint();
      })();
    });
  });

  document.getElementById('user-add-form')?.addEventListener('submit', ((event) => {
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
      } catch (error) { state.error = error.message; paint(); }
    })();
  }) as unknown as EventListener);

  document.getElementById('gen-import-form')?.addEventListener('submit', ((event) => {
    event.preventDefault();
    void (async () => {
      const form = formObject(event);
      state.error = null;
      try {
        const result = await api('/api/tool/gen/import', 'POST', { tableNames: [form.tableNames] });
        await loadTab();
        state.banner = `已导入 ${result.imported} 张表`;
        paint();
      } catch (error) { state.error = error.message; paint(); }
    })();
  }) as unknown as EventListener);
}

async function boot() {
  let token = null;
  try { token = sessionStorage.getItem('scaffold_token'); } catch { /* 忽略 */ }
  if (token) {
    state.token = token;
    try { await refresh(); paint(); return; } catch { state.token = null; }
  }
  paint();
}

void boot();
