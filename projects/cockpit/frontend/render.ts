/** 纯函数 HTML 渲染：登录 + 各业务/管理视图。 */
import type { ViewModel } from './view-model.ts';
import type { DesignGroup, HelpScope, HelpTopic } from '../contracts/types.d.ts';
import { canWrite, filterComponents, ledgerSummary } from './view-model.ts';
import { Table, renderToHtml } from '../assets/table/src/table.ts';

export function esc(value: unknown): string {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

interface ColumnDef {
  key: string;
  label: string;
  get?: (row: Record<string, unknown>) => unknown;
}

function table<T extends object>(columns: ColumnDef[], rows: readonly T[], empty = '暂无数据'): string {
  if (!rows?.length) return `<p class="empty">${esc(empty)}</p>`;
  const defs = columns.map((c, i) => ({ ...c, field: String(c.key ?? c.label ?? i) }));
  const byField = new Map(defs.map((c) => [c.field, c]));
  return renderToHtml(Table({
    columns: defs.map((c) => ({ field: c.field, headerName: String(c.label ?? c.field), sortable: false, filterable: false })),
    rows: rows as Record<string, unknown>[],
    rowKey: (row: Record<string, unknown>, i: number) => String(row?.id ?? row?.key ?? i),
    renderCell: (row: Record<string, unknown>, col: { field: string }) => {
      const c = byField.get(col.field);
      if (!c) return '';
      return String(typeof c.get === 'function' ? c.get(row) : row[c.key] ?? '');
    },
  }), { eventHandlers: 'omit' });
}

export function renderLogin(model: ViewModel, error: string | null = null): string {
  return `<section class="login-view"><form id="login-form" class="login-card">
    <h1>开物 · 驾驶舱</h1><p class="hint">${esc(model.title)}</p>
    <label>账号<input name="username" value="admin" required></label>
    <label>口令<input name="password" type="password" value="admin123" required></label>
    <button class="primary" type="submit">登录</button>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
    <p class="sub">演示账号：admin/admin123 · operator/operator123 · viewer/viewer123</p>
  </form></section>`;
}

function renderTab(model: ViewModel): string {
  const data = model.data ?? {};
  const write = (perm: string): boolean => canWrite(model.perms, perm);
  switch (model.activeTab) {
    case 'projects': {
      const form = write('business:write') ? `<form id="project-form" class="inline-form">
        <input name="name" placeholder="项目名称" required><input name="owner" placeholder="负责人">
        <select name="status"><option>规划中</option><option>进行中</option><option>已完成</option></select>
        <input name="progress" type="number" min="0" max="100" value="0">
        <button class="primary" type="submit">保存项目</button></form>` : '';
      return `<h2>项目台账</h2>${form}${table([
        { key: 'id', label: 'ID' }, { key: 'name', label: '项目' }, { key: 'code', label: '编码' },
        { key: 'owner', label: '负责人' }, { key: 'status', label: '状态' }, { key: 'progress', label: '进度%' },
      ], data.projects ?? [])}`;
    }
    case 'ledger': {
      const sums = ledgerSummary(data.ledger ?? []);
      const form = write('business:write') ? `<form id="ledger-form" class="inline-form">
        <input name="title" placeholder="摘要" required><input name="amount" type="number" step="0.01" placeholder="金额" required>
        <select name="direction"><option>收入</option><option>支出</option></select>
        <select name="projectId">${(data.projects ?? []).map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select>
        <button class="primary" type="submit">记一笔</button></form>` : '';
      return `<h2>收支流水</h2><div class="stats"><div class="stat"><span>收入合计</span><strong>${sums.income}</strong></div><div class="stat"><span>支出合计</span><strong>${sums.expense}</strong></div></div>
        ${form}${table([{ key: 'date', label: '日期' }, { key: 'title', label: '摘要' }, { key: 'direction', label: '方向' }, { key: 'amount', label: '金额' }], data.ledger ?? [])}`;
    }
    case 'categories':
      return `<h2>类别管理</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '类别' }, { key: 'tone', label: '色调' }, { key: 'order', label: '排序' }], data.categories ?? [])}`;
    case 'artifacts':
      return `<h2>交付物</h2>${table([{ key: 'name', label: '名称' }, { key: 'version', label: '版本' }, { key: 'kind', label: '类型' }, { key: 'status', label: '状态' }, { key: 'path', label: '路径' }], data.artifacts ?? [])}`;
    case 'design': {
      const record = (data['design-assets'] ?? [])[0];
      const groups: DesignGroup[] = record?.groups ?? [];
      const comps = filterComponents(record, data.designKeyword ?? '', data.designGroup ?? '');
      return `<h2>设计资产</h2><p class="sub">${comps.length} 个组件 · ${groups.length} 组 · ${(record?.recipes ?? []).length} 个配方</p>
        <form id="design-search" class="inline-form"><input name="q" placeholder="搜索组件/用途" value="${esc(data.designKeyword ?? '')}">
        <select name="group"><option value="">全部组</option>${groups.map((g) => `<option value="${esc(g.id)}" ${data.designGroup === g.id ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select>
        <button class="primary" type="submit">搜索</button></form>
        <div class="cards">${comps.map((c) => `<div class="card"><strong>${esc(c.zh)}</strong> <code>${esc(c.name)}</code><p class="sub">${esc(c.summary)}</p></div>`).join('')}</div>`;
    }
    case 'help': {
      const scopes: HelpScope[] = data.help ?? [];
      const scope = scopes.find((s) => s.scope === data.helpScope) ?? scopes[0];
      const topics: HelpTopic[] = scope?.topics ?? [];
      const topic = topics.find((t) => t.atomId === data.helpAtom) ?? topics[0];
      return `<h2>帮助文档 · ${esc(scope?.title ?? '')}</h2>
        <div class="actions">${scopes.map((s) => `<button type="button" data-help-scope="${esc(s.scope)}">${esc(s.title)}</button>`).join('')}</div>
        <div class="actions">${topics.map((t) => `<button type="button" data-help-atom="${esc(t.atomId)}">${esc(t.title)}</button>`).join('')}</div>
        ${topic ? `<article class="card"><h3>${esc(topic.title)}</h3><p>${esc(topic.intro)}</p>
          ${(topic.docs ?? []).map((d) => `<h4>${esc(d.title)}</h4>${(d.blocks ?? []).slice(0, 12).map((b) => b.t === 'code' ? `<pre><code>${esc(b.text)}</code></pre>` : `<p>${esc(b.text ?? (b.items ?? []).join(' / '))}</p>`).join('')}`).join('')}
        </article>` : '<p class="empty">暂无文档</p>'}`;
    }
    case 'accounts': {
      const form = write('manage:write') ? `<form id="account-form" class="inline-form">
        <input name="username" placeholder="账号" required><input name="name" placeholder="姓名">
        <input name="password" type="password" placeholder="口令" required>
        <select name="role">${(data.roles ?? []).map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select>
        <button class="primary" type="submit">创建账号</button></form>` : '';
      return `<h2>账号与角色</h2>${form}${table([{ key: 'id', label: 'ID' }, { key: 'username', label: '账号' }, { key: 'name', label: '姓名' }, { key: 'role', label: '角色' }, { key: 'active', label: '状态', get: (r) => (r.active ? '启用' : '停用') }], data.accounts ?? [])}`;
    }
    case 'audit':
      return `<h2>审计日志</h2>${table([{ key: 'id', label: 'ID' }, { key: 'actor', label: '操作人' }, { key: 'action', label: '动作' }, { key: 'detail', label: '详情' }, { key: 'at', label: '时间' }], data.audit ?? [])}`;
    case 'settings':
      return `<h2>系统设置与服务适配器</h2>
        <div class="card"><strong>${esc(data.settings?.siteName ?? '')}</strong> · ${esc(data.settings?.locale ?? '')}</div>
        ${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '服务' }, { key: 'kind', label: '类型' }, { key: 'status', label: '状态' }, { key: 'note', label: '说明' }], data.services ?? [])}`;
    default:
      return '<h2>未知页面</h2>';
  }
}

export function renderPage(model: ViewModel, loggedIn: boolean, loginError: string | null = null): string {
  if (!loggedIn) return renderLogin(model, loginError);
  const nav = model.tabs.map((t) => `<button type="button" class="nav-item ${t.id === model.activeTab ? 'active' : ''}" data-tab="${t.id}">${esc(t.label)}</button>`).join('');
  return `<header class="page__header"><span class="brand">开物 Kaiwu · 驾驶舱</span>
    <span class="who">${esc(model.user?.name ?? '')}（${esc(model.user?.role ?? '')}）</span>
    <button type="button" id="logout">退出</button></header>
    <div class="app-body">${loginError ? `<p class="error">${esc(loginError)}</p>` : ''}
    <nav class="page__nav">${nav}</nav><main class="page__main">
    ${model.banner ? `<p class="notice">${esc(model.banner)}</p>` : ''}
    ${model.error ? `<p class="error" role="alert">${esc(model.error)}</p>` : ''}
    ${renderTab(model)}</main></div>`;
}
