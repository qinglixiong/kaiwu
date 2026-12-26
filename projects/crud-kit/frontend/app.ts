/** 浏览器入口：契约驱动资源列表、新增、订单流程与报表视图。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import { createViewModel } from './view-model.ts';
import type { ModulesDigest, ViewModel } from './view-model.ts';
import { renderPage } from './render.ts';

interface SessionUser {
  account: string;
  name: string;
  role: string;
  permissions: string[];
}

interface ResourceItem {
  name: string;
  title: string;
}

interface ApiError {
  message?: string;
  fields?: Record<string, string>;
}

interface ApiJson<T> {
  ok: boolean;
  data: T;
  error?: ApiError;
}

interface AppState {
  user: ViewModel['user'];
  perms: string[];
  resources: ViewModel['resources'];
  activeResource: string;
  rows: ViewModel['rows'];
  total: number;
  report: ViewModel['report'];
  modules: ModulesDigest | null;
  token: string | null;
  tenant: string;
  banner: string | null;
  error: string | null;
  loginError: string | null;
}

const state: AppState = {
  user: null, perms: [], resources: [], activeResource: 'customers',
  rows: [], total: 0, report: null, modules: null,
  token: null, tenant: CONSTANTS.DEFAULT_TENANT, banner: null, error: null, loginError: null,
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
  const headers: Record<string, string> = { 'x-tenant': state.tenant };
  if (state.token) headers.authorization = `Bearer ${state.token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = (await res.json()) as ApiJson<T>;
  if (!json.ok) throw new Error(json.error?.fields ? Object.entries(json.error.fields).map(([k, v]) => `${k}: ${v}`).join('；') : json.error?.message ?? '请求失败');
  return json.data;
}

function paint(): void {
  const root = document.getElementById('app');
  if (!root) return;
  root.innerHTML = renderPage(createViewModel({
    user: state.user, perms: state.perms, resources: state.resources, activeResource: state.activeResource,
    rows: state.rows, total: state.total, report: state.report, modules: state.modules,
    banner: state.banner, error: state.error,
  }), Boolean(state.user), state.loginError);
  bind();
}

async function loadResource(): Promise<void> {
  const resource = state.activeResource;
  state.banner = null; state.error = null;
  if (resource === 'report') { state.report = await api<{ rows: unknown[] }>('/api/reports/orderByStatus'); state.rows = []; state.total = 0; return; }
  if (resource === 'modules') { state.modules = await api<ModulesDigest>('/api/modules'); state.rows = []; state.total = 0; return; }
  const page = await api<{ rows: unknown[]; total: number }>(`/api/${resource}/list`);
  state.rows = page.rows;
  state.total = page.total;
}

function bind(): void {
  document.getElementById('login-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    void (async () => {
      state.loginError = null;
      try {
        const form = formObject(event);
        state.tenant = form.tenant || CONSTANTS.DEFAULT_TENANT;
        const result = await api<{ token: string }>(CONSTANTS.LOGIN_PATH, 'POST', { username: form.username, password: form.password });
        state.token = result.token;
        try { sessionStorage.setItem('crudkit_token', result.token); } catch { /* 内存态 */ }
        const [session, contracts] = await Promise.all([
          api<{ user: SessionUser }>(CONSTANTS.SESSION_PATH),
          api<{ contracts: ResourceItem[] }>('/api/contracts'),
        ]);
        state.user = session.user;
        state.perms = session.user.permissions;
        state.resources = contracts.contracts;
        state.activeResource = state.resources[0]?.name ?? 'customers';
        await loadResource();
        paint();
      } catch (error) { state.loginError = error instanceof Error ? error.message : String(error); paint(); }
    })();
  });

  document.getElementById('logout')?.addEventListener('click', () => {
    void (async () => {
      await api('/api/logout', 'POST').catch(() => undefined);
      state.token = null; state.user = null; state.perms = []; state.banner = null; state.error = null;
      try { sessionStorage.removeItem('crudkit_token'); } catch { /* 忽略 */ }
      paint();
    })();
  });

  document.querySelectorAll<HTMLElement>('[data-resource]').forEach((node) => {
    node.addEventListener('click', () => {
      state.activeResource = node.dataset.resource ?? '';
      void (async () => {
        try { await loadResource(); } catch (error) { state.error = error instanceof Error ? error.message : String(error); }
        paint();
      })();
    });
  });

  document.getElementById('create-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    void (async () => {
      const input = formObject(event);
      const resource = state.activeResource;
      const body: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input)) if (v !== '') body[k] = v;
      if (resource === 'orders') body.customerId = body.customerId || 'c-1';
      state.error = null;
      try {
        await api(`/api/${resource}/add`, 'POST', body);
        await loadResource();
        state.banner = '记录已保存';
        paint();
      } catch (error) { state.error = error instanceof Error ? error.message : String(error); paint(); }
    })();
  });

  document.querySelectorAll<HTMLElement>('[data-workflow]').forEach((node) => {
    node.addEventListener('click', () => {
      const verb = node.dataset.workflow ?? '';
      const id = state.rows[0]?.id;
      if (!id) { state.error = '请先选择一条订单'; paint(); return; }
      void (async () => {
        try {
          const r = await api<{ id: string; status: string }>(`/api/orders/${verb}`, 'POST', { id });
          await loadResource();
          state.banner = `订单 ${r.id} 已流转至 ${r.status}`;
          paint();
        } catch (error) { state.error = error instanceof Error ? error.message : String(error); paint(); }
      })();
    });
  });

  document.getElementById('use-case-order')?.addEventListener('click', () => {
    void (async () => {
      try {
        const r = await api<{ order: { id: string }; stock: unknown }>('/api/use-cases/createOrderWithItems', 'POST', {
          customerId: 'c-1', items: [{ sku: 'CU-BV25', qty: 4, price: 1500 }],
        });
        await loadResource();
        state.banner = `主从下单成功：${r.order.id}，库存余 ${r.stock}`;
        paint();
      } catch (error) { state.error = error instanceof Error ? error.message : String(error); paint(); }
    })();
  });

  document.getElementById('approval-btn')?.addEventListener('click', () => {
    const id = state.rows[0]?.id;
    if (!id) return;
    void (async () => {
      try {
        const r = await api<{ id: string; status: string }>('/api/approvals', 'POST', { orderId: id });
        state.banner = `审批 ${r.id} 已发起（${r.status}）`;
        paint();
      } catch (error) { state.error = error instanceof Error ? error.message : String(error); paint(); }
    })();
  });
}

async function boot(): Promise<void> {
  let token: string | null = null;
  try { token = sessionStorage.getItem('crudkit_token'); } catch { /* 忽略 */ }
  if (token) {
    state.token = token;
    try {
      const [session, contracts] = await Promise.all([
        api<{ user: SessionUser }>(CONSTANTS.SESSION_PATH),
        api<{ contracts: ResourceItem[] }>('/api/contracts'),
      ]);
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
