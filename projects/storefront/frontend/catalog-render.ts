/**
 * 商品目录纯函数渲染：相同 ViewModel 必然得到相同 HTML 字符串。
 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { Product } from '../contracts/types.d.ts';
import { money } from './catalog-view-model.ts';
import type { CatalogViewModel } from './types.d.ts';
import { Table, renderToHtml, h } from '../assets/table/src/table.ts';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(model: CatalogViewModel, body: string): string {
  const user = model.user
    ? `${escapeHtml(model.user.name)}（${escapeHtml(model.user.role)}） <button type="button" data-action="logout">退出</button>`
    : '未登录';
  return `<header class="topbar">
  <strong>${escapeHtml(CONSTANTS.PAGE_TITLE)}</strong>
  <nav><a href="/catalog" class="active">商品目录</a><a href="/orders">订单列表</a></nav>
  <span class="user">${user}</span>
</header>
<main class="page">
  <div class="hero"><div><h2>商城前台 · ${escapeHtml(model.title)}</h2><p>完全自包含项目：独立启动、本地持久化（${escapeHtml(model.backend)}），不经过平台装配。</p></div></div>
  ${body}
</main>`;
}

function statusBadge(status: string) {
  const tone = status === '在售' ? 'ok' : status === '已支付' ? 'ok' : status === '待支付' ? 'warn' : 'neutral';
  return h('span', { class: `badge ${tone}` }, status);
}

function renderForm(model: CatalogViewModel): string {
  if (!model.showForm) return '';
  const row = model.editing;
  const options = CONSTANTS.PRODUCT_STATUSES
    .map((status) => `<option value="${escapeHtml(status)}"${(row?.status ?? '在售') === status ? ' selected' : ''}>${escapeHtml(status)}</option>`)
    .join('');
  return `<section class="card">
  <h3>${row ? `编辑商品：${escapeHtml(row.name)}` : '新建商品'}</h3>
  <form id="product-form" data-id="${escapeHtml(row?.id ?? '')}">
    <div class="grid-2">
      <label>商品名称 *<input name="name" value="${escapeHtml(row?.name ?? '')}" required></label>
      <label>SKU<input name="sku" value="${escapeHtml(row?.sku ?? '')}" placeholder="留空自动生成"></label>
    </div>
    <div class="grid-3">
      <label>价格 *<input name="price" type="number" min="0" step="0.01" value="${escapeHtml(row?.price ?? 0)}" required></label>
      <label>库存<input name="stock" type="number" min="0" value="${escapeHtml(row?.stock ?? 0)}"></label>
      <label>状态<select name="status">${options}</select></label>
    </div>
    <label>说明<input name="note" value="${escapeHtml(row?.note ?? '')}" placeholder="可选"></label>
    <div class="actions"><button type="submit" class="primary">${row ? '保存修改' : '创建商品'}</button><button type="button" data-action="cancel-form">取消</button></div>
  </form>
</section>`;
}

function productColumns() {
  return [
    { field: 'name', headerName: '商品' },
    { field: 'sku', headerName: 'SKU' },
    { field: 'price', headerName: '价格', cellType: 'number', align: 'end' },
    { field: 'stock', headerName: '库存', cellType: 'number', align: 'end' },
    { field: 'status', headerName: '状态' },
    { field: 'actions', headerName: '操作', align: 'end' },
  ] as const;
}

function renderProductCell(row: Product, field: string, canWrite: boolean) {
  const low = Number(row.stock || 0) <= CONSTANTS.LOW_STOCK_THRESHOLD;
  switch (field) {
    case 'name':
      return h('span', {}, [
        h('strong', {}, row.name),
        row.note ? h('div', { class: 'sub' }, row.note) : null,
      ]);
    case 'sku':
      return h('code', {}, row.sku || '—');
    case 'price':
      return money(row.price);
    case 'stock':
      return h('span', { class: low ? 'danger' : '' }, String(row.stock ?? 0));
    case 'status':
      return statusBadge(row.status);
    case 'actions':
      if (!canWrite) return '—';
      return h('span', {}, [
        h('button', { type: 'button', 'data-action': 'edit-product', 'data-id': row.id }, '编辑'),
        ' ',
        h('button', { type: 'button', 'data-action': 'remove-product', 'data-id': row.id, 'data-label': row.name }, '删除'),
      ]);
    default:
      return '';
  }
}

export function renderCatalogPage(model: CatalogViewModel): string {
  const stats = `<div class="stats">
    <div class="stat"><span>商品总数</span><strong>${model.stats.total}</strong><small>在售 ${model.stats.onSale}</small></div>
    <div class="stat"><span>库存告警</span><strong>${model.stats.lowStock}</strong><small>在售且库存 ≤ ${CONSTANTS.LOW_STOCK_THRESHOLD}</small></div>
    <div class="stat"><span>平均价格</span><strong>${escapeHtml(money(model.stats.averagePrice))}</strong><small>在售商品</small></div>
    <div class="stat"><span>持久化</span><strong>${escapeHtml(model.backend)}</strong><small>项目自有数据</small></div>
  </div>`;
  const filters = `<form id="catalog-filter" class="filters">
    <select name="status" aria-label="商品状态"><option value="">全部状态</option>${CONSTANTS.PRODUCT_STATUSES
      .map((status) => `<option value="${escapeHtml(status)}"${model.statusFilter === status ? ' selected' : ''}>${escapeHtml(status)}</option>`)
      .join('')}</select>
    <input name="q" value="${escapeHtml(model.keyword)}" placeholder="搜索名称 / SKU / 说明">
    <button type="submit">筛选</button>
    ${model.canWrite ? '<button type="button" data-action="new-product" class="primary">新建商品</button>' : ''}
  </form>`;
  const messages = `${model.error ? `<p class="error" role="alert">${escapeHtml(model.error)}</p>` : ''}${model.notice ? `<p class="notice">${escapeHtml(model.notice)}</p>` : ''}`;
  const tableHtml = renderToHtml(Table({
    columns: productColumns().map((c) => ({ ...c })),
    rows: [...model.products] as unknown as Array<Record<string, unknown>>,
    rowKey: 'id',
    renderCell: (row, col) => renderProductCell(row as unknown as Product, col.field, model.canWrite),
    emptyText: '还没有商品',
  }), { eventHandlers: 'omit' });
  const table = `<section class="card"><h3>商品列表 <small>共 ${model.products.length} 个</small></h3>${tableHtml}</section>`;
  return layout(model, `${stats}${messages}${filters}${renderForm(model)}${table}`);
}
