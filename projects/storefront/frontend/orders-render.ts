/**
 * 订单列表纯函数渲染：相同 ViewModel 必然得到相同 HTML 字符串。
 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { Order } from '../contracts/types.d.ts';
import { dateShort, money } from './orders-view-model.ts';
import type { OrdersViewModel } from './types.d.ts';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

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

function statusBadge(status: string): string {
  const tone = status === '已支付' ? 'ok' : status === '待支付' ? 'warn' : 'neutral';
  return `<span class="badge ${tone}">${escapeHtml(status)}</span>`;
}

function statusOptions(current: string): string {
  return CONSTANTS.ORDER_STATUSES
    .map((status) => `<option value="${escapeHtml(status)}"${current === status ? ' selected' : ''}>${escapeHtml(status)}</option>`)
    .join('');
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
      <label>状态<select name="status">${statusOptions(row?.status ?? '待支付')}</select></label>
      <label>备注<input name="note" value="${escapeHtml(row?.note ?? '')}" placeholder="可选"></label>
    </div>
    <div class="actions"><button type="submit" class="primary">${row ? '保存修改' : '创建订单'}</button><button type="button" data-action="cancel-form">取消</button></div>
  </form>
</section>`;
}

function renderRow(row: Order, canWrite: boolean): string {
  const flow = canWrite
    ? `<form class="inline-form" data-action-form="update-status"><input type="hidden" name="id" value="${escapeHtml(row.id)}"><select name="status" aria-label="订单 ${escapeHtml(row.orderNo || row.id)} 状态">${statusOptions(row.status)}</select><button type="submit">改状态</button></form>`
    : '—';
  const actions = canWrite
    ? `<button type="button" data-action="edit-order" data-id="${escapeHtml(row.id)}">编辑</button>
       <button type="button" data-action="remove-order" data-id="${escapeHtml(row.id)}" data-label="${escapeHtml(row.orderNo)}">删除</button>`
    : '—';
  return `<tr>
    <td><code>${escapeHtml(row.orderNo || '—')}</code><div class="sub">${escapeHtml(dateShort(row.createdAt))}</div></td>
    <td><strong>${escapeHtml(row.customer)}</strong>${row.note ? `<div class="sub">${escapeHtml(row.note)}</div>` : ''}</td>
    <td class="right"><strong>${escapeHtml(money(row.amount))}</strong></td>
    <td>${statusBadge(row.status)}</td>
    <td>${flow}</td>
    <td class="right">${actions}</td>
  </tr>`;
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
  const rows = model.orders.length
    ? model.orders.map((row) => renderRow(row, model.canWrite)).join('\n')
    : '<tr><td colspan="6" class="empty">暂无订单</td></tr>';
  const table = `<section class="card"><h3>订单 <small>当前 ${model.orders.length} 条</small></h3>
  <table><thead><tr><th>订单号</th><th>客户</th><th class="right">金额</th><th>状态</th><th>流转</th><th class="right">操作</th></tr></thead>
  <tbody>${rows}</tbody></table></section>`;
  return layout(model, `${stats}${messages}${filters}${renderForm(model)}${table}`);
}
