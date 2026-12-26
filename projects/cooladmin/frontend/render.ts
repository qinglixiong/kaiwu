/** 纯函数 HTML 渲染：验证码登录 + cool-admin 菜单树与业务视图。 */
import type { ViewModel } from './view-model.ts';
import { flattenMenu } from './view-model.ts';
import { Table, renderToHtml } from '../assets/table/src/table.ts';

interface ColumnDef {
  key?: string;
  label?: string;
  get?: (row: Record<string, unknown>) => unknown;
}

interface CaptchaView {
  captchaId?: string;
  code?: string;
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

export function renderLogin(model: ViewModel, captcha: CaptchaView | null = null, error: string | null = null): string {
  return `<section class="login-view"><form id="login-form" class="login-card">
    <h1>CoolAdmin</h1><p class="hint">${esc(model.title)}</p>
    <label>账号<input name="username" value="admin" required></label>
    <label>口令<input name="password" type="password" value="123456" required></label>
    <label>验证码<input name="verifyCode" required><input type="hidden" name="captchaId" value="${esc(captcha?.captchaId ?? '')}"></label>
    ${captcha ? `<p class="sub">验证码：<strong>${esc(captcha.code)}</strong> <button type="button" id="refresh-captcha">换一张</button></p>` : ''}
    <button class="primary" type="submit">登录</button>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
    <p class="sub">演示账号：admin/123456（超管）· operation/123456 · user/123456</p>
  </form></section>`;
}

function renderPageBody(model: ViewModel): string {
  const data = model.data ?? {};
  const page = model.activePage;
  const can = model.can;
  if (page === 'home') {
    const d = data.dashboard ?? {};
    return `<h2>首页仪表盘</h2><div class="stats">${[
      ['累计用户', d.totalUsers], ['今日访问', d.visits], ['支付订单', d.payments], ['销售额', d.sales],
    ].map(([k, v]) => `<div class="stat"><span>${esc(k)}</span><strong>${esc(v ?? 0)}</strong></div>`).join('')}</div>
    <h3>热门商品</h3>${table([{ key: 'rank', label: '排名' }, { key: 'name', label: '名称' }, { key: 'amount', label: '销售额' }, { key: 'orders', label: '订单数' }], d.hotGoods ?? [])}`;
  }
  if (page === 'sys/user') {
    const form = can('base:sys:user:add') ? `<form id="user-add-form" class="inline-form">
      <input name="username" placeholder="账号" required><input name="password" type="password" placeholder="口令" required>
      <input name="nickName" placeholder="昵称"><button class="primary" type="submit">新建用户</button></form>` : '';
    return `<h2>系统用户</h2>${form}${table([
      { key: 'id', label: 'ID' }, { key: 'username', label: '账号' }, { key: 'nickName', label: '昵称' },
      { key: 'status', label: '状态', get: (r) => (Number(r.status) === 1 ? '启用' : '禁用') },
    ], data.users ?? [])}`;
  }
  if (page === 'sys/role') {
    return `<h2>角色列表</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '名称' }, { key: 'label', label: '标识' }, { key: 'remark', label: '说明' }], data.roles ?? [])}`;
  }
  if (page === 'sys/menu') {
    return `<h2>菜单列表</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '名称' }, { key: 'type', label: '类型' }, { key: 'perms', label: '权限点' }], flattenMenu(data.menuTree ?? []))}`;
  }
  if (page === 'sys/param') return `<h2>参数配置</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '名称' }, { key: 'key', label: '键' }, { key: 'value', label: '值' }], data.params ?? [])}`;
  if (page === 'sys/log') return `<h2>请求日志</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '操作人' }, { key: 'action', label: '动作' }, { key: 'createTime', label: '时间' }], data.logs ?? [])}`;
  if (page === 'task/list') return `<h2>任务列表</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '任务' }, { key: 'status', label: '状态' }], data.tasks ?? [])}`;
  if (page === 'dict/list') return `<h2>字典管理</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '名称' }, { key: 'code', label: '编码' }], data.dictTypes ?? [])}`;
  if (page === 'recycle/data') return `<h2>数据回收站</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '操作人' }, { key: 'url', label: '动作' }, { key: 'createTime', label: '时间' }], data.recycle ?? [])}`;
  if (page === 'demo/crud') return `<h2>CRUD 示例</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '名称' }], data.demo ?? [])}`;
  return `<h2>${esc(page)}</h2><p class="sub">当前角色权限点：${esc(model.perms.join(', ') || '(无)')}</p>`;
}

export function renderApp(model: ViewModel, error: string | null = null): string {
  const items = flattenMenu(model.menuTree).filter((m) => m.type === 1);
  const nav = items.map((m) => `<button type="button" class="nav-item ${m.router === model.activePage ? 'active' : ''}" data-router="${esc(m.router ?? '')}">${esc(m.name)}</button>`).join('');
  return `<header class="page__header"><span class="brand">CoolAdmin · 内化版</span>
    <span class="who">${esc(model.user?.nickName ?? '')}（${esc(model.perms.includes('*') ? '超管' : model.perms.length + ' 权限点')}）</span>
    <button type="button" id="logout">退出</button></header>
    <div class="app-body"><nav class="page__nav">${nav}</nav><main class="page__main">
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
    ${model.banner ? `<p class="notice">${esc(model.banner)}</p>` : ''}
    ${renderPageBody(model)}</main></div>`;
}

export function renderPage(model: ViewModel, loggedIn: boolean, loginError: string | null = null): string {
  return loggedIn ? renderApp(model, loginError) : renderLogin(model, model.data?.captcha, loginError);
}
