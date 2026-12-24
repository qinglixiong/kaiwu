/** 浏览器入口：事件与网络；HTML 由 render.ts 纯函数产出。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import { createViewModel, visibleTabs } from './view-model.ts';
import { renderPage } from './render.ts';
import type { EventLike } from './types.d.ts';

const state = {
  user: null, perms: [], activeTab: 'projects', token: null,
  data: {}, banner: null, error: null, loginError: null,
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
  const json = await res.json();
  if (!json.ok) throw new Error(json.error?.code === ERROR_CODES.FORBIDDEN ? `无权操作：${json.error.message}` : json.error?.message ?? '请求失败');
  return json.data;
}

async function loadTab() {
  const tab = state.activeTab;
  const data = { ...state.data };
  const load = async (action) => (await api(`/api/${action}`)).rows;
  if (tab === 'projects') { data.projects = await load('projects.list'); }
  else if (tab === 'ledger') { data.ledger = await load('ledger.list'); data.projects = await load('projects.list'); }
  else if (tab === 'categories') data.categories = await load('categories.list');
  else if (tab === 'artifacts') data.artifacts = await load('artifacts.list');
  else if (tab === 'design') data['design-assets'] = await load('design-assets.list');
  else if (tab === 'help') data.help = await load('help.list');
  else if (tab === 'accounts') { data.accounts = await load('accounts.list'); data.roles = await load('roles.list'); }
  else if (tab === 'audit') data.audit = await load('audit.list');
  else if (tab === 'settings') { data.services = await load('services.list'); data.settings = (await api('/api/settings.get')).row; }
  state.data = data;
}

function paint() {
  const root = document.getElementById('app');
  if (!root) return;
  root.innerHTML = renderPage(createViewModel({
    user: state.user, perms: state.perms, tabs: visibleTabs(state.perms),
    activeTab: state.activeTab, data: state.data, banner: state.banner, error: state.error,
  }), Boolean(state.user), state.loginError);
  bind();
}

function bind() {
  document.getElementById('login-form')?.addEventListener('submit', ((event) => {
    event.preventDefault();
    void (async () => {
      state.loginError = null;
      try {
        const result = await api(CONSTANTS.LOGIN_PATH, 'POST', formObject(event));
        state.token = result.token;
        try { sessionStorage.setItem('cockpit_token', result.token); } catch { /* 内存态 */ }
        await refresh();
        paint();
      } catch (error) { state.loginError = error.message; paint(); }
    })();
  }) as unknown as EventListener);

  document.getElementById('logout')?.addEventListener('click', () => {
    void (async () => {
      await api(CONSTANTS.LOGOUT_PATH, 'POST').catch(() => undefined);
      state.token = null; state.user = null; state.perms = []; state.banner = null; state.error = null;
      try { sessionStorage.removeItem('cockpit_token'); } catch { /* 忽略 */ }
      paint();
    })();
  });

  document.querySelectorAll('[data-tab]').forEach((node) => {
    (node as any).addEventListener('click', () => {
      state.activeTab = node.dataset.tab;
      state.banner = null; state.error = null;
      void (async () => {
        try { await loadTab(); } catch (error) { state.error = error.message; }
        paint();
      })();
    });
  });

  const bindForm = (id, action, transform = (x) => x) => {
    document.getElementById(id)?.addEventListener('submit', ((event) => {
      event.preventDefault();
      void (async () => {
        state.error = null; state.banner = null;
        try {
          const result = await api(`/api/${action}`, 'POST', transform(formObject(event)));
          await loadTab();
          state.banner = result.message ?? '已保存';
          paint();
        } catch (error) { state.error = error.message; paint(); }
      })();
    }) as unknown as EventListener);
  };
  bindForm('project-form', 'projects.save');
  bindForm('ledger-form', 'ledger.save', (f) => ({ ...f, amount: Number(f.amount) }));
  bindForm('account-form', 'accounts.create');

  document.getElementById('design-search')?.addEventListener('submit', ((event) => {
    event.preventDefault();
    void (async () => {
      const form = formObject(event);
      state.data.designKeyword = form.q;
      state.data.designGroup = form.group;
      await loadTab();
      paint();
    })();
  }) as unknown as EventListener);

  document.querySelectorAll('[data-help-scope]').forEach((node) => {
    (node as any).addEventListener('click', () => { state.data.helpScope = node.dataset.helpScope; paint(); });
  });
  document.querySelectorAll('[data-help-atom]').forEach((node) => {
    (node as any).addEventListener('click', () => { state.data.helpAtom = node.dataset.helpAtom; paint(); });
  });
}

async function refresh() {
  const [nav, session] = await Promise.all([api(CONSTANTS.NAV_PATH), api(CONSTANTS.SESSION_PATH)]);
  state.perms = nav.perms;
  state.user = session.user;
  const tabs = visibleTabs(state.perms);
  if (!tabs.some((t) => t.id === state.activeTab)) state.activeTab = tabs[0]?.id ?? 'projects';
  await loadTab();
}

async function boot() {
  let token = null;
  try { token = sessionStorage.getItem('cockpit_token'); } catch { /* 忽略 */ }
  if (token) {
    state.token = token;
    try { await refresh(); paint(); return; } catch { state.token = null; }
  }
  paint();
}

void boot();
