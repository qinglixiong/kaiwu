/** 纯函数 HTML 渲染：登录页 + 按角色裁剪的菜单/按钮 + 用户表与角色清单。 */
import type { NavItem, UserInfo } from '../contracts/types.d.ts';
import type { ViewModel } from './view-model.ts';
import { Table, renderToHtml, h } from '../assets/table/src/table.ts';

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderNav(nav: NavItem[], activeId: string): string {
  return nav.map((item) => `<button type="button" class="nav-item ${item.id === activeId ? 'active' : ''}" data-nav="${esc(item.id)}">${esc(item.label)}</button>`).join('');
}

function renderUsers(users: UserInfo[], canWrite: boolean): string {
  const toolbar = canWrite ? `<div class="toolbar">
    <form id="user-form" class="inline-form">
      <input name="username" placeholder="用户名" required>
      <input name="password" placeholder="口令" required>
      <select name="role"><option value="viewer">viewer</option><option value="manager">manager</option><option value="admin">admin</option></select>
      <input name="displayName" placeholder="显示名">
      <button type="submit" class="primary">新建用户</button>
    </form>
  </div>` : '';
  const columns = [
    { field: 'username', headerName: '用户名' },
    { field: 'displayName', headerName: '显示名' },
    { field: 'role', headerName: '角色' },
    { field: 'actions', headerName: '操作' },
  ];
  const table = renderToHtml(Table({
    columns,
    // 表格按通用行记录消费：把领域行展开为可索引的普通对象
    rows: users.map((user) => ({ ...user })),
    rowKey: (row: Record<string, unknown>) => String(row.username),
    renderCell: (row: Record<string, unknown>, col: { field: string }) => {
      if (col.field === 'actions') {
        if (!canWrite || row.username === 'admin') return '';
        return h('span', {}, [
          h('button', {
            type: 'button', class: 'danger',
            'data-role-user': row.username,
            'data-role-value': row.role === 'viewer' ? 'manager' : 'viewer',
          }, '切换角色'),
          ' ',
          h('button', { type: 'button', class: 'danger', 'data-remove-user': row.username }, '删除'),
        ]);
      }
      return String(row[col.field] ?? '');
    },
  }), { eventHandlers: 'omit' });
  return `${toolbar}${table}`;
}

function renderActive(model: ViewModel): string {
  const active = model.nav.find((item) => item.id === model.activeNavId) ?? model.nav[0];
  if (!active) return '<p class="empty">当前角色无可见菜单</p>';
  const buttons = active.children
    .map((child) => `<button type="button" class="primary" data-action="${esc(child.id)}" data-perm="${esc(child.perm)}">${esc(child.label)}</button>`)
    .join('');
  const toolbar = buttons ? `<div class="toolbar">${buttons}</div>` : '';
  let body = `<p class="placeholder">${esc(active.label)} · 演示视图（角色 ${esc(model.user?.role ?? '')} 可见）</p>`;
  if (active.id === 'users') body = `${toolbar}${renderUsers(model.users, model.canWrite)}`;
  if (active.id === 'roles') body = `<ul>${model.roles.map((r) => `<li>${esc(r)} · 权限点：${esc(model.perms.join(', ') || '(无)')}</li>`).join('')}</ul>`;
  return `<h1>${esc(active.label)}</h1>${body}`;
}

export function renderLogin(model: ViewModel, error: string | null = null): string {
  return `<section class="login-view"><form id="login-form" class="login-card">
    <h1>管理后台</h1><p class="login-hint">${esc(model.title)}</p>
    <label>用户名<input name="username" value="admin" required autocomplete="username"></label>
    <label>口令<input name="password" type="password" value="admin123" required autocomplete="current-password"></label>
    <button type="submit" class="primary">登录</button>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
    <p class="sub">演示账号：${esc(model.demoAccounts)}</p>
  </form></section>`;
}

export function renderApp(model: ViewModel): string {
  const banner = model.error ? `<p class="error" role="alert">${esc(model.error)}</p>` : '';
  const notice = model.notice ? `<p class="notice">${esc(model.notice)}</p>` : '';
  return `<header class="page__header"><span class="brand">开物 Kaiwu</span>
    <span class="who">${esc(model.user?.displayName ?? '')}（${esc(model.user?.role ?? '')}）</span>
    <button type="button" id="logout">退出</button></header>
    <div class="app-body"><nav class="page__nav" aria-label="主导航">${renderNav(model.nav, model.activeNavId)}</nav>
    <main class="page__main">${banner}${notice}${renderActive(model)}</main></div>`;
}

export function renderPage(model: ViewModel, loggedIn: boolean, loginError: string | null = null): string {
  return loggedIn ? renderApp(model) : renderLogin(model, loginError);
}
