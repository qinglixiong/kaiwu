/** 浏览器入口：契约驱动资源列表、新增、订单流程与报表视图。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import { createViewModel } from './view-model.ts';
import { renderPage } from './render.ts';
import type { EventLike } from './types.d.ts';

const state = {
  user: null, perms: [], resources: [], activeResource: 'customers',
  rows: [], total: 0, report: null, modules: null,
  token: null, tenant: CONSTANTS.DEFAULT_TENANT, banner: null, error: null, loginError: null,
};

function formObject(event) {
  const out = {};
  for (const el of (event.target?.elements ?? [])) if (el.name) out[el.name] = el.value;
  return out;
}

async function api(path, method = 'GET', body) {
  const headers = { 'x-tenant': state.tenant };
  if (state.token) headers.authorization = `Bearer ${state.token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error?.fields ? Object.entries(json.error.fields).map(([k, v]) => `${k}: ${v}`).join('；') : json.error?.message ?? '请求失败');
  return json.data;
}

function paint() {
  const root = document.getElementById('app');
  if (!root) return;
  root.innerHTML = renderPage(createViewModel({
    user: state.user, perms: state.perms, resources: state.resources, activeResource: state.activeResource,
    rows: state.rows, total: state.total, report: state.report, modules: state.modules,
    banner: state.banner, error: state.error,
  }), Boolean(state.user), state.loginError);
  bind();
}

async function loadResource() {
  const resource = state.activeResource;
  state.banner = null; state.error = null;
  if (resource === 'report') { state.report = await api('/api/reports/orderByStatus'); state.rows = []; state.total = 0; return; }
  if (resource === 'modules') { state.modules = await api('/api/modules'); state.rows = []; state.total = 0; return; }
  const page = await api(`/api/${resource}/list`);
  state.rows = page.rows;
  state.total = page.total;
}

function bind() {
  document.getElementById('login-form')?.addEventListener('submit', ((event: EventLike) => {
    event.preventDefault();
    void (async () => {
      state.loginError = null;
      try {
        const form = formObject(event);
        state.tenant = form.tenant || CONSTANTS.DEFAULT_TENANT;
        const result = await api(CONSTANTS.LOGIN_PATH, 'POST', { username: form.username, password: form.password });
        state.token = result.token;
        try { sessionStorage.setItem('crudkit_token', result.token); } catch { /* 内存态 */ }
        const [session, contracts] = await Promise.all([api(CONSTANTS.SESSION_PATH), api('/api/contracts')]);
        state.user = session.user;
        state.perms = session.user.permissions;
        state.resources = contracts.contracts;
        state.activeResource = state.resources[0]?.name ?? 'customers';
        await loadResource();
        paint();
      } catch (error) { state.loginError = error.message; paint(); }
    })();
  }) as unknown as EventListener);

  document.getElementById('logout')?.addEventListener('click', () => {
    void (async () => {
      await api('/api/logout', 'POST').catch(() => undefined);
      state.token = null; state.user = null; state.perms = []; state.banner = null; state.error = null;
      try { sessionStorage.removeItem('crudkit_token'); } catch { /* 忽略 */ }
      paint();
    })();
  });

  document.querySelectorAll('[data-resource]').forEach((node) => {
    (node as any).addEventListener('click', () => {
      state.activeResource = node.dataset.resource;
      void (async () => {
        try { await loadResource(); } catch (error) { state.error = error.message; }
        paint();
      })();
    });
  });

  document.getElementById('create-form')?.addEventListener('submit', ((event: EventLike) => {
    event.preventDefault();
    void (async () => {
      const input = formObject(event);
      const resource = state.activeResource;
      const body = {};
      for (const [k, v] of Object.entries(input)) if (v !== '') body[k] = v;
      if (resource === 'orders') body.customerId = body.customerId || 'c-1';
      state.error = null;
      try {
        await api(`/api/${resource}/add`, 'POST', body);
        await loadResource();
        state.banner = '记录已保存';
        paint();
      } catch (error) { state.error = error.message; paint(); }
    })();
  }) as unknown as EventListener);

  document.querySelectorAll('[data-workflow]').forEach((node) => {
    (node as any).addEventListener('click', () => {
      const verb = node.dataset.workflow;
      const id = state.rows[0]?.id;
      if (!id) { state.error = '请先选择一条订单'; paint(); return; }
      void (async () => {
        try {
          const r = await api(`/api/orders/${verb}`, 'POST', { id });
          await loadResource();
          state.banner = `订单 ${r.id} 已流转至 ${r.status}`;
          paint();
        } catch (error) { state.error = error.message; paint(); }
      })();
    });
  });

  document.getElementById('use-case-order')?.addEventListener('click', () => {
    void (async () => {
      try {
        const r = await api('/api/use-cases/createOrderWithItems', 'POST', {
          customerId: 'c-1', items: [{ sku: 'CU-BV25', qty: 4, price: 1500 }],
        });
        await loadResource();
        state.banner = `主从下单成功：${r.order.id}，库存余 ${r.stock}`;
        paint();
      } catch (error) { state.error = error.message; paint(); }
    })();
  });

  document.getElementById('approval-btn')?.addEventListener('click', () => {
    const id = state.rows[0]?.id;
    if (!id) return;
    void (async () => {
      try {
        const r = await api('/api/approvals', 'POST', { orderId: id });
        state.banner = `审批 ${r.id} 已发起（${r.status}）`;
        paint();
      } catch (error) { state.error = error.message; paint(); }
    })();
  });
}

async function boot() {
  let token = null;
  try { token = sessionStorage.getItem('crudkit_token'); } catch { /* 忽略 */ }
  if (token) {
    state.token = token;
    try {
      const [session, contracts] = await Promise.all([api(CONSTANTS.SESSION_PATH), api('/api/contracts')]);
      state.user = session.user;
      state.perms = session.user.permissions;
      state.resources = contracts.contracts;
      await loadResource();
    } catch {
      state.token = null; state.user = null;
    }
  }
  paint();
}

void boot();
