/* scaffold-master 内化演示 · 前端 SPA（零依赖）。菜单/权限/数据范围全部由后端 D09 内核裁决。 */
const $ = (sel) => document.querySelector(sel);
const app = $('#app');
let TOKEN = localStorage.getItem('scaffold_token') || '';
let PERMS = [];
let NAV = [];
let CURRENT = '/dashboard';

async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    ...opts,
    headers: { 'content-type': 'application/json', ...(TOKEN ? { authorization: 'Bearer ' + TOKEN } : {}), ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { TOKEN = ''; localStorage.removeItem('scaffold_token'); renderLogin(); throw new Error(data.error || '未登录'); }
  if (!res.ok) throw new Error(data.error || '请求失败');
  return data;
}
const has = (p) => PERMS.includes(p);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---- 登录 ---- */
function renderLogin(err = '') {
  app.innerHTML = `
  <div class="login-wrap"><div class="login-card">
    <h1>Scaffold 管理后台</h1>
    <div class="sub">Spring Boot + Vue 脚手架 · 开物内化演示（权限/数据范围走 D09 内核）</div>
    <label>用户名</label><input id="u" value="admin" />
    <label>口令</label><input id="p" type="password" value="admin123" />
    <button class="btn-primary" id="loginBtn">登 录</button>
    <div class="login-err">${esc(err)}</div>
    <div class="accounts">演示账号（口令均 admin123）：<br>admin＝超级管理员·全部数据<br>chensy＝系统管理员·本部门及以下<br>wumin＝业务管理员·仅本部门</div>
  </div></div>`;
  $('#loginBtn').onclick = async () => {
    try {
      const r = await api('/auth/login', { method: 'POST', body: JSON.stringify({ username: $('#u').value.trim(), password: $('#p').value }) });
      TOKEN = r.token; localStorage.setItem('scaffold_token', TOKEN); await enter();
    } catch (e) { renderLogin(e.message); }
  };
}

/* ---- 进入主框架 ---- */
async function enter() {
  const nav = await api('/nav'); NAV = nav.nav; PERMS = nav.perms;
  CURRENT = firstMenuPath(NAV) || '/dashboard';
  renderShell(); await renderPage();
}
function firstMenuPath(nodes) {
  for (const n of nodes) { if (n.menuType === 'menu' && n.path) return n.path; if (n.children) { const p = firstMenuPath(n.children); if (p) return p; } }
  return null;
}
function navHtml(nodes) {
  return nodes.map((n) => {
    if (n.menuType === 'dir') return `<div class="nav-group"><div class="nav-dir">${esc(n.name)}</div>${navHtml(n.children || [])}</div>`;
    if (n.menuType === 'menu') return `<button class="nav-item ${n.path === CURRENT ? 'active' : ''}" data-path="${esc(n.path)}">${esc(n.name)}</button>`;
    return '';
  }).join('');
}
function renderShell() {
  app.innerHTML = `
  <div class="shell">
    <aside class="sidebar"><div class="brand">◈ Scaffold</div>${navHtml(NAV)}</aside>
    <div class="main">
      <div class="topbar"><div class="who" id="who"></div><button class="btn-ghost" id="logout">退出登录</button></div>
      <div class="content" id="content"></div>
    </div>
  </div>`;
  app.querySelectorAll('.nav-item').forEach((b) => { b.onclick = async () => { CURRENT = b.dataset.path; renderShell(); await renderPage(); }; });
  $('#logout').onclick = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); TOKEN = ''; localStorage.removeItem('scaffold_token'); renderLogin(); };
  api('/auth/me').then((r) => { $('#who').innerHTML = `当前：<b>${esc(r.user.nickname)}</b>（${esc(r.user.username)}）`; }).catch(() => {});
}

