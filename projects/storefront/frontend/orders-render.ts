/**
 * 订单列表纯函数渲染：消费已安装的 table 能力资产（assets/table），相同 ViewModel 必然得到相同 HTML 字符串。
 * 表格结构/排序/分页/行选择由 Table 资产输出；业务交互通过 data-* 钩子在 app.ts 事件委托接管。
 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import { dateShort, money } from './orders-view-model.ts';
import type { OrdersViewModel } from './types.d.ts';
import { Table, renderToHtml, h, escapeHtml } from '../assets/table/src/table.ts';
import type { TableColumn } from '../assets/table/src/compute-core.ts';

function layout(model: OrdersViewModel, body: string): string {
  const user = model.user
    ? `${escapeHtml(model.user.name)}（${escapeHtml(model.user.role)}） <button type="button" data-action="logout">退出</button>`
    : '未登录';
  return `<header class="topbar">
  <strong>${escapeHtml(CONSTANTS.PAGE_TITLE)}</strong>
  <nav><a href="/catalog">商品目录</a><a href="/orders" class="active">订单列表</a></nav>
  <span class="user">${user}</span>
</header>
<main class="page">
  <div class="hero"><div><h2>商城前台 · ${escapeHtml(model.title)}</h2><p>订单增删改、状态流转与筛选；后端 ${escapeHtml(model.backend)} 适配器可换装。</p></div></div>
  ${body}
</main>`;
}

function statusBadge(status: string) {
  const tone = status === '已支付' ? 'ok' : status === '待支付' ? 'warn' : 'neutral';
  return h('span', { class: `badge ${tone}` }, status);
}

function statusOptions(current: string) {
  return CONSTANTS.ORDER_STATUSES
    .map((status) => h('option', { value: status, ...(current === status ? { selected: true } : {}) }, status));
}

interface OrderRow {
  id: string;
  orderNo: string;
  customer: string;
  status: string;
  note: string;
  createdAt: string;
}

function orderOf(raw: Record<string, unknown>): OrderRow {
  return {
    id: String(raw.id ?? ''),
    orderNo: String(raw.orderNo ?? ''),
    customer: String(raw.customer ?? ''),
    status: String(raw.status ?? ''),
    note: String(raw.note ?? ''),
    createdAt: String(raw.createdAt ?? ''),
  };
}

function statusForm(row: OrderRow, canWrite: boolean) {
  if (!canWrite) return h('span', {}, '—');
  return h('form', { class: 'inline-form', 'data-action-form': 'update-status' }, [
    h('input', { type: 'hidden', name: 'id', value: row.id }),
    h('select', { name: 'status', 'aria-label': `订单 ${row.orderNo || row.id} 状态` }, statusOptions(row.status)),
    h('button', { type: 'submit' }, '改状态'),
  ]);
}

function rowActions(row: OrderRow, canWrite: boolean) {
  if (!canWrite) return h('span', {}, '—');
  return h('span', { class: 'right' }, [
    h('button', { type: 'button', 'data-action': 'edit-order', 'data-id': row.id }, '编辑'),
    ' ',
    h('button', { type: 'button', 'data-action': 'remove-order', 'data-id': row.id, 'data-label': row.orderNo }, '删除'),
  ]);
}

function orderColumns(): TableColumn[] {
  return [
    { field: 'orderNo', headerName: '订单号', sortable: true },
    { field: 'customer', headerName: '客户', sortable: true },
    { field: 'amount', headerName: '金额', cellType: 'number', align: 'end', sortable: true,
      valueFormatter: (value) => money(value as number) },
    { field: 'status', headerName: '状态', sortable: true },
    { field: 'flow', headerName: '流转', sortable: false },
    { field: 'actions', headerName: '操作', sortable: false },
  ];
}

function renderOrderCell(row: OrderRow, field: string, canWrite: boolean) {
  switch (field) {
    case 'orderNo':
      return h('span', {}, [
        h('code', {}, row.orderNo || '—'),
        h('div', { class: 'sub' }, dateShort(row.createdAt)),
      ]);
    case 'customer':
      return h('span', {}, [
        h('strong', {}, row.customer),
        row.note ? h('div', { class: 'sub' }, row.note) : '',
      ]);
    case 'status':
      return statusBadge(row.status);
    case 'flow':
      return statusForm(row, canWrite);
    case 'actions':
      return rowActions(row, canWrite);
    default:
      return undefined;
  }
}

function renderForm(model: OrdersViewModel): string {
  if (!model.showForm) return '';
  const row = model.editing;
  return `<section class="card">
  <h3>${row ? `编辑订单：${escapeHtml(row.orderNo)}` : '新建订单'}</h3>
  <form id="order-form" data-id="${escapeHtml(row?.id ?? '')}">
    <div class="grid-3">
      <label>客户名称 *<input name="customer" value="${escapeHtml(row?.customer ?? '')}" required></label>
      <label>订单号<input name="orderNo" value="${escapeHtml(row?.orderNo ?? '')}" placeholder="留空自动生成"></label>
      <label>金额 *<input name="amount" type="number" min="0" step="0.01" value="${escapeHtml(row?.amount ?? 0)}" required></label>
    </div>
    <div class="grid-2">
      <label>状态<select name="status">${statusOptions(row?.status ?? '待支付').map((o) => renderToHtml(o)).join('')}</select></label>
      <label>备注<input name="note" value="${escapeHtml(row?.note ?? '')}" placeholder="可选"></label>
    </div>
    <div class="actions"><button type="submit" class="primary">${row ? '保存修改' : '创建订单'}</button><button type="button" data-action="cancel-form">取消</button></div>
  </form>
</section>`;
}

export function renderOrdersPage(model: OrdersViewModel): string {
  const stats = `<div class="stats">
    <div class="stat"><span>订单数</span><strong>${model.stats.total}</strong><small>${model.statusFilter || model.keyword ? `筛选：${escapeHtml([model.statusFilter, model.keyword].filter(Boolean).join(' / '))}` : '全部订单'}</small></div>
    <div class="stat"><span>已支付金额</span><strong>${escapeHtml(money(model.stats.paidAmount))}</strong><small>${model.stats.paidCount} 笔</small></div>
    <div class="stat"><span>待支付</span><strong>${model.stats.pending}</strong><small>需要跟进</small></div>
    <div class="stat"><span>平均客单</span><strong>${escapeHtml(money(model.stats.averageAmount))}</strong><small>筛选范围内</small></div>
  </div>`;
  const filters = `<form id="orders-filter" class="filters">
    <input name="q" value="${escapeHtml(model.keyword)}" placeholder="客户 / 订单号 / 备注" aria-label="订单搜索">
    <select name="status" aria-label="订单状态"><option value="">全部状态</option>${CONSTANTS.ORDER_STATUSES
      .map((status) => `<option value="${escapeHtml(status)}"${model.statusFilter === status ? ' selected' : ''}>${escapeHtml(status)}</option>`)
      .join('')}</select>
    <button type="submit">筛选</button>
    ${model.canWrite ? '<button type="button" data-action="new-order" class="primary">新建订单</button>' : ''}
  </form>`;
  const messages = `${model.error ? `<p class="error" role="alert">${escapeHtml(model.error)}</p>` : ''}${model.notice ? `<p class="notice">${escapeHtml(model.notice)}</p>` : ''}`;
  const tableState = model.tableState ?? {};
  const table = renderToHtml(Table({
    columns: orderColumns(),
    renderCell: (raw, col) => renderOrderCell(orderOf(raw), col.field, model.canWrite),
    rows: [...model.orders] as unknown as Array<Record<string, unknown>>,
    rowKey: 'id',
    caption: '订单',
    ...(tableState.sorting ? { sorting: tableState.sorting } : {}),
    ...(tableState.pagination ? { pagination: tableState.pagination } : {}),
    ...(tableState.rowSelection ? { rowSelection: tableState.rowSelection } : {}),
    selectable: model.canWrite,
    emptyText: '暂无订单',
  }), { eventHandlers: 'omit' });
  return layout(model, `${stats}${messages}${filters}${renderForm(model)}<section class="card"><h3>订单 <small>当前 ${model.orders.length} 条</small></h3>${table}</section>`);
}
