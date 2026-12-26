/** 纯函数 HTML 渲染：登录、侧栏、工作台、用户/角色/部门/字典/日志/代码生成视图。 */
import type { ViewModel } from './view-model.ts';
import { scopeLabel, visibleTabs } from './view-model.ts';
import type { ScopeInfo } from './types.d.ts';
import { Table, renderToHtml } from '../assets/table/src/table.ts';

export function esc(value: unknown): string {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

interface ColumnDef {
  key: string;
  label: string;
  get?: (row: Record<string, unknown>) => unknown;
}

function table(columns: ColumnDef[], rows: Record<string, unknown>[], empty = '暂无数据'): string {
  if (!rows?.length) return `<p class="empty">${esc(empty)}</p>`;
  const defs = columns.map((c, i) => ({ ...c, field: String(c.key ?? c.label ?? i) }));
  const byField = new Map(defs.map((c) => [c.field, c]));
  return renderToHtml(Table({
    columns: defs.map((c) => ({ field: c.field, headerName: String(c.label ?? c.field), sortable: false, filterable: false })),
    rows,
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
    <h1>Scaffold 管理后台</h1><p class="hint">${esc(model.title)}</p>
    <label>账号<input name="username" value="admin" required></label>
    <label>口令<input name="password" type="password" value="admin123" required></label>
    <button class="primary" type="submit">登录</button>
    ${error ? `<p class="error">${esc(error)}</p>` : ''}
    <p class="sub">演示账号：admin / chensy / wumin / sunhao（口令均 admin123）</p>
  </form></section>`;
}

function renderTab(model: ViewModel, tab: string): string {
  const data = model.data ?? {};
  const scope: ScopeInfo = data.scope ?? { allScope: true, deptIds: [] };
  const can = model.can;
  switch (tab) {
    case 'dashboard': {
      const d = data.dashboard ?? {};
      return `<h2>工作台</h2><p class="sub">当前账号 ${esc(model.user?.nickname ?? model.user?.username)} · 角色 ${esc(d.roleName ?? '')} · 数据范围 ${esc(scopeLabel(scope))}</p>
        <div class="stats">${[
          ['可见用户', `${d.visibleUserCount ?? 0} / ${d.totalUsers ?? 0}`],
          ['可见菜单', d.menuCount ?? 0],
          ['24h 操作数', d.oper24h ?? 0],
          ['24h 失败操作', d.operFailed ?? 0],
          ['部门 / 角色', `${d.deptCount ?? 0} / ${d.roleCount ?? 0}`],
        ].map(([k, v]) => `<div class="stat"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')}</div>`;
    }
    case 'users': {
      const create = can('system:user:add') ? `<form id="user-add-form" class="inline-form">
        <input name="username" placeholder="账号" required><input name="nickname" placeholder="昵称" required>
        <input name="password" type="password" placeholder="口令" required>
        <select name="deptId">${(data.depts ?? []).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
        <select name="roleId">${(data.roles ?? []).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
        <button class="primary" type="submit">新增用户</button></form>` : '';
      return `<h2>用户管理 <small>数据范围：${esc(scopeLabel(scope))}</small></h2>${create}
        ${table([{ key: 'id', label: 'ID' }, { key: 'username', label: '账号' }, { key: 'nickname', label: '昵称' }, { key: 'deptName', label: '部门' }, { key: 'roleName', label: '角色' }, { key: 'status', label: '状态', get: (r) => (Number(r.status) === 1 ? '正常' : '停用') }], data.users ?? [])}`;
    }
    case 'roles':
      return `<h2>角色管理</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '名称' }, { key: 'code', label: '编码' }, { key: 'dataScope', label: '数据范围' }, { key: 'remark', label: '说明' }], data.roles ?? [])}`;
    case 'depts':
      return `<h2>部门管理</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '名称' }, { key: 'ancestors', label: '祖先链' }, { key: 'leader', label: '负责人' }], data.depts ?? [])}`;
    case 'posts':
      return `<h2>岗位管理</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '名称' }, { key: 'code', label: '编码' }, { key: 'sort', label: '排序' }], data.posts ?? [])}`;
    case 'menus':
      return `<h2>菜单管理</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '名称' }, { key: 'type', label: '类型' }, { key: 'permission', label: '权限点' }], data.menus ?? [])}`;
    case 'dicts':
      return `<h2>字典管理</h2><h3>类型</h3>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '名称' }, { key: 'type', label: '编码' }], data.dictTypes ?? [])}
        <h3>字典项</h3>${table([{ key: 'id', label: 'ID' }, { key: 'type', label: '类型' }, { key: 'label', label: '标签' }, { key: 'value', label: '值' }], data.dictData ?? [])}`;
    case 'configs':
      return `<h2>参数配置</h2>${table([{ key: 'id', label: 'ID' }, { key: 'name', label: '名称' }, { key: 'key', label: '键' }, { key: 'value', label: '值' }], data.configs ?? [])}`;
    case 'logs': {
      const stats = data.operStats ?? {};
      return `<h2>日志监控</h2><div class="stats">
        <div class="stat"><span>操作总数</span><strong>${esc(stats.total ?? 0)}</strong></div>
        <div class="stat"><span>成功 / 失败</span><strong>${esc(stats.success ?? 0)} / ${esc(stats.failed ?? 0)}</strong></div></div>
        <div class="actions"><a href="/api/monitor/oper-logs/export" download>导出操作日志 CSV</a> <a href="/api/monitor/login-logs/export" download>导出登录日志 CSV</a></div>
        <h3>最近操作日志</h3>${table([{ key: 'id', label: 'ID' }, { key: 'module', label: '模块' }, { key: 'action', label: '操作' }, { key: 'operName', label: '操作人' }, { key: 'result', label: '结果', get: (r) => (Number(r.result) === 1 ? '成功' : '失败') }], data.operLogs ?? [])}`;
    }
    case 'codegen': {
      const importable = data.genImportable ?? [];
      return `<h2>代码生成</h2><p class="sub">可导入数据表 ${importable.length} 张</p>
        ${importable.length && can('tool:gen:edit') ? `<form id="gen-import-form" class="inline-form">
          <select name="tableNames">${importable.map((t) => `<option value="${esc(t.tableName)}">${esc(t.tableName)} · ${esc(t.tableComment)}</option>`).join('')}</select>
          <button class="primary" type="submit">导入表</button></form>` : ''}
        ${table([{ key: 'tableName', label: '表名' }, { key: 'tableComment', label: '说明' }, { key: 'className', label: '类名' }], data.genTables ?? [])}`;
    }
    default:
      return `<h2>未知页面</h2>`;
  }
}

export function renderApp(model: ViewModel, loginError: string | null = null): string {
  const tabs = visibleTabs(model.perms);
  const nav = tabs.map((t) => `<button type="button" class="nav-item ${t.id === model.activeTab ? 'active' : ''}" data-tab="${t.id}">${esc(t.label)}</button>`).join('');
  const banners = `${model.banner ? `<p class="notice">${esc(model.banner)}</p>` : ''}${model.error ? `<p class="error" role="alert">${esc(model.error)}</p>` : ''}`;
  return `<header class="page__header"><span class="brand">开物 Kaiwu · Scaffold</span>
    <span class="who">${esc(model.user?.nickname ?? '')}（${esc(model.user?.username ?? '')}）· ${esc(model.perms.includes('*') ? '超管' : `${model.perms.length} 权限点`)}</span>
    <button type="button" id="logout">退出</button></header>
    <div class="app-body">${loginError ? `<p class="error">${esc(loginError)}</p>` : ''}
    <nav class="page__nav">${nav}</nav>
    <main class="page__main">${banners}${renderTab(model, model.activeTab)}</main></div>`;
}

export function renderPage(model: ViewModel, loggedIn: boolean, loginError: string | null = null): string {
  return loggedIn ? renderApp(model, loginError) : renderLogin(model, loginError);
}