/* ---- 页面路由 ---- */
async function renderPage() {
  const c = $('#content');
  const routes = {
    '/dashboard': pageDashboard, '/system/user': pageUsers, '/system/role': pageRoles,
    '/system/dept': pageDepts, '/system/post': pagePosts, '/system/menu': pageMenus,
    '/system/dict': pageDict, '/system/config': pageConfigs,
    '/monitor/oper-log': pageLog, '/monitor/login-log': pageLog, '/tool/generator': pageGen,
  };
  const fn = routes[CURRENT];
  if (!fn) { c.innerHTML = `<div class="empty">该模块在本批内化范围外（已登记技术债延后）。</div>`; return; }
  c.innerHTML = `<div class="empty">加载中…</div>`;
  try { await fn(c); } catch (e) { c.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

const SCOPE_LABEL = { ALL: '全部数据', DEPT: '本部门', DEPT_AND_CHILD: '本部门及以下', CUSTOM: '自定义部门', SELF: '仅本人' };

async function pageDashboard(c) {
  const d = await api('/dashboard');
  c.innerHTML = `
  <div class="page-title">工作台</div><div class="page-sub">欢迎，${esc(d.nickname)} · ${esc(d.roleName)} · ${esc(d.deptName)}</div>
  <div class="cards">
    <div class="card"><div class="k">数据范围</div><div class="v" style="font-size:18px">${esc(d.dataScope)}</div></div>
    <div class="card"><div class="k">可见用户</div><div class="v">${d.visibleUserCount}<span style="font-size:14px;color:var(--muted)"> / ${d.totalUsers}</span></div></div>
    <div class="card"><div class="k">可见菜单</div><div class="v">${d.menuCount}</div></div>
  </div>
  <div class="panel"><div class="page-sub" style="margin:0">切换账号登录可对比：admin 见全部 3 个用户；chensy（本部门及以下）见 2 个；wumin（本部门）仅见 1 个。数据范围由 D09 内核裁决，后端强制过滤。</div></div>`;
}

async function pageUsers(c) {
  const { users, scope } = await api('/users');
  const scopeText = scope.allScope ? '全部数据' : (scope.deptIds.length ? `部门 [${scope.deptIds.join(', ')}] ＋ 本人` : '仅本人');
  const btns = [has('system:user:add') && '<button class="btn-sm">＋ 新增用户</button>', has('system:user:edit') && '<button class="btn-sm ghost">编辑</button>', has('system:user:remove') && '<button class="btn-sm danger">删除</button>', has('system:user:resetPwd') && '<button class="btn-sm ghost">重置密码</button>'].filter(Boolean).join('');
  c.innerHTML = `
  <div class="page-title">用户管理</div><div class="page-sub">system:user:list · 列表按角色数据范围过滤</div>
  <div class="scope-note">当前数据范围：${esc(scopeText)}（内核 resolveDataScope 裁决）</div>
  <div class="toolbar">${btns || '<span class="page-sub">当前角色无写按钮权限</span>'}</div>
  <div class="panel"><table><thead><tr><th>ID</th><th>账号</th><th>姓名</th><th>部门</th><th>岗位</th><th>角色</th><th>状态</th></tr></thead>
  <tbody>${users.map((u) => `<tr><td>${u.id}</td><td>${esc(u.username)}</td><td>${esc(u.nickname)}</td><td>${esc(u.deptName)}</td><td>${esc(u.postName)}</td><td>${esc(u.roleName)}</td><td>${u.status === 1 ? '<span class="tag ok">正常</span>' : '<span class="tag off">停用</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">无可见用户</td></tr>'}</tbody></table></div>`;
}

async function pageRoles(c) {
  const { roles } = await api('/roles');
  c.innerHTML = `<div class="page-title">角色管理</div><div class="page-sub">system:role:list · 数据范围策略</div>
  <div class="panel"><table><thead><tr><th>ID</th><th>角色</th><th>权限字符</th><th>数据范围</th><th>内置</th><th>状态</th></tr></thead>
  <tbody>${roles.map((r) => `<tr><td>${r.id}</td><td>${esc(r.name)}</td><td><code>${esc(r.code)}</code></td><td><span class="tag">${SCOPE_LABEL[r.dataScope] || r.dataScope}</span></td><td>${r.builtin ? '是' : '否'}</td><td>${r.status === 1 ? '<span class="tag ok">正常</span>' : '<span class="tag off">停用</span>'}</td></tr>`).join('')}</tbody></table></div>`;
}

async function pageDepts(c) {
  const { depts } = await api('/depts');
  const tree = (parentId, depth) => depts.filter((d) => d.parentId === parentId).sort((a, b) => a.sort - b.sort).map((d) =>
    `<div class="tree-node">${'　'.repeat(depth)}${depth ? '└ ' : ''}<b>${esc(d.name)}</b> <span class="page-sub">负责人 ${esc(d.leader || '—')} · ${d.status === 1 ? '正常' : '停用'}</span></div>${tree(d.id, depth + 1)}`).join('');
  c.innerHTML = `<div class="page-title">部门管理</div><div class="page-sub">system:dept:list · 组织树（ancestors 链支撑「本部门及以下」数据范围）</div><div class="panel">${tree(0, 0)}</div>`;
}

async function pagePosts(c) {
  const { posts } = await api('/posts');
  c.innerHTML = `<div class="page-title">岗位管理</div><div class="page-sub">system:post:list</div>
  <div class="panel"><table><thead><tr><th>ID</th><th>岗位编码</th><th>岗位名称</th><th>排序</th><th>状态</th></tr></thead>
  <tbody>${posts.map((p) => `<tr><td>${p.id}</td><td><code>${esc(p.code)}</code></td><td>${esc(p.name)}</td><td>${p.sort}</td><td>${p.status === 1 ? '<span class="tag ok">正常</span>' : '<span class="tag off">停用</span>'}</td></tr>`).join('')}</tbody></table></div>`;
}

async function pageMenus(c) {
  const { menus } = await api('/menus');
  const node = (n) => `<div class="tree-node"><b>${esc(n.name)}</b> <span class="tag">${n.menuType}</span> ${n.permission ? `<code>${esc(n.permission)}</code>` : ''}</div>${(n.children || []).length ? `<div class="tree-children">${n.children.map(node).join('')}</div>` : ''}`;
  c.innerHTML = `<div class="page-title">菜单管理</div><div class="page-sub">system:menu:list · 目录/菜单/按钮三级，权限码驱动按钮显隐</div><div class="panel">${menus.map(node).join('')}</div>`;
}

const TONE = { info: '#7c5cff', purple: '#b06cff', neutral: '#b8b3c4', ok: '#2fbf71', danger: '#ff5c7a' };
async function pageDict(c) {
  const { types } = await api('/dict/types');
  const blocks = await Promise.all(types.map(async (t) => {
    const { data } = await api('/dict/data?type=' + encodeURIComponent(t.type));
    return `<div class="panel" style="margin-bottom:14px"><div class="page-title" style="font-size:15px">${esc(t.name)} <code>${esc(t.type)}</code></div>
      <div style="margin-top:10px">${data.map((d) => `<span class="dict-swatch"><span class="dot" style="background:${TONE[d.tone] || '#ccc'}"></span>${esc(d.label)}＝${esc(d.value)}${d.isDefault ? ' <span class="tag">默认</span>' : ''}</span>`).join('')}</div></div>`;
  }));
  c.innerHTML = `<div class="page-title">字典管理</div><div class="page-sub">system:dict:list · 字典类型与数据（色板）</div>${blocks.join('')}`;
}

async function pageConfigs(c) {
  const { configs } = await api('/configs');
  c.innerHTML = `<div class="page-title">参数配置</div><div class="page-sub">system:config:list</div>
  <div class="panel"><table><thead><tr><th>参数名称</th><th>键名</th><th>键值</th><th>系统内置</th></tr></thead>
  <tbody>${configs.map((x) => `<tr><td>${esc(x.name)}</td><td><code>${esc(x.key)}</code></td><td>${esc(x.value)}</td><td>${x.builtin ? '是' : '否'}</td></tr>`).join('')}</tbody></table></div>`;
}

async function pageLog(c) {
  c.innerHTML = `<div class="page-title">${CURRENT.includes('login') ? '登录日志' : '操作日志'}</div><div class="page-sub">monitor 模块</div><div class="empty">日志查询完整 UI 已登记技术债延后（本批聚焦权限＋数据范围内核与可运行骨架）。</div>`;
}
async function pageGen(c) {
  c.innerHTML = `<div class="page-title">代码生成</div><div class="page-sub">tool:gen:list</div><div class="empty">代码生成器（information_schema→模板→ZIP）已登记技术债延后。</div>`;
}

/* ---- 启动 ---- */
(async () => { if (TOKEN) { try { await enter(); return; } catch {} } renderLogin(); })();