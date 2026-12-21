import { h, Table } from '/framework/a01/standard.mjs';
import { renderVNodeToString } from '/framework/a08/string.mjs';
import { btn, iconBtn } from './ui.js';

const raw = (html) => h('#raw', { html: String(html ?? '') });
/** 标准 Table 渲染（A01 声明式组件 + A08 字符串序列化），替代页面内手写原生表格模板。 */
function stdTable({ columns, rows, empty = '暂无数据', label = '数据表格' }) {
  const cols = columns.map((c) => ({ field: c.key, headerName: c.title, align: c.actions ? 'end' : 'start', sortable: false, resizable: false }));
  const data = rows.map((r, i) => ({ __key: String(i), ...r }));
  return renderVNodeToString(Table({
    columns: cols,
    rows: data,
    rowKey: '__key',
    emptyText: empty,
    'aria-label': label,
    renderCell: (row, col) => raw(row[col.field] ?? ''),
  }));
}

/* scaffold-master 内化演示 · 页面渲染（全模块 CRUD＋日志查询＋代码生成）。规则全在后端 D09 内核。 */

const SCOPE_LABEL = { ALL: '全部数据', DEPT: '本部门', DEPT_AND_CHILD: '本部门及以下', CUSTOM: '自定义部门', SELF: '仅本人' };
const MENU_TYPE_LABEL = { dir: '目录', menu: '菜单', btn: '按钮' };

/* ── 通用：分页器 ── */
function pagerHtml(total, pageNum, pageSize) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  let btns = '';
  for (let i = 1; i <= pages && i <= 7; i++) btns += `<button data-pg="${i}" class="${i === pageNum ? 'active' : ''}">${i}</button>`;
  return `<div class="pager"><span>共 ${total} 条</span><button data-pg="${pageNum - 1}" ${pageNum <= 1 ? 'disabled' : ''}>‹</button>${btns}<button data-pg="${pageNum + 1}" ${pageNum >= pages ? 'disabled' : ''}>›</button></div>`;
}
function bindPager(root, state, reload) {
  $$('.pager button', root).forEach((b) => { b.onclick = () => { const pg = Number(b.dataset.pg); if (pg >= 1) { state.pageNum = pg; reload(); } }; });
}

/* ═══════════ 工作台 ═══════════ */
async function pageDashboard(c) {
  const d = await api('/dashboard');
  const os = await api('/monitor/oper-logs/stats?range=7d').catch(() => null);
  c.innerHTML = pageHead('工作台', `欢迎，${d.nickname} · ${d.roleName} · ${d.deptName}`) + `
  <div class="cards">
    <div class="stat accent"><div class="k">数据范围</div><div class="v" style="font-size:20px">${esc(d.dataScope)}</div></div>
    <div class="stat"><div class="k">可见用户</div><div class="v">${d.visibleUserCount}<small> / ${d.totalUsers}</small></div></div>
    <div class="stat lime"><div class="k">可见菜单</div><div class="v">${d.menuCount}</div></div>
    <div class="stat"><div class="k">角色 / 部门</div><div class="v">${d.roleCount}<small> / ${d.deptCount}</small></div></div>
    <div class="stat ${d.operFailed ? 'red' : ''}"><div class="k">24h 操作</div><div class="v">${d.oper24h}<small> 失败 ${d.operFailed}</small></div></div>
    <div class="stat ${d.loginFailed ? 'red' : ''}"><div class="k">24h 登录</div><div class="v">${d.login24h}<small> 失败 ${d.loginFailed}</small></div></div>
  </div>
  <div class="chart-grid">
    <div class="panel"><div class="panel-title">近 7 天操作趋势</div><div id="dashTrend"></div></div>
    <div class="panel"><div class="panel-title">数据范围说明</div>
      <p class="muted" style="font-size:13px;line-height:1.9">切换账号登录可对比数据范围：<br><b>admin</b>（全部）见 ${d.totalUsers} 个用户；<br><b>chensy</b>（本部门及以下）见平台架构部用户；<br><b>wumin</b>（本部门）仅见自己。<br>数据范围由 D09 内核 <code>resolveDataScope</code> 裁决，后端强制过滤，越权接口返回 403。</p>
    </div>
  </div>`;
  if (os) renderBars($('#dashTrend'), os.series);
}
function renderBars(el, series) {
  const max = Math.max(1, ...series.map((s) => s.total));
  el.innerHTML = `<div class="bar-row">${series.map((s) => `<div class="bar" style="height:${(s.total / max) * 100}%" title="${s.label}：${s.total}（失败 ${s.failed}）"><div class="fail" style="height:${s.total ? (s.failed / s.total) * 100 : 0}%"></div></div>`).join('')}</div>
  <div class="legend"><span><span class="dot" style="background:var(--blue-soft)"></span>总量</span><span><span class="dot" style="background:var(--red-soft)"></span>失败</span><span class="faint">${series[0]?.label || ''} → ${series[series.length - 1]?.label || ''}</span></div>`;
}

