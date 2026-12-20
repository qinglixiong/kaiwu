/* 管理后台演示 · 前端逻辑（零依赖，原生 DOM）。权限完全由后端 D09 内核下发的 nav/perms 驱动。 */
window.addEventListener('error', (e) => {
  const el = document.getElementById('login-error');
  if (el) el.textContent = '页面脚本错误：' + (e.message || '未知错误');
});
(() => {
  const $ = (id) => document.getElementById(id);
  const loginView = $('login-view');
  const appView = $('app-view');
  const apiBase = '/api'; // single 模式；split 模式部署时由服务端配置注入
  let me = null;
  let nav = [];
  let perms = [];
  // iframe 沙箱可能禁用 sessionStorage —— 必须安全降级，否则脚本顶层抛错、所有事件监听都不生效
  let token = null;
  try { token = sessionStorage.getItem('demo_token') || null; } catch { /* 无 storage 时用内存 token */ }
  const saveToken = (t) => { try { if (t) sessionStorage.setItem('demo_token', t); else sessionStorage.removeItem('demo_token'); } catch { /* 忽略 */ } };

  async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (token) headers['authorization'] = `Bearer ${token}`;
    const res = await fetch(apiBase + path, { credentials: 'same-origin', ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('login-error').textContent = '';
    try {
      const res = await api('/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: $('login-user').value, password: $('login-pass').value }),
      });
      token = res.token;
      saveToken(token);
      await enterApp();
    } catch (err) {
      $('login-error').textContent = err.message;
    }
  });

  $('logout').addEventListener('click', async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    token = null;
    saveToken(null);
    me = null; nav = []; perms = [];
    appView.hidden = true; loginView.hidden = false;
  });

  async function enterApp() {
    const [navData, meData] = await Promise.all([api('/nav'), api('/auth/me')]);
    nav = navData.nav; perms = navData.perms; me = meData.user;
    loginView.hidden = true; appView.hidden = false;
    $('who').textContent = `${me.displayName}（${me.role}）`;
    renderNav();
    showPage(nav[0]);
  }

  function renderNav() {
    const container = $('nav');
    container.innerHTML = '';
    for (const item of nav) {
      const b = document.createElement('button');
      b.className = 'nav-item';
      b.textContent = item.label;
      b.dataset.id = item.id;
      b.addEventListener('click', () => showPage(item));
      container.appendChild(b);
    }
  }

  function showPage(item) {
    if (!item) return;
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.id === item.id));
    $('page-title').textContent = item.label;
    const c = $('page-content');
    c.innerHTML = '';

    if (item.id === 'users') {
      const bar = document.createElement('div');
      bar.className = 'toolbar';
      for (const child of item.children) {
        const b = document.createElement('button');
        b.className = 'btn btn-primary';
        b.textContent = child.label;
        b.addEventListener('click', () => alert(`${child.label}（演示：需 ${child.perm} 权限才能看到此按钮）`));
        bar.appendChild(b);
      }
      c.appendChild(bar);
      renderUsers(c);
    } else if (item.id === 'roles') {
      renderRoles(c);
    } else {
      const p = document.createElement('p');
      p.className = 'placeholder';
      p.textContent = `${item.label} · 演示视图（当前角色 ${me.role} 可见）`;
      c.appendChild(p);
    }
  }

  async function renderUsers(c) {
    try {
      const { users } = await api('/users');
      const table = document.createElement('table');
      table.innerHTML = '<thead><tr><th>用户名</th><th>显示名</th><th>角色</th></tr></thead>';
      const tbody = document.createElement('tbody');
      for (const u of users) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td>${u.username}</td><td>${u.displayName}</td><td>${u.role}</td>`;
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      c.appendChild(table);
    } catch (e) { c.appendChild(mkError(e.message)); }
  }

  async function renderRoles(c) {
    try {
      const { roles } = await api('/roles');
      const ul = document.createElement('ul');
      for (const r of roles) {
        const li = document.createElement('li');
        li.textContent = `${r} · 权限点：${perms.join(', ') || '(无)'}`;
        ul.appendChild(li);
      }
      c.appendChild(ul);
    } catch (e) { c.appendChild(mkError(e.message)); }
  }

  function mkError(msg) { const p = document.createElement('p'); p.className = 'error'; p.textContent = msg; return p; }

  // 自动恢复会话
  if (token) api('/auth/me').then(enterApp).catch(() => { saveToken(null); });
})();
