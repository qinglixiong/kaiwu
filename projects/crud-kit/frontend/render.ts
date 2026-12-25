/** 纯函数 HTML 渲染：登录、14 契约资源表格、订单流程按钮与报表/模块视图。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { ModulesDigest, ViewModel } from './view-model.ts';
import { statusBadge } from './view-model.ts';
import { Table, renderToHtml } from '../assets/table/src/table.ts';

interface ColumnDef {
  key?: string;
  label?: string;
  get?: (row: Record<string, unknown>) => unknown;
}

export function esc(value: unknown): string {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function table(columns: readonly ColumnDef[], rows: Record<string, unknown>[], empty = '暂无数据'): string {
  if (!rows?.length) return `<p class="empty">${esc(empty)}</p>`;
  const defs = columns.map((c, i) => ({ ...c, field: String(c.key ?? c.label ?? i) }));
  const byField = new Map<string, (typeof defs)[number]>(defs.map((c): [string, (typeof defs)[number]] => [c.field, c]));
  return renderToHtml(Table({
    columns: defs.map((c) => ({ field: c.field, headerName: String(c.label ?? c.field), sortable: false, filterable: false })),
    rows,
    rowKey: (row, i) => String(row?.id ?? row?.key ?? i),
    renderCell: (row, col) => {
      const c = byField.get(col.field);
      if (!c) return '';
      return String(typeof c.get === 'function' ? c.get(row) : row[c.key ?? ''] ?? '');
    },
  }), { eventHandlers: 'omit' });
}

export function renderLogin(model: ViewModel, error: string | null = null): string {
  return `<section class="login-view"><form id="login-form" class="login-card">
    <h1>业务装配套</h1><p class="hint">${esc(model.title)}</p>
    <label>账号<input name="username" value="admin" required></label>
    <label>口令<input name="password" type="password" value="${esc(CONSTANTS.DEFAULT_PASSWORD)}" required></label>
    <label>租户<select name="tenant"><option value="t1">t1（默认）</option><option value="t2">t2（空租户）</option></select></label>
    <button class="primary" type="submit">登录</button>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
    <p class="sub">演示账号：admin / sales / viewer，口令均为 ${esc(CONSTANTS.DEFAULT_PASSWORD)}</p>
  </form></section>`;
}

function columnsOf(resource: string): ColumnDef[] {
  if (resource === 'customers') return [{ key: 'id', label: 'ID' }, { key: 'name', label: '客户名' }, { key: 'phone', label: '电话' }, { key: 'level', label: '等级' }];
  if (resource === 'orders') return [
    { key: 'id', label: 'ID' }, { key: 'customerId', label: '客户' }, { key: 'amount', label: '金额' },
    { key: 'status', label: '状态', get: (r) => statusBadge(String(r.status ?? '')) }, { key: 'remark', label: '备注' },
  ];
  if (resource === 'inventory') return [{ key: 'sku', label: 'SKU' }, { key: 'stock', label: '库存' }];
  if (resource === 'products') return [{ key: 'name', label: '名称' }, { key: 'sku', label: '编码' }, { key: 'price', label: '售价' }, { key: 'status', label: '状态' }];
  return [{ key: 'id', label: 'ID' }, { key: 'name', label: '名称' }, { key: 'code', label: '编码' }];
}

function renderBody(model: ViewModel): string {
  const resource = model.activeResource;
  if (resource === 'report') {
    return `<h2>订单状态报表</h2>${table([{ key: 'status', label: '状态' }, { key: 'count', label: '单数' }, { key: 'total', label: '金额合计' }], model.report?.rows ?? [])}`;
  }
  if (resource === 'modules') {
    const m: Partial<ModulesDigest> = model.modules ?? {};
    return `<h2>模块清单与契约 DX</h2><p class="sub">模块顺序：${esc((m.order ?? []).join(' → '))} · 摘要 ${esc(m.digest)}</p>
      <div class="stats"><div class="stat"><span>试点资源契约</span><strong>${esc(m.pilot?.count ?? 0)}</strong></div>
      <div class="stat"><span>零售样例资源</span><strong>${esc((m.retail?.resources ?? []).length)}</strong></div></div>
      <p class="sub">AI 工具：${esc((m.tools ?? []).map((t) => t.name).join(', '))}</p>`;
  }
  const can = model.can;
  const form = can(`${resource}:add`) ? `<form id="create-form" class="inline-form">
    <input name="name" placeholder="名称 / 客户名"><input name="sku" placeholder="SKU / 编码">
    <input name="amount" type="number" step="0.01" placeholder="金额 / 售价 / 库存">
    <input name="customerId" placeholder="客户 ID（订单）">
    <button class="primary" type="submit">新增</button></form>` : '';
  const workflow = resource === 'orders' ? `<div class="actions">
    <button type="button" data-workflow="submit">提交（submit）</button>
    <button type="button" data-workflow="pay">收款（pay）</button>
    <button type="button" data-workflow="cancel">取消（cancel）</button>
    <button type="button" id="use-case-order">主从下单并扣库存</button>
    <button type="button" id="approval-btn">发起大额订单审批</button>
  </div>` : '';
  return `<h2>${esc(resource)} <small>共 ${model.total} 条</small></h2>${form}${workflow}
    ${table(columnsOf(resource), model.rows)}`;
}

export function renderPage(model: ViewModel, loggedIn: boolean, error: string | null = null): string {
  if (!loggedIn) return renderLogin(model, error);
  const nav = [...model.resources.map((r) => ({ name: r.name, title: r.title })), { name: 'report', title: '订单报表' }, { name: 'modules', title: '模块清单' }]
    .map((r) => `<button type="button" class="nav-item ${r.name === model.activeResource ? 'active' : ''}" data-resource="${esc(r.name)}">${esc(r.title)}</button>`).join('');
  return `<header class="page__header"><span class="brand">开物 Kaiwu · 业务装配套</span>
    <span class="who">${esc(model.user?.name ?? '')}（${esc(model.user?.role ?? '')}）</span>
    <button type="button" id="logout">退出</button></header>
    <div class="app-body"><nav class="page__nav">${nav}</nav><main class="page__main">
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
    ${model.banner ? `<p class="notice">${esc(model.banner)}</p>` : ''}
    ${renderBody(model)}</main></div>`;
}