/* ═══════════ 用户管理 ═══════════ */
async function pageUsers(c) {
  const state = { keyword: '', status: '', deptId: null, pageNum: 1, pageSize: 10, view: 'table' };
  const opts = await api('/users/options');
  const deptTree = (parentId) => opts.depts.filter((d) => d.parentId === parentId).sort((a, b) => a.sort - b.sort).map((d) =>
    `<div class="dept-node ${state.deptId === d.id ? 'active' : ''}" data-dept="${d.id}">${esc(d.name)}</div>${opts.depts.some((x) => x.parentId === d.id) ? `<div class="dept-children">${deptTree(d.id)}</div>` : ''}`).join('');
  async function load() {
    const q = new URLSearchParams({ pageNum: state.pageNum, pageSize: state.pageSize });
    if (state.keyword) q.set('keyword', state.keyword);
    if (state.status !== '') q.set('status', state.status);
    if (state.deptId != null) q.set('deptId', state.deptId);
    const { users, scope } = await api('/users?' + q);
    const scopeText = scope.allScope ? '全部数据' : (scope.deptIds.length ? `部门 [${scope.deptIds.join(', ')}] ＋ 本人` : '仅本人');
    const userRows = users.map((u) => ({
      who: `<div class="cell-main"><span class="avatar">${esc(u.nickname.slice(0, 1))}</span><div><div class="cell-title">${esc(u.nickname)}</div><div class="cell-sub">@${esc(u.username)}</div></div></div>`,
      dept: esc(u.deptName || '—'),
      post: `<span class="muted">${esc(u.postName || '—')}</span>`,
      role: u.roleName ? `<span class="tag info">${esc(u.roleName)}</span>` : '<span class="faint">未分配</span>',
      phone: `<span class="tnum muted">${esc(u.phone || '—')}</span>`,
      status: statusTag(u.status),
      created: `<span class="tnum soft">${esc(u.createTime || '—')}</span>`,
      actions: `<div class="row-actions">
        ${permBtn('system:user:edit', iconBtn('✎', { title: '编辑', data: { edit: u.id } }))}
        ${permBtn('system:user:resetPwd', iconBtn('🔑', { title: '重置密码', data: { reset: u.id } }))}
        ${permBtn('system:user:remove', iconBtn('🗑', { tone: 'danger', title: '删除', data: { del: u.id } }))}
      </div>`,
    }));
    const boardCols = state.view === 'board' ? renderUserBoard(users) : '';
    c.innerHTML = pageHead('用户管理', '维护后台账号、所属部门、岗位与角色；停用的账号无法登录。') + `
    <div class="listpage with-side">
      <div class="panel"><div class="panel-title">部门筛选</div><div class="dept-tree"><div class="dept-node ${state.deptId == null ? 'active' : ''}" data-dept="">全部部门</div>${deptTree(0)}</div></div>
      <div>
        <div class="toolbar">
          <div class="segmented"><button data-view="table" class="${state.view === 'table' ? 'active' : ''}">列表</button><button data-view="board" class="${state.view === 'board' ? 'active' : ''}">看板</button></div>
          <span class="tag info">数据范围：${esc(scopeText)}</span><span class="spacer"></span>
          ${permBtn('system:user:add', btn('＋ 新增用户', { id: 'addUser' }))}
        </div>
        <div class="searchbar">
          <div class="field wide"><label>关键词</label><input class="input" id="kw" placeholder="账号 / 姓名 / 手机号" value="${esc(state.keyword)}" /></div>
          <div class="field"><label>状态</label><select class="select" id="st"><option value="">全部状态</option><option value="1" ${state.status === '1' ? 'selected' : ''}>正常</option><option value="0" ${state.status === '0' ? 'selected' : ''}>停用</option></select></div>
        </div>
        ${state.view === 'table' ? `<div class="panel" style="padding:0">${stdTable({
          label: '用户列表', empty: '无可见用户',
          columns: [{ key: 'who', title: '用户' }, { key: 'dept', title: '部门' }, { key: 'post', title: '岗位' }, { key: 'role', title: '角色' }, { key: 'phone', title: '手机号' }, { key: 'status', title: '状态' }, { key: 'created', title: '创建时间' }, { key: 'actions', title: '操作', actions: true }],
          rows: userRows,
        })}
          <div style="padding:0 16px 16px">${pagerHtml(users.length, state.pageNum, state.pageSize)}</div></div>` : boardCols}
      </div>
    </div>`;
    // 绑定
    $$('.dept-node', c).forEach((n) => { n.onclick = () => { state.deptId = n.dataset.dept === '' ? null : Number(n.dataset.dept); state.pageNum = 1; load(); }; });
    $$('[data-view]', c).forEach((b) => { b.onclick = () => { state.view = b.dataset.view; load(); }; });
    $('#kw', c).onkeydown = (e) => { if (e.key === 'Enter') { state.keyword = e.target.value; state.pageNum = 1; load(); } };
    $('#st', c).onchange = (e) => { state.status = e.target.value; state.pageNum = 1; load(); };
    const add = $('#addUser', c); if (add) add.onclick = () => userForm(opts, null, load);
    $$('[data-edit]', c).forEach((b) => { b.onclick = () => userForm(opts, users.find((u) => u.id === Number(b.dataset.edit)), load); });
    $$('[data-reset]', c).forEach((b) => { b.onclick = () => resetPwdForm(users.find((u) => u.id === Number(b.dataset.reset)), opts.initPassword); });
    $$('[data-del]', c).forEach((b) => { b.onclick = async () => { const u = users.find((x) => x.id === Number(b.dataset.del)); if (await confirm({ title: '删除用户', message: `确认删除用户「${u.nickname}」吗？删除后该账号将无法登录。`, confirmText: '删除', danger: true })) { try { await api('/users/' + u.id, { method: 'DELETE' }); toast('用户已删除'); load(); } catch (e) { toastError(e); } } }; });
  }
  await load();
}
function renderUserBoard(users) {
  const groups = new Map();
  users.forEach((u) => { const k = u.deptName || '未分配部门'; groups.set(k, [...(groups.get(k) || []), u]); });
  return `<div class="board">${[...groups.entries()].map(([title, items]) => `<div class="board-col"><div class="board-col-head"><span>${esc(title)}</span><span class="faint">${items.length}</span></div>${items.map((u) => `<div class="board-card"><div class="name">${esc(u.nickname)}</div><div class="sub">@${esc(u.username)} · ${esc(u.postName || '未设岗位')}</div>${u.roleName ? `<span class="tag info">${esc(u.roleName)}</span>` : ''} ${statusTag(u.status)}</div>`).join('')}</div>`).join('')}</div>`;
}
function userForm(opts, user, reload) {
  const isEdit = !!user;
  const roleOpts = opts.roles.map((r) => `<option value="${r.id}" ${user && user.roleName === r.name ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
  const postOpts = opts.posts.map((p) => `<option value="${p.id}" ${user && user.postName === p.name ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  const deptOpts = opts.depts.map((d) => `<option value="${d.id}" ${user && user.deptId === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
  openDialog({
    title: isEdit ? '编辑用户' : '新增用户',
    body: `
      <div class="form-field"><label>登录账号 <span class="req">*</span></label><input class="input" name="username" value="${esc(user?.username || '')}" ${isEdit ? 'disabled' : ''} /><div class="err" data-err="username"></div></div>
      <div class="form-field"><label>用户姓名 <span class="req">*</span></label><input class="input" name="nickname" value="${esc(user?.nickname || '')}" /><div class="err" data-err="nickname"></div></div>
      ${isEdit ? '' : `<div class="form-field span"><label>初始密码 <span class="req">*</span></label><input class="input" name="password" value="${esc(opts.initPassword)}" /><div class="hint">默认取自系统参数中的用户初始密码</div><div class="err" data-err="password"></div></div>`}
      <div class="form-field"><label>手机号码</label><input class="input" name="phone" value="${esc(user?.phone || '')}" /><div class="err" data-err="phone"></div></div>
      <div class="form-field"><label>电子邮箱</label><input class="input" name="email" value="${esc(user?.email || '')}" /><div class="err" data-err="email"></div></div>
      <div class="form-field"><label>所属部门 <span class="req">*</span></label><select class="select" name="deptId"><option value="">请选择</option>${deptOpts}</select><div class="err" data-err="deptId"></div></div>
      <div class="form-field"><label>岗位</label><select class="select" name="postId"><option value="">选填</option>${postOpts}</select></div>
      <div class="form-field"><label>角色 <span class="req">*</span></label><select class="select" name="roleId"><option value="">请选择</option>${roleOpts}</select><div class="err" data-err="roleId"></div></div>
      <div class="form-field"><label>账号状态</label><select class="select" name="status"><option value="1" ${!user || user.status === 1 ? 'selected' : ''}>正常，允许登录</option><option value="0" ${user && user.status === 0 ? 'selected' : ''}>停用，禁止登录</option></select></div>`,
    onSubmit: async () => {
      const f = readForm(['username', 'nickname', 'password', 'phone', 'email', 'deptId', 'postId', 'roleId', 'status']);
      ['username', 'nickname', 'password', 'phone', 'email', 'deptId', 'roleId'].forEach((n) => fieldErr(n, ''));
      const errs = {};
      if (!isEdit && !f.username.trim()) errs.username = '请输入登录账号';
      if (!f.nickname.trim()) errs.nickname = '请输入用户姓名';
      if (!isEdit && String(f.password).length < 6) errs.password = '密码至少 6 位';
      if (!f.deptId) errs.deptId = '请选择所属部门';
      if (!f.roleId) errs.roleId = '请选择角色';
      if (Object.keys(errs).length) { Object.entries(errs).forEach(([k, v]) => fieldErr(k, v)); return false; }
      const payload = { nickname: f.nickname.trim(), phone: f.phone, email: f.email, deptId: Number(f.deptId), postId: f.postId ? Number(f.postId) : null, roleId: f.roleId ? Number(f.roleId) : null, status: Number(f.status) };
      if (isEdit) { await api('/users/' + user.id, { method: 'PUT', body: JSON.stringify(payload) }); toast('用户信息已更新'); }
      else { await api('/users', { method: 'POST', body: JSON.stringify({ ...payload, username: f.username.trim(), password: f.password }) }); toast('用户已新增'); }
      reload();
    },
  });
}
function resetPwdForm(user, initPassword) {
  openDialog({
    title: '重置密码', sub: `${user.nickname}（@${user.username}）`, width: 440, submitText: '确认重置',
    body: `<div class="form-field span"><label>新密码 <span class="req">*</span></label><input class="input" name="password" value="${esc(initPassword)}" /><div class="hint">默认取自用户初始密码，请通知用户登录后修改</div><div class="err" data-err="password"></div></div>`,
    onSubmit: async () => {
      const pwd = fieldVal('password');
      if (String(pwd).length < 6) { fieldErr('password', '密码至少 6 位'); return false; }
      await api(`/users/${user.id}/password`, { method: 'PUT', body: JSON.stringify({ password: pwd }) });
      toast(`已重置「${user.nickname}」的密码`);
    },
  });
}

/* ═══════════ 角色管理 ═══════════ */
async function pageRoles(c) {
  async function load() {
    const { roles } = await api('/roles');
    const { menus } = await api('/menus').catch(() => ({ menus: [] }));
    c.innerHTML = pageHead('角色管理', '配置角色权限字符与数据范围；内置角色不可修改删除。') + `
    <div class="toolbar">${permBtn('system:role:add', btn('＋ 新增角色', { id: 'addRole' }))}</div>
    <div class="panel" style="padding:0">${stdTable({
      label: '角色列表', empty: '暂无角色',
      columns: [{ key: 'name', title: '角色' }, { key: 'code', title: '权限字符' }, { key: 'scope', title: '数据范围' }, { key: 'users', title: '用户数' }, { key: 'builtin', title: '内置' }, { key: 'status', title: '状态' }, { key: 'actions', title: '操作', actions: true }],
      rows: roles.map((r) => ({
        name: `<span class="cell-title">${esc(r.name)}</span>`,
        code: `<code>${esc(r.code)}</code>`,
        scope: `<span class="tag">${SCOPE_LABEL[r.dataScope] || r.dataScope}</span>`,
        users: `<span class="tnum">${r.userCount}</span>`,
        builtin: r.builtin ? '<span class="tag cat-1">内置</span>' : '—',
        status: statusTag(r.status),
        actions: `<div class="row-actions">
          ${permBtn('system:role:edit', iconBtn('✎', { title: '编辑', data: { edit: r.id } }))}
          ${permBtn('system:role:remove', iconBtn('🗑', { tone: 'danger', title: '删除', data: { del: r.id } }))}
        </div>`,
      })),
    })}</div>`;
    const add = $('#addRole', c); if (add) add.onclick = () => roleForm(null, menus, load);
    $$('[data-edit]', c).forEach((b) => { b.onclick = () => roleForm(roles.find((r) => r.id === Number(b.dataset.edit)), menus, load); });
    $$('[data-del]', c).forEach((b) => { b.onclick = async () => { const r = roles.find((x) => x.id === Number(b.dataset.del)); if (await confirm({ title: '删除角色', message: `确认删除角色「${r.name}」吗？`, confirmText: '删除', danger: true })) { try { await api('/roles/' + r.id, { method: 'DELETE' }); toast('角色已删除'); load(); } catch (e) { toastError(e); } } }; });
  }
  await load();
}
function roleForm(role, menus, reload) {
  const isEdit = !!role;
  const menuChecks = menus.filter((m) => m.menuType !== 'btn').map((m) => `<label style="display:flex;gap:6px;align-items:center;font-size:13px;padding:3px 0"><input type="checkbox" name="menu_${m.id}" ${role && role.menuIds?.includes(m.id) ? 'checked' : ''} /> ${esc(m.name)}</label>`).join('');
  openDialog({
    title: isEdit ? '编辑角色' : '新增角色',
    body: `
      <div class="form-field"><label>角色名称 <span class="req">*</span></label><input class="input" name="name" value="${esc(role?.name || '')}" /><div class="err" data-err="name"></div></div>
      <div class="form-field"><label>权限字符 <span class="req">*</span></label><input class="input" name="code" value="${esc(role?.code || '')}" /><div class="err" data-err="code"></div></div>
      <div class="form-field"><label>数据范围 <span class="req">*</span></label><select class="select" name="dataScope">${Object.entries(SCOPE_LABEL).map(([v, l]) => `<option value="${v}" ${role?.dataScope === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="form-field"><label>状态</label><select class="select" name="status"><option value="1" ${!role || role.status === 1 ? 'selected' : ''}>正常</option><option value="0" ${role?.status === 0 ? 'selected' : ''}>停用</option></select></div>
      <div class="form-field span"><label>菜单权限</label><div style="max-height:180px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:10px">${menuChecks}</div></div>`,
    onSubmit: async () => {
      const f = readForm(['name', 'code', 'dataScope', 'status']);
      if (!f.name.trim()) { fieldErr('name', '请输入角色名称'); return false; }
      if (!f.code.trim()) { fieldErr('code', '请输入权限字符'); return false; }
      const menuIds = menus.filter((m) => $(`[name="menu_${m.id}"]`)?.checked).map((m) => m.id);
      const payload = { name: f.name.trim(), code: f.code.trim(), dataScope: f.dataScope, status: Number(f.status), menuIds };
      if (isEdit) await api('/roles/' + role.id, { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/roles', { method: 'POST', body: JSON.stringify(payload) });
      toast(isEdit ? '角色已更新' : '角色已新增'); reload();
    },
  });
}

/* ═══════════ 部门管理 ═══════════ */
async function pageDepts(c) {
  async function load() {
    const { depts } = await api('/depts');
    const tree = (parentId, depth) => depts.filter((d) => d.parentId === parentId).sort((a, b) => a.sort - b.sort).map((d) =>
      `<div class="dept-node" style="cursor:default"><span>${depth ? '└ ' : ''}<b>${esc(d.name)}</b> <span class="faint">负责人 ${esc(d.leader || '—')} · ${d.status === 1 ? '正常' : '停用'}</span></span><span class="spacer"></span>
        ${permBtn('system:dept:edit', iconBtn('✎', { title: '编辑', data: { edit: d.id } }))}
        ${permBtn('system:dept:add', iconBtn('＋', { title: '新增下级', data: { addchild: d.id } }))}
        ${permBtn('system:dept:remove', iconBtn('🗑', { tone: 'danger', title: '删除', data: { del: d.id } }))}
      </div>${depts.some((x) => x.parentId === d.id) ? `<div class="dept-children">${tree(d.id, depth + 1)}</div>` : ''}`).join('');
    c.innerHTML = pageHead('部门管理', '组织树（ancestors 链支撑「本部门及以下」数据范围）。') + `
    <div class="toolbar">${permBtn('system:dept:add', btn('＋ 新增部门', { id: 'addDept' }))}</div>
    <div class="panel">${tree(0, 0)}</div>`;
    const add = $('#addDept', c); if (add) add.onclick = () => deptForm(depts, null, 0, load);
    $$('[data-addchild]', c).forEach((b) => { b.onclick = () => deptForm(depts, null, Number(b.dataset.addchild), load); });
    $$('[data-edit]', c).forEach((b) => { b.onclick = () => deptForm(depts, depts.find((d) => d.id === Number(b.dataset.edit)), null, load); });
    $$('[data-del]', c).forEach((b) => { b.onclick = async () => { const d = depts.find((x) => x.id === Number(b.dataset.del)); if (await confirm({ title: '删除部门', message: `确认删除部门「${d.name}」吗？`, confirmText: '删除', danger: true })) { try { await api('/depts/' + d.id, { method: 'DELETE' }); toast('部门已删除'); load(); } catch (e) { toastError(e); } } }; });
  }
  await load();
}
function deptForm(depts, dept, parentId, reload) {
  const isEdit = !!dept;
  const parentOpts = depts.map((d) => `<option value="${d.id}" ${(isEdit ? dept.parentId : parentId) === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
  openDialog({
    title: isEdit ? '编辑部门' : '新增部门',
    body: `
      <div class="form-field"><label>部门名称 <span class="req">*</span></label><input class="input" name="name" value="${esc(dept?.name || '')}" /><div class="err" data-err="name"></div></div>
      <div class="form-field"><label>上级部门</label><select class="select" name="parentId"><option value="0">顶级部门</option>${parentOpts}</select></div>
      <div class="form-field"><label>负责人</label><input class="input" name="leader" value="${esc(dept?.leader || '')}" /></div>
      <div class="form-field"><label>排序</label><input class="input" name="sort" type="number" value="${dept?.sort ?? depts.length + 1}" /></div>
      <div class="form-field"><label>状态</label><select class="select" name="status"><option value="1" ${!dept || dept.status === 1 ? 'selected' : ''}>正常</option><option value="0" ${dept?.status === 0 ? 'selected' : ''}>停用</option></select></div>`,
    onSubmit: async () => {
      const f = readForm(['name', 'parentId', 'leader', 'sort', 'status']);
      if (!f.name.trim()) { fieldErr('name', '请输入部门名称'); return false; }
      const payload = { name: f.name.trim(), parentId: Number(f.parentId), leader: f.leader, sort: Number(f.sort), status: Number(f.status) };
      if (isEdit) await api('/depts/' + dept.id, { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/depts', { method: 'POST', body: JSON.stringify(payload) });
      toast(isEdit ? '部门已更新' : '部门已新增'); reload();
    },
  });
}

/* ═══════════ 岗位管理 ═══════════ */
async function pagePosts(c) {
  async function load() {
    const { posts } = await api('/posts');
    c.innerHTML = pageHead('岗位管理', '维护岗位编码与名称。') + `
    <div class="toolbar">${permBtn('system:post:add', btn('＋ 新增岗位', { id: 'addPost' }))}</div>
    <div class="panel" style="padding:0">${stdTable({
      label: '岗位列表', empty: '暂无岗位',
      columns: [{ key: 'code', title: '岗位编码' }, { key: 'name', title: '岗位名称' }, { key: 'sort', title: '排序' }, { key: 'status', title: '状态' }, { key: 'actions', title: '操作', actions: true }],
      rows: posts.map((p) => ({
        code: `<code>${esc(p.code)}</code>`,
        name: `<span class="cell-title">${esc(p.name)}</span>`,
        sort: `<span class="tnum">${p.sort}</span>`,
        status: statusTag(p.status),
        actions: `<div class="row-actions">${permBtn('system:post:edit', iconBtn('✎', { title: '编辑', data: { edit: p.id } }))}${permBtn('system:post:remove', iconBtn('🗑', { tone: 'danger', title: '删除', data: { del: p.id } }))}</div>`,
      })),
    })}</div>`;
    const add = $('#addPost', c); if (add) add.onclick = () => postForm(null, load);
    $$('[data-edit]', c).forEach((b) => { b.onclick = () => postForm(posts.find((p) => p.id === Number(b.dataset.edit)), load); });
    $$('[data-del]', c).forEach((b) => { b.onclick = async () => { const p = posts.find((x) => x.id === Number(b.dataset.del)); if (await confirm({ title: '删除岗位', message: `确认删除岗位「${p.name}」吗？`, confirmText: '删除', danger: true })) { try { await api('/posts/' + p.id, { method: 'DELETE' }); toast('岗位已删除'); load(); } catch (e) { toastError(e); } } }; });
  }
  await load();
}
function postForm(post, reload) {
  const isEdit = !!post;
  openDialog({
    title: isEdit ? '编辑岗位' : '新增岗位',
    body: `
      <div class="form-field"><label>岗位名称 <span class="req">*</span></label><input class="input" name="name" value="${esc(post?.name || '')}" /><div class="err" data-err="name"></div></div>
      <div class="form-field"><label>岗位编码 <span class="req">*</span></label><input class="input" name="code" value="${esc(post?.code || '')}" /><div class="err" data-err="code"></div></div>
      <div class="form-field"><label>排序</label><input class="input" name="sort" type="number" value="${post?.sort ?? 1}" /></div>
      <div class="form-field"><label>状态</label><select class="select" name="status"><option value="1" ${!post || post.status === 1 ? 'selected' : ''}>正常</option><option value="0" ${post?.status === 0 ? 'selected' : ''}>停用</option></select></div>`,
    onSubmit: async () => {
      const f = readForm(['name', 'code', 'sort', 'status']);
      if (!f.name.trim()) { fieldErr('name', '请输入岗位名称'); return false; }
      if (!f.code.trim()) { fieldErr('code', '请输入岗位编码'); return false; }
      const payload = { name: f.name.trim(), code: f.code.trim(), sort: Number(f.sort), status: Number(f.status) };
      if (isEdit) await api('/posts/' + post.id, { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/posts', { method: 'POST', body: JSON.stringify(payload) });
      toast(isEdit ? '岗位已更新' : '岗位已新增'); reload();
    },
  });
}

/* ═══════════ 菜单管理 ═══════════ */
async function pageMenus(c) {
  async function load() {
    const { menus } = await api('/menus');
    const node = (n) => `<div class="dept-node" style="cursor:default"><span><b>${esc(n.name)}</b> <span class="tag ${n.menuType === 'dir' ? 'cat-2' : n.menuType === 'menu' ? 'cat-5' : 'cat-3'}">${MENU_TYPE_LABEL[n.menuType]}</span> ${n.permission ? `<code>${esc(n.permission)}</code>` : ''}</span><span class="spacer"></span>
      ${permBtn('system:menu:edit', iconBtn('✎', { title: '编辑', data: { edit: n.id } }))}${permBtn('system:menu:remove', iconBtn('🗑', { tone: 'danger', title: '删除', data: { del: n.id } }))}</div>
      ${(n.children || []).length ? `<div class="dept-children">${n.children.map(node).join('')}</div>` : ''}`;
    const flat = [];
    const walk = (ns) => ns.forEach((n) => { flat.push(n); if (n.children) walk(n.children); });
    walk(menus);
    c.innerHTML = pageHead('菜单管理', '目录/菜单/按钮三级，权限码驱动按钮显隐。') + `
    <div class="toolbar">${permBtn('system:menu:add', btn('＋ 新增菜单', { id: 'addMenu' }))}</div>
    <div class="panel">${menus.map(node).join('')}</div>`;
    const add = $('#addMenu', c); if (add) add.onclick = () => menuForm(flat, null, load);
    $$('[data-edit]', c).forEach((b) => { b.onclick = () => menuForm(flat, flat.find((m) => m.id === Number(b.dataset.edit)), load); });
    $$('[data-del]', c).forEach((b) => { b.onclick = async () => { const m = flat.find((x) => x.id === Number(b.dataset.del)); if (await confirm({ title: '删除菜单', message: `确认删除菜单「${m.name}」吗？`, confirmText: '删除', danger: true })) { try { await api('/menus/' + m.id, { method: 'DELETE' }); toast('菜单已删除'); load(); } catch (e) { toastError(e); } } }; });
  }
  await load();
}
function menuForm(flat, menu, reload) {
  const isEdit = !!menu;
  const parentOpts = flat.filter((m) => m.menuType !== 'btn').map((m) => `<option value="${m.id}" ${menu?.parentId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
  openDialog({
    title: isEdit ? '编辑菜单' : '新增菜单',
    body: `
      <div class="form-field"><label>菜单名称 <span class="req">*</span></label><input class="input" name="name" value="${esc(menu?.name || '')}" /><div class="err" data-err="name"></div></div>
      <div class="form-field"><label>菜单类型 <span class="req">*</span></label><select class="select" name="menuType">${Object.entries(MENU_TYPE_LABEL).map(([v, l]) => `<option value="${v}" ${menu?.menuType === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="form-field"><label>上级菜单</label><select class="select" name="parentId"><option value="0">顶级</option>${parentOpts}</select></div>
      <div class="form-field"><label>权限码</label><input class="input" name="permission" value="${esc(menu?.permission || '')}" placeholder="如 system:user:list" /></div>
      <div class="form-field"><label>路由路径</label><input class="input" name="path" value="${esc(menu?.path || '')}" /></div>
      <div class="form-field"><label>排序</label><input class="input" name="sort" type="number" value="${menu?.sort ?? 1}" /></div>
      <div class="form-field"><label>状态</label><select class="select" name="status"><option value="1" ${!menu || menu.status === 1 ? 'selected' : ''}>正常</option><option value="0" ${menu?.status === 0 ? 'selected' : ''}>停用</option></select></div>`,
    onSubmit: async () => {
      const f = readForm(['name', 'menuType', 'parentId', 'permission', 'path', 'sort', 'status']);
      if (!f.name.trim()) { fieldErr('name', '请输入菜单名称'); return false; }
      const payload = { name: f.name.trim(), menuType: f.menuType, parentId: Number(f.parentId), permission: f.permission, path: f.path, sort: Number(f.sort), status: Number(f.status) };
      if (isEdit) await api('/menus/' + menu.id, { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/menus', { method: 'POST', body: JSON.stringify(payload) });
      toast(isEdit ? '菜单已更新' : '菜单已新增'); reload();
    },
  });
}

/* ═══════════ 字典管理 ═══════════ */
const TONE_COLOR = { info: '#236de9', purple: '#5b4597', neutral: '#99a2a5', ok: '#58a021', danger: '#e0443b' };
function dictSwatches(data) {
  if (!data.length) return '<span class="faint">暂无数据</span>';
  return data.map((d) => {
    const color = TONE_COLOR[d.tone] || '#ccc';
    const def = d.isDefault ? ' · 默认' : '';
    return '<span class="tag" style="background:' + color + '22;color:' + color + ';margin:0 8px 8px 0">'
      + '<span style="width:10px;height:10px;border-radius:3px;background:' + color + ';display:inline-block;margin-right:6px"></span>'
      + esc(d.label) + '＝' + esc(d.value) + def + '</span>';
  }).join('');
}
async function pageDict(c) {
  let curType = null;
  async function load() {
    const { types } = await api('/dict/types');
    if (!curType && types.length) curType = types[0].type;
    const { data } = curType ? await api('/dict/data?type=' + encodeURIComponent(curType)) : { data: [] };
    c.innerHTML = pageHead('字典管理', '字典类型与数据（色板）。') + `
    <div class="gen-layout">
      <div class="panel"><div class="panel-title">字典类型 ${permBtn('system:dict:add', iconBtn('＋', { id: 'addType', title: '新增类型' }))}</div>
        ${types.map((t) => `<div class="db-list-item ${t.type === curType ? 'active' : ''}" data-type="${esc(t.type)}"><div class="tn">${esc(t.name)}</div><div class="tc">${esc(t.type)}</div></div>`).join('')}</div>
      <div class="panel"><div class="panel-title">${esc(types.find((t) => t.type === curType)?.name || '字典数据')} ${permBtn('system:dict:add', btn('＋ 新增数据', { id: 'addData', size: 'sm' }))}</div>
        <div style="margin-bottom:16px">${dictSwatches(data)}</div>
        ${stdTable({
          label: '字典数据', empty: '暂无数据', minWidth: 520,
          columns: [{ key: 'label', title: '标签' }, { key: 'value', title: '键值' }, { key: 'sort', title: '排序' }, { key: 'status', title: '状态' }, { key: 'actions', title: '操作', actions: true }],
          rows: data.map((d) => ({
            label: `<span class="cell-title">${esc(d.label)}</span>`,
            value: `<code>${esc(d.value)}</code>`,
            sort: `<span class="tnum">${d.sort}</span>`,
            status: statusTag(d.status),
            actions: permBtn('system:dict:remove', iconBtn('🗑', { tone: 'danger', title: '删除', data: { deldata: d.id } })),
          })),
        })}
        ${permBtn('system:dict:remove', btn('删除当前字典类型', { variant: 'text', tone: 'danger', size: 'sm', id: 'delType' }))}
      </div>
    </div>`;
    $$('[data-type]', c).forEach((n) => { n.onclick = () => { curType = n.dataset.type; load(); }; });
    const at = $('#addType', c); if (at) at.onclick = () => dictTypeForm(load);
    const ad = $('#addData', c); if (ad) ad.onclick = () => dictDataForm(curType, load);
    const dt = $('#delType', c); if (dt) dt.onclick = async () => { const t = types.find((x) => x.type === curType); if (await confirm({ title: '删除字典类型', message: `确认删除「${t.name}」及其全部数据吗？`, confirmText: '删除', danger: true })) { try { await api('/dict/types/' + t.id, { method: 'DELETE' }); curType = null; toast('字典类型已删除'); load(); } catch (e) { toastError(e); } } };
    $$('[data-deldata]', c).forEach((b) => { b.onclick = async () => { if (await confirm({ title: '删除字典数据', message: '确认删除该条字典数据吗？', confirmText: '删除', danger: true })) { try { await api('/dict/data/' + b.dataset.deldata, { method: 'DELETE' }); toast('字典数据已删除'); load(); } catch (e) { toastError(e); } } }; });
  }
  await load();
}
function dictTypeForm(reload) {
  openDialog({
    title: '新增字典类型',
    body: `<div class="form-field"><label>字典名称 <span class="req">*</span></label><input class="input" name="name" /><div class="err" data-err="name"></div></div>
      <div class="form-field"><label>字典类型 <span class="req">*</span></label><input class="input" name="type" placeholder="如 sys_user_sex" /><div class="err" data-err="type"></div></div>`,
    onSubmit: async () => {
      const f = readForm(['name', 'type']);
      if (!f.name.trim()) { fieldErr('name', '请输入字典名称'); return false; }
      if (!f.type.trim()) { fieldErr('type', '请输入字典类型'); return false; }
      await api('/dict/types', { method: 'POST', body: JSON.stringify({ name: f.name.trim(), type: f.type.trim() }) });
      toast('字典类型已新增'); reload();
    },
  });
}
function dictDataForm(type, reload) {
  openDialog({
    title: '新增字典数据',
    body: `<div class="form-field"><label>数据标签 <span class="req">*</span></label><input class="input" name="label" /><div class="err" data-err="label"></div></div>
      <div class="form-field"><label>数据键值 <span class="req">*</span></label><input class="input" name="value" /><div class="err" data-err="value"></div></div>
      <div class="form-field"><label>色调</label><select class="select" name="tone">${Object.keys(TONE_COLOR).map((t) => `<option value="${t}">${t}</option>`).join('')}</select></div>
      <div class="form-field"><label>排序</label><input class="input" name="sort" type="number" value="1" /></div>`,
    onSubmit: async () => {
      const f = readForm(['label', 'value', 'tone', 'sort']);
      if (!f.label.trim()) { fieldErr('label', '请输入数据标签'); return false; }
      if (!f.value.trim()) { fieldErr('value', '请输入数据键值'); return false; }
      await api('/dict/data', { method: 'POST', body: JSON.stringify({ type, label: f.label.trim(), value: f.value.trim(), tone: f.tone, sort: Number(f.sort) }) });
      toast('字典数据已新增'); reload();
    },
  });
}

/* ═══════════ 参数配置 ═══════════ */
async function pageConfigs(c) {
  async function load() {
    const { configs } = await api('/configs');
    c.innerHTML = pageHead('参数配置', '系统参数键值；内置参数不可删除。') + `
    <div class="toolbar">${permBtn('system:config:add', btn('＋ 新增参数', { id: 'addCfg' }))}</div>
    <div class="panel" style="padding:0">${stdTable({
      label: '参数列表', empty: '暂无参数',
      columns: [{ key: 'name', title: '参数名称' }, { key: 'key', title: '键名' }, { key: 'value', title: '键值' }, { key: 'builtin', title: '内置' }, { key: 'actions', title: '操作', actions: true }],
      rows: configs.map((x) => ({
        name: `<span class="cell-title">${esc(x.name)}</span>`,
        key: `<code>${esc(x.key)}</code>`,
        value: esc(x.value),
        builtin: x.builtin ? '<span class="tag cat-1">内置</span>' : '—',
        actions: `<div class="row-actions">${permBtn('system:config:edit', iconBtn('✎', { title: '编辑', data: { edit: x.id } }))}${permBtn('system:config:remove', iconBtn('🗑', { tone: 'danger', title: '删除', data: { del: x.id } }))}</div>`,
      })),
    })}</div>`;
    const add = $('#addCfg', c); if (add) add.onclick = () => configForm(null, load);
    $$('[data-edit]', c).forEach((b) => { b.onclick = () => configForm(configs.find((x) => x.id === Number(b.dataset.edit)), load); });
    $$('[data-del]', c).forEach((b) => { b.onclick = async () => { const x = configs.find((y) => y.id === Number(b.dataset.del)); if (await confirm({ title: '删除参数', message: `确认删除参数「${x.name}」吗？`, confirmText: '删除', danger: true })) { try { await api('/configs/' + x.id, { method: 'DELETE' }); toast('参数已删除'); load(); } catch (e) { toastError(e); } } }; });
  }
  await load();
}
function configForm(cfg, reload) {
  const isEdit = !!cfg;
  openDialog({
    title: isEdit ? '编辑参数' : '新增参数',
    body: `
      <div class="form-field span"><label>参数名称 <span class="req">*</span></label><input class="input" name="name" value="${esc(cfg?.name || '')}" /><div class="err" data-err="name"></div></div>
      <div class="form-field"><label>参数键名 <span class="req">*</span></label><input class="input" name="key" value="${esc(cfg?.key || '')}" ${isEdit ? 'disabled' : ''} /><div class="err" data-err="key"></div></div>
      <div class="form-field"><label>参数键值 <span class="req">*</span></label><input class="input" name="value" value="${esc(cfg?.value || '')}" /><div class="err" data-err="value"></div></div>`,
    onSubmit: async () => {
      const f = readForm(['name', 'key', 'value']);
      if (!f.name.trim()) { fieldErr('name', '请输入参数名称'); return false; }
      if (!isEdit && !f.key.trim()) { fieldErr('key', '请输入参数键名'); return false; }
      if (!f.value.trim()) { fieldErr('value', '请输入参数键值'); return false; }
      if (isEdit) await api('/configs/' + cfg.id, { method: 'PUT', body: JSON.stringify({ name: f.name.trim(), value: f.value }) });
      else await api('/configs', { method: 'POST', body: JSON.stringify({ name: f.name.trim(), key: f.key.trim(), value: f.value }) });
      toast(isEdit ? '参数已更新' : '参数已新增'); reload();
    },
  });
}

/* ═══════════ 操作日志 ═══════════ */
async function pageOperLog(c) {
  const state = { keyword: '', result: '', pageNum: 1, pageSize: 10, range: '24h' };
  async function load() {
    const q = new URLSearchParams({ pageNum: state.pageNum, pageSize: state.pageSize });
    if (state.keyword) q.set('keyword', state.keyword);
    if (state.result !== '') q.set('result', state.result);
    const [page, stats, timeline] = await Promise.all([api('/monitor/oper-logs?' + q), api('/monitor/oper-logs/stats?range=' + state.range), api('/monitor/oper-logs/timeline')]);
    c.innerHTML = pageHead('操作日志', '系统操作审计；按模块泳道聚合，支持筛选/导出/清理。') + `
    <div class="cards">
      <div class="stat accent"><div class="k">总操作</div><div class="v">${stats.total}</div></div>
      <div class="stat ${stats.failed ? 'red' : 'lime'}"><div class="k">失败</div><div class="v">${stats.failed}</div></div>
      <div class="stat lime"><div class="k">成功率</div><div class="v">${stats.successRate}<small>%</small></div></div>
      <div class="stat"><div class="k">平均耗时</div><div class="v">${stats.avgCost}<small>ms</small></div></div>
      <div class="stat"><div class="k">P95 耗时</div><div class="v">${stats.p95Cost}<small>ms</small></div></div>
      <div class="stat"><div class="k">活跃用户</div><div class="v">${stats.activeUsers}</div></div>
    </div>
    <div class="chart-grid">
      <div class="panel"><div class="panel-title">趋势 <span class="spacer"></span><span class="segmented" id="rangeSeg">${['24h', '7d', '30d'].map((r) => `<button data-range="${r}" class="${state.range === r ? 'active' : ''}">${r}</button>`).join('')}</span></div><div id="operTrend"></div></div>
      <div class="panel"><div class="panel-title">当日模块泳道</div><div id="operLane"></div></div>
    </div>
    <div class="panel" style="margin-top:16px">
      <div class="searchbar">
        <div class="field wide"><label>关键词</label><input class="input" id="kw" placeholder="模块 / 操作 / 操作人 / 地址" value="${esc(state.keyword)}" /></div>
        <div class="field"><label>结果</label><select class="select" id="rs"><option value="">全部</option><option value="1" ${state.result === '1' ? 'selected' : ''}>成功</option><option value="0" ${state.result === '0' ? 'selected' : ''}>失败</option></select></div>
        <span class="spacer"></span>
        ${btn('导出 CSV', { variant: 'plain', size: 'sm', id: 'exportBtn' })}
        ${permBtn('monitor:operlog:remove', btn('清空', { variant: 'text', tone: 'danger', size: 'sm', id: 'clearBtn' }))}
      </div>
      ${stdTable({
        label: '操作日志', empty: '无日志', minWidth: 1080,
        columns: [{ key: 'module', title: '模块' }, { key: 'action', title: '操作' }, { key: 'oper', title: '操作人' }, { key: 'request', title: '请求' }, { key: 'ip', title: 'IP' }, { key: 'cost', title: '耗时' }, { key: 'result', title: '结果' }, { key: 'time', title: '时间' }, { key: 'actions', title: '操作', actions: true }],
        rows: page.rows.map((l) => ({
          module: `<span class="tag cat-2">${esc(l.module)}</span>`,
          action: esc(l.action),
          oper: esc(l.operName),
          request: `<span class="muted"><code>${esc(l.requestMethod)}</code> <span class="faint ellipsis" style="display:inline-block;max-width:160px;vertical-align:bottom">${esc(l.requestUrl)}</span></span>`,
          ip: `<span class="tnum muted">${esc(l.ip)}</span>`,
          cost: `<span class="tnum">${l.cost}ms</span>`,
          result: l.result === 1 ? '<span class="tag ok">成功</span>' : `<span class="tag danger" title="${esc(l.errorMsg)}">失败</span>`,
          time: `<span class="tnum soft">${esc(l.operTime)}</span>`,
          actions: permBtn('monitor:operlog:remove', iconBtn('🗑', { tone: 'danger', title: '删除', data: { del: l.id } })),
        })),
      })}
      ${pagerHtml(page.total, page.pageNum, page.pageSize)}
    </div>`;
    renderBars($('#operTrend'), stats.series);
    renderSwimlane($('#operLane'), timeline);
    $$('#rangeSeg button', c).forEach((b) => { b.onclick = () => { state.range = b.dataset.range; load(); }; });
    $('#kw', c).onkeydown = (e) => { if (e.key === 'Enter') { state.keyword = e.target.value; state.pageNum = 1; load(); } };
    $('#rs', c).onchange = (e) => { state.result = e.target.value; state.pageNum = 1; load(); };
    $('#exportBtn', c).onclick = () => { window.open('api/monitor/oper-logs/export?' + q); };
    const clr = $('#clearBtn', c); if (clr) clr.onclick = async () => { if (await confirm({ title: '清空操作日志', message: '确认清空全部操作日志吗？此操作不可恢复。', confirmText: '清空', danger: true })) { try { await api('/monitor/oper-logs', { method: 'DELETE' }); toast('操作日志已清空'); load(); } catch (e) { toastError(e); } } };
    $$('[data-del]', c).forEach((b) => { b.onclick = async () => { try { await api('/monitor/oper-logs/' + b.dataset.del, { method: 'DELETE' }); toast('已删除'); load(); } catch (e) { toastError(e); } }; });
    bindPager(c, state, load);
  }
  await load();
}
function renderSwimlane(el, tl) {
  if (!tl.lanes.length) { el.innerHTML = '<div class="empty">当日暂无操作</div>'; return; }
  const colors = ['var(--cat-2-ink)', 'var(--cat-5-ink)', 'var(--cat-3-ink)', 'var(--cat-1-ink)', 'var(--cat-4-ink)'];
  el.innerHTML = tl.lanes.map((lane, i) => `<div style="margin-bottom:10px"><div style="font-size:12px;font-weight:600;margin-bottom:4px">${esc(lane.module)} <span class="faint">${lane.count}</span></div>
    <div style="position:relative;height:18px;background:var(--groove-bg);border-radius:5px">${lane.blocks.map((b) => `<div title="${b.count} 次（失败 ${b.failed}）" style="position:absolute;left:${(b.startSec / 86400) * 100}%;width:${Math.max(1.5, ((b.endSec - b.startSec) / 86400) * 100)}%;height:100%;background:${colors[i % colors.length]};opacity:.7;border-radius:4px"></div>`).join('')}</div></div>`).join('') +
    '<div class="legend"><span class="faint">00:00</span><span class="spacer"></span><span class="faint">24:00</span></div>';
}

/* ═══════════ 登录日志 ═══════════ */
async function pageLoginLog(c) {
  const state = { keyword: '', status: '', pageNum: 1, pageSize: 10, range: '7d', days: 7 };
  async function load() {
    const q = new URLSearchParams({ pageNum: state.pageNum, pageSize: state.pageSize });
    if (state.keyword) q.set('keyword', state.keyword);
    if (state.status !== '') q.set('status', state.status);
    const [page, stats, heat] = await Promise.all([api('/monitor/login-logs?' + q), api('/monitor/login-logs/stats?range=' + state.range), api('/monitor/login-logs/heatmap?days=' + state.days)]);
    c.innerHTML = pageHead('登录日志', '登录审计；星期×小时热力与失败告警。') + `
    <div class="cards">
      <div class="stat accent"><div class="k">总登录</div><div class="v">${stats.total}</div></div>
      <div class="stat ${stats.failed ? 'red' : 'lime'}"><div class="k">失败</div><div class="v">${stats.failed}</div></div>
      <div class="stat lime"><div class="k">成功率</div><div class="v">${stats.successRate}<small>%</small></div></div>
      <div class="stat"><div class="k">用户数</div><div class="v">${stats.users}</div></div>
      <div class="stat"><div class="k">IP 数</div><div class="v">${stats.ips}</div></div>
    </div>
    <div class="chart-grid">
      <div class="panel"><div class="panel-title">登录趋势</div><div id="loginTrend"></div></div>
      <div class="panel"><div class="panel-title">登录热力（星期 × 小时）</div><div id="loginHeat"></div></div>
    </div>
    ${heat.anomalies.length ? `<div class="panel" style="margin-top:16px;border-color:var(--red)"><div class="panel-title" style="color:var(--red-text)">⚠ 失败告警（阈值 ${heat.threshold}）</div>
      ${heat.anomalies.map((a) => `<div style="font-size:13px;padding:6px 0;border-bottom:1px solid var(--line)"><span class="tag danger">${a.kind === 'ip' ? 'IP' : '账号'}</span> <code>${esc(a.key)}</code> 失败 <b>${a.failed}</b>/${a.total} 次 · 波及 ${a.spread} 账号 · ${esc(a.firstTime)} ~ ${esc(a.lastTime)}</div>`).join('')}</div>` : ''}
    <div class="panel" style="margin-top:16px">
      <div class="searchbar">
        <div class="field wide"><label>关键词</label><input class="input" id="kw" placeholder="账号 / IP / 地点 / 浏览器" value="${esc(state.keyword)}" /></div>
        <div class="field"><label>状态</label><select class="select" id="st"><option value="">全部</option><option value="1" ${state.status === '1' ? 'selected' : ''}>成功</option><option value="0" ${state.status === '0' ? 'selected' : ''}>失败</option></select></div>
        <span class="spacer"></span>${btn('导出 CSV', { variant: 'plain', size: 'sm', id: 'exportBtn' })}
        ${permBtn('monitor:loginlog:remove', btn('清空', { variant: 'text', tone: 'danger', size: 'sm', id: 'clearBtn' }))}
      </div>
      ${stdTable({
        label: '登录日志', empty: '无日志', minWidth: 1080,
        columns: [{ key: 'user', title: '账号' }, { key: 'ip', title: 'IP' }, { key: 'loc', title: '地点' }, { key: 'browser', title: '浏览器' }, { key: 'os', title: '系统' }, { key: 'status', title: '状态' }, { key: 'msg', title: '消息' }, { key: 'time', title: '时间' }, { key: 'actions', title: '操作', actions: true }],
        rows: page.rows.map((l) => ({
          user: `<span class="cell-title">${esc(l.username)}</span>`,
          ip: `<span class="tnum muted">${esc(l.ip)}</span>`,
          loc: `<span class="muted">${esc(l.location)}</span>`,
          browser: `<span class="muted">${esc(l.browser)}</span>`,
          os: `<span class="muted">${esc(l.os)}</span>`,
          status: l.status === 1 ? '<span class="tag ok">成功</span>' : '<span class="tag danger">失败</span>',
          msg: `<span class="muted">${esc(l.msg)}</span>`,
          time: `<span class="tnum soft">${esc(l.loginTime)}</span>`,
          actions: permBtn('monitor:loginlog:remove', iconBtn('🗑', { tone: 'danger', title: '删除', data: { del: l.id } })),
        })),
      })}
      ${pagerHtml(page.total, page.pageNum, page.pageSize)}
    </div>`;
    renderBars($('#loginTrend'), stats.series);
    renderHeatmap($('#loginHeat'), heat);
    $('#kw', c).onkeydown = (e) => { if (e.key === 'Enter') { state.keyword = e.target.value; state.pageNum = 1; load(); } };
    $('#st', c).onchange = (e) => { state.status = e.target.value; state.pageNum = 1; load(); };
    $('#exportBtn', c).onclick = () => { window.open('api/monitor/login-logs/export?' + q); };
    const clr = $('#clearBtn', c); if (clr) clr.onclick = async () => { if (await confirm({ title: '清空登录日志', message: '确认清空全部登录日志吗？', confirmText: '清空', danger: true })) { try { await api('/monitor/login-logs', { method: 'DELETE' }); toast('登录日志已清空'); load(); } catch (e) { toastError(e); } } };
    $$('[data-del]', c).forEach((b) => { b.onclick = async () => { try { await api('/monitor/login-logs/' + b.dataset.del, { method: 'DELETE' }); toast('已删除'); load(); } catch (e) { toastError(e); } }; });
    bindPager(c, state, load);
  }
  await load();
}
function renderHeatmap(el, heat) {
  const DOW = ['日', '一', '二', '三', '四', '五', '六'];
  const max = Math.max(1, ...heat.cells.map((c) => c.total));
  const map = new Map(heat.cells.map((c) => [`${c.dow}-${c.hour}`, c]));
  let html = '<div style="display:grid;grid-template-columns:24px repeat(24,1fr);gap:3px;align-items:center">';
  for (let d = 0; d < 7; d++) {
    html += `<div style="font-size:11px;color:var(--ink-soft)">${DOW[d]}</div>`;
    for (let h = 0; h < 24; h++) {
      const c = map.get(`${d}-${h}`);
      const intensity = c ? c.total / max : 0;
      const bg = c ? (c.failed > 0 ? `rgba(224,68,59,${0.2 + intensity * 0.7})` : `rgba(35,109,233,${0.12 + intensity * 0.7})`) : 'var(--groove-bg)';
      html += `<div class="heat-cell" style="background:${bg}" title="${DOW[d]} ${h}:00 · ${c ? c.total + ' 次（失败 ' + c.failed + '）' : '无'}"></div>`;
    }
  }
  html += '</div><div class="legend"><span><span class="dot" style="background:rgba(35,109,233,.6)"></span>成功</span><span><span class="dot" style="background:rgba(224,68,59,.6)"></span>含失败</span><span class="faint">颜色越深次数越多</span></div>';
  el.innerHTML = html;
}

/* ═══════════ 代码生成器 ═══════════ */
async function pageGenerator(c) {
  const state = { tableId: null, activeFile: null };
  async function load() {
    const [{ tables }, { tables: importable }] = await Promise.all([api('/tool/gen/tables'), api('/tool/gen/importable')]);
    if (!state.tableId && tables.length) state.tableId = tables[0].id;
    let preview = null;
    if (state.tableId) preview = await api('/tool/gen/preview?tableId=' + state.tableId).catch(() => null);
    if (preview && !state.activeFile) state.activeFile = preview.activeFile;
    const activeCode = preview ? (preview.files.find((f) => f.name === state.activeFile) || preview.files[0]).code : '';
    c.innerHTML = pageHead('代码生成', '导入数据库表 → 预览 7 文件模板（entity/mapper/service/controller/api/vue/sql）→ 下载 ZIP。') + `
    <div class="gen-layout">
      <div>
        <div class="panel"><div class="panel-title">已导入表</div>
          ${tables.map((t) => `<div class="db-list-item ${t.id === state.tableId ? 'active' : ''}" data-tid="${t.id}"><div class="tn">${esc(t.tableName)}</div><div class="tc">${esc(t.tableComment)} · ${esc(t.className)}</div></div>`).join('') || '<div class="empty">尚未导入表</div>'}
        </div>
        <div class="panel" style="margin-top:16px"><div class="panel-title">可导入的库表</div>
          ${importable.map((t) => `<div class="db-list-item" style="display:flex;align-items:center"><div style="flex:1"><div class="tn">${esc(t.tableName)}</div><div class="tc">${esc(t.tableComment)}</div></div>${btn('导入', { variant: 'plain', size: 'sm', data: { import: t.tableName } })}</div>`).join('') || '<div class="empty">全部已导入</div>'}
        </div>
      </div>
      <div class="panel">
        ${preview ? `<div class="toolbar"><div class="panel-title" style="margin:0">代码预览</div><span class="spacer"></span>${btn('⬇ 下载 ZIP', { size: 'sm', id: 'dlBtn' })}</div>
          <div class="file-tabs">${preview.files.map((f) => `<button class="file-tab ${f.name === state.activeFile ? 'active' : ''}" data-file="${esc(f.name)}">${esc(f.name)}</button>`).join('')}</div>
          <div class="code-view">${esc(activeCode)}</div>` : '<div class="empty">导入并选择一张表以预览生成的代码</div>'}
      </div>
    </div>`;
    $$('[data-tid]', c).forEach((n) => { n.onclick = () => { state.tableId = Number(n.dataset.tid); state.activeFile = null; load(); }; });
    $$('[data-import]', c).forEach((b) => { b.onclick = async () => { try { const r = await api('/tool/gen/import', { method: 'POST', body: JSON.stringify({ tableNames: [b.dataset.import] }) }); state.tableId = r.ids[0]; state.activeFile = null; toast(`已导入 ${r.imported} 张表`); load(); } catch (e) { toastError(e); } }; });
    $$('[data-file]', c).forEach((b) => { b.onclick = () => { state.activeFile = b.dataset.file; load(); }; });
    const dl = $('#dlBtn', c); if (dl) dl.onclick = () => { window.open('api/tool/gen/download?tableId=' + state.tableId); };
  }
  await load();
}

/* ── 页面路由表 ── */
const PAGES = {
  '/dashboard': pageDashboard,
  '/system/user': pageUsers,
  '/system/role': pageRoles,
  '/system/dept': pageDepts,
  '/system/post': pagePosts,
  '/system/menu': pageMenus,
  '/system/dict': pageDict,
  '/system/config': pageConfigs,
  '/monitor/oper-log': pageOperLog,
  '/monitor/login-log': pageLoginLog,
  '/tool/generator': pageGenerator,
};

/* 模块边界：向经典入口 app.js / viz.js 暴露全局引擎（与旧经典脚本共享同一批绑定） */
Object.assign(window, { PAGES, renderBars });
