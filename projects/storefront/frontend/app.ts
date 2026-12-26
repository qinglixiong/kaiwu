/**
 * 浏览器入口：只处理事件与网络；页面内容由 catalog-render / orders-render 纯函数产出。
 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import type { ApiErrorBody, ApiOk, HealthData, Order, OrderStatus, Product, ProductStatus, SessionData, UserInfo } from '../contracts/types.d.ts';
import { createCatalogViewModel, validateProductInput } from './catalog-view-model.ts';
import { renderCatalogPage } from './catalog-render.ts';
import { createOrdersViewModel, validateOrderStatus } from './orders-view-model.ts';
import { renderOrdersPage } from './orders-render.ts';
import type { OrdersTableState } from './types.d.ts';
import { toggleSort, toggleRowSelection, toggleAllPageSelection } from '../assets/table/src/table.ts';

interface PageState {
  statusFilter: string;
  keyword: string;
  showForm: boolean;
  editingId: string;
  error: string | null;
  notice: string | null;
  tableState?: OrdersTableState;
}

interface AppState {
  user: UserInfo | null;
  csrf: string | null;
  backend: string;
  products: Product[];
  orders: Order[];
  catalog: PageState;
  ordersUi: PageState;
}

const state: AppState = {
  user: null,
  csrf: null,
  backend: CONSTANTS.DEFAULT_BACKEND,
  products: [],
  orders: [],
  catalog: { statusFilter: '', keyword: '', showForm: false, editingId: '', error: null, notice: null },
  ordersUi: { statusFilter: '', keyword: '', showForm: false, editingId: '', error: null, notice: null, tableState: { pagination: { pageIndex: 0, pageSize: 20 } } },
};

function formObject(form: Element | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!(form instanceof HTMLFormElement)) return out;
  for (const element of Array.from(form.elements)) {
    if (element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement || element instanceof HTMLButtonElement) {
      if (element.name) out[element.name] = element.value;
    }
  }
  return out;
}

async function api<T>(path: string, method: 'GET' | 'POST', body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (method === 'POST' && state.csrf) headers['x-csrf-token'] = state.csrf;
  const response = await fetch(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = (await response.json()) as ApiOk<T> | ApiErrorBody;
  if (!payload.ok) {
    throw new Error(`${payload.error.code === ERROR_CODES.UNAUTHORIZED ? '请先登录：' : ''}${payload.error.message}`);
  }
  return payload.data;
}

function paint(): void {
  const root = document.getElementById('app');
  if (!root) return;
  const isOrders = location.pathname.startsWith('/orders');
  const page = isOrders
    ? renderOrdersPage(createOrdersViewModel(state.orders, {
        statusFilter: state.ordersUi.statusFilter as OrderStatus | '',
        keyword: state.ordersUi.keyword,
        tableState: state.ordersUi.tableState,
        canWrite: state.user?.role === 'admin',
        showForm: state.ordersUi.showForm,
        editingId: state.ordersUi.editingId,
        error: state.ordersUi.error,
        notice: state.ordersUi.notice,
        user: state.user,
        backend: state.backend,
      }))
    : renderCatalogPage(createCatalogViewModel(state.products, {
        statusFilter: state.catalog.statusFilter as ProductStatus | '',
        keyword: state.catalog.keyword,
        canWrite: state.user?.role === 'admin',
        showForm: state.catalog.showForm,
        editingId: state.catalog.editingId,
        error: state.catalog.error,
        notice: state.catalog.notice,
        user: state.user,
        backend: state.backend,
      }));
  root.innerHTML = state.user ? page : `${page}<section class="card login"><h3>登录</h3><form id="login-form">
    <div class="grid-2"><label>账号<input name="username" value="admin" required></label><label>口令<input name="password" type="password" required></label></div>
    <div class="actions"><button type="submit" class="primary">登录</button></div></form>
    <p class="sub">演示账号：admin / admin123（可写），viewer / viewer123（只读）</p></section>`;
}

async function reload(): Promise<void> {
  const health = await api<HealthData>(CONSTANTS.HEALTH_PATH, 'GET');
  state.backend = health.backend;
  const session = await api<SessionData>(CONSTANTS.SESSION_PATH, 'GET');
  state.user = session.user;
  state.csrf = session.csrf;
  const catalogQuery = new URLSearchParams();
  if (state.catalog.statusFilter) catalogQuery.set('status', state.catalog.statusFilter);
  if (state.catalog.keyword) catalogQuery.set('q', state.catalog.keyword);
  const ordersQuery = new URLSearchParams();
  if (state.ordersUi.statusFilter) ordersQuery.set('status', state.ordersUi.statusFilter);
  if (state.ordersUi.keyword) ordersQuery.set('q', state.ordersUi.keyword);
  const [products, orders] = await Promise.all([
    api<{ rows: Product[] }>(`${CONSTANTS.PRODUCTS_LIST_PATH}?${catalogQuery}`, 'GET'),
    api<{ rows: Order[] }>(`${CONSTANTS.ORDERS_LIST_PATH}?${ordersQuery}`, 'GET'),
  ]);
  state.products = products.rows;
  state.orders = orders.rows;
  paint();
}

function reportError(error: unknown, target: PageState): void {
  target.error = error instanceof Error ? error.message : '请求失败';
  target.notice = null;
  paint();
}

async function handleSubmit(event: Event): Promise<void> {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target.matches('#login-form')) {
    event.preventDefault();
    const fields = formObject(target);
    try {
      const login = await api<{ user: UserInfo; csrf: string }>(CONSTANTS.LOGIN_PATH, 'POST', fields);
      state.user = login.user;
      state.csrf = login.csrf;
      await reload();
    } catch (error) {
      reportError(error, state.catalog);
      reportError(error, state.ordersUi);
    }
    return;
  }
  if (target.matches('#catalog-filter')) {
    event.preventDefault();
    const fields = formObject(target);
    state.catalog.statusFilter = fields.status ?? '';
    state.catalog.keyword = fields.q ?? '';
    state.catalog.error = null;
    await reload();
    return;
  }
  if (target.matches('#orders-filter')) {
    event.preventDefault();
    const fields = formObject(target);
    state.ordersUi.statusFilter = fields.status ?? '';
    state.ordersUi.keyword = fields.q ?? '';
    state.ordersUi.error = null;
    await reload();
    return;
  }
  if (target.matches('#product-form')) {
    event.preventDefault();
    const fields = formObject(target);
    const problem = validateProductInput(fields);
    if (problem) {
      state.catalog.error = problem;
      paint();
      return;
    }
    try {
      const result = await api<{ message: string; row: Product }>(CONSTANTS.PRODUCTS_SAVE_PATH, 'POST', {
        ...(fields.id ? { id: fields.id } : {}),
        name: fields.name,
        sku: fields.sku,
        price: Number(fields.price),
        stock: Number(fields.stock ?? 0),
        status: fields.status,
        note: fields.note,
      });
      state.catalog.showForm = false;
      state.catalog.editingId = '';
      state.catalog.error = null;
      state.catalog.notice = result.message;
      await reload();
    } catch (error) {
      reportError(error, state.catalog);
    }
    return;
  }
  if (target.matches('#order-form')) {
    event.preventDefault();
    const fields = formObject(target);
    try {
      const result = await api<{ message: string; row: Order }>(CONSTANTS.ORDERS_SAVE_PATH, 'POST', {
        ...(fields.id ? { id: fields.id } : {}),
        orderNo: fields.orderNo,
        customer: fields.customer,
        amount: Number(fields.amount),
        status: fields.status,
        note: fields.note,
      });
      state.ordersUi.showForm = false;
      state.ordersUi.editingId = '';
      state.ordersUi.error = null;
      state.ordersUi.notice = result.message;
      await reload();
    } catch (error) {
      reportError(error, state.ordersUi);
    }
    return;
  }
  if (target.matches('[data-action-form="update-status"]')) {
    event.preventDefault();
    const fields = formObject(target);
    const problem = validateOrderStatus(fields.status);
    if (problem) {
      state.ordersUi.error = problem;
      paint();
      return;
    }
    try {
      const result = await api<{ message: string }>(CONSTANTS.ORDERS_STATUS_PATH, 'POST', { id: fields.id, status: fields.status });
      state.ordersUi.error = null;
      state.ordersUi.notice = result.message;
      await reload();
    } catch (error) {
      reportError(error, state.ordersUi);
    }
  }
}

function tableStateOf(): OrdersTableState {
  return state.ordersUi.tableState ?? {};
}

async function handleClick(event: MouseEvent): Promise<void> {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  // table 能力资产的事件委托钩子：排序 / 分页 / 行选择 / 页内全选
  const sortBtn = target.closest<HTMLElement>('[data-sort-field]');
  const sortField = sortBtn?.dataset.sortField;
  if (sortField) {
    const field = sortField;
    const current = tableStateOf();
    state.ordersUi.tableState = {
      ...current,
      sorting: toggleSort(current.sorting, field, { multi: Boolean(event.shiftKey) }),
      pagination: { pageIndex: 0, pageSize: current.pagination?.pageSize ?? 20 },
    };
    paint();
    return;
  }
  const pageAction = target.closest<HTMLElement>('[data-page-action]')?.dataset.pageAction;
  if (pageAction === 'prev' || pageAction === 'next') {
    const current = tableStateOf();
    const pageSize = current.pagination?.pageSize ?? 20;
    const total = state.orders.length;
    const maxIndex = Math.max(0, Math.ceil(total / pageSize) - 1);
    const raw = current.pagination?.pageIndex ?? 0;
    const next = Math.min(maxIndex, Math.max(0, raw + (pageAction === 'next' ? 1 : -1)));
    state.ordersUi.tableState = { ...current, pagination: { pageIndex: next, pageSize } };
    paint();
    return;
  }
  const selectAll = target.dataset.selectAll;
  if (selectAll === 'page') {
    const current = tableStateOf();
    const pageSize = current.pagination?.pageSize ?? 20;
    const pageRows = state.orders.slice((current.pagination?.pageIndex ?? 0) * pageSize, (current.pagination?.pageIndex ?? 0) * pageSize + pageSize);
    const allKeys = pageRows.map((row) => row.id);
    const selected = new Set(current.rowSelection?.selectedKeys ?? []);
    const checked = allKeys.length > 0 && !allKeys.every((key) => selected.has(key));
    state.ordersUi.tableState = { ...current, rowSelection: toggleAllPageSelection(current.rowSelection, allKeys, checked) };
    paint();
    return;
  }
  const rowSelect = target.dataset.rowSelect;
  if (rowSelect) {
    const current = tableStateOf();
    state.ordersUi.tableState = { ...current, rowSelection: toggleRowSelection(current.rowSelection, rowSelect) };
    paint();
    return;
  }
  const action = target.dataset.action;
  if (!action) return;
  if (action === 'logout') {
    try {
      await api(CONSTANTS.LOGOUT_PATH, 'POST', {});
    } finally {
      state.user = null;
      state.csrf = null;
      await reload();
    }
    return;
  }
  if (action === 'cancel-form') {
    state.catalog.showForm = false;
    state.catalog.editingId = '';
    state.ordersUi.showForm = false;
    state.ordersUi.editingId = '';
    paint();
    return;
  }
  if (action === 'new-product' || action === 'edit-product') {
    state.catalog.showForm = true;
    state.catalog.editingId = action === 'edit-product' ? (target.dataset.id ?? '') : '';
    state.catalog.error = null;
    paint();
    return;
  }
  if (action === 'new-order' || action === 'edit-order') {
    state.ordersUi.showForm = true;
    state.ordersUi.editingId = action === 'edit-order' ? (target.dataset.id ?? '') : '';
    state.ordersUi.error = null;
    paint();
    return;
  }
  if (action === 'remove-product' || action === 'remove-order') {
    const isProduct = action === 'remove-product';
    const id = target.dataset.id ?? '';
    const label = target.dataset.label ?? id;
    if (!window.confirm(`确定删除「${label}」？`)) return;
    const ui = isProduct ? state.catalog : state.ordersUi;
    try {
      const result = await api<{ message: string }>(
        isProduct ? CONSTANTS.PRODUCTS_REMOVE_PATH : CONSTANTS.ORDERS_REMOVE_PATH,
        'POST',
        { id },
      );
      ui.error = null;
      ui.notice = result.message;
      await reload();
    } catch (error) {
      reportError(error, ui);
    }
  }
}

const root = document.getElementById('app');
root?.addEventListener('submit', (event) => { void handleSubmit(event); });
root?.addEventListener('click', (event) => { void handleClick(event); });
void reload().catch((error) => {
  state.catalog.error = error instanceof Error ? error.message : '加载失败';
  state.ordersUi.error = state.catalog.error;
  paint();
});
