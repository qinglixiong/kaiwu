/* scaffold-master 内化演示 · 前端框架（珍珠玻璃）。菜单/权限/数据范围/校验全由后端 D09 内核裁决。 */
import { btn, uiInput, uiToast, uiDialog, uiTag } from './ui.js';
import { hydrateStandard } from '/framework/a08/hydrate.mjs';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');
let TOKEN = localStorage.getItem('scaffold_token') || '';
let PERMS = [], NAV = [], USER = null, CURRENT = '/dashboard';

const ICONS = { dashboard: '◧', users: '👤', role: '🛡', menu: '☰', dept: '🏢', post: '🪪', dict: '🎨', gear: '⚙', log: '📊', file: '📄', lock: '🔒', tool: '🧰', command: '⌘', viz: '✦' };

async function api(path, opts = {}) {
  const res = await fetch('api' + path, {
    ...opts,
    headers: { 'content-type': 'application/json', ...(TOKEN ? { authorization: 'Bearer ' + TOKEN } : {}), ...(opts.headers || {}) },
  });
  if (res.status === 401) { TOKEN = ''; localStorage.removeItem('scaffold_token'); renderLogin(); throw new Error('未登录或会话失效'); }
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('json')) { if (!res.ok) throw new Error('请求失败'); return res; }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '请求失败');
  return data;
}
const has = (p) => PERMS.includes(p);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ── Toast（标准 Toast 组件，由 A08 水合接管关闭）── */
function toast(msg, type = 'ok') {
  const wrap = document.createElement('div');
  wrap.innerHTML = uiToast(msg, type);
  const el = wrap.firstElementChild;
  $('#toasts').appendChild(el);
  hydrateStandard(el.parentElement);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 300); }, 2600);
}
const toastError = (e, fallback) => toast(e?.message || fallback || '操作失败', 'err');

/* ── 确认对话框（Promise）── */
function confirm({ title, message, confirmText = '确认', danger = false }) {
  return new Promise((resolve) => {
    const m = $('#modal');
    m.innerHTML = uiDialog({ id: 'confirm-dialog', title, sub: message, body: '', submitText: confirmText, cancelText: '取消', danger });
    const close = (v) => { document.removeEventListener('keydown', onKey); m.innerHTML = ''; resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') close(false); };
    document.addEventListener('keydown', onKey);
    $('#dCancel', m).onclick = () => close(false);
    $('#dSubmit', m).onclick = () => close(true);
    m.onclick = (e) => { if (e.target.closest('[aria-label="关闭"]') || e.target.matches('div[aria-hidden="true"]')) close(false); };
    hydrateStandard(m);
  });
}

/* ── 表单对话框 ── */
function openDialog({ title, sub = '', body, submitText = '保存', onSubmit, width }) {
  const m = $('#modal');
  m.innerHTML = uiDialog({ id: 'app-dialog', title, sub, body, submitText });
  const root = $('#app-dialog', m);
  if (width && root) root.style.setProperty('--dialog-max-inline', `min(${Number(width)}px, calc(100vw - 40px))`);
  const close = () => { document.removeEventListener('keydown', onKey); m.innerHTML = ''; };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  $('#dCancel', m).onclick = close;
  m.onclick = (e) => { if (e.target.closest('[aria-label="关闭"]') || e.target.matches('div[aria-hidden="true"]')) close(); };
  $('#dSubmit', m).onclick = async () => {
    const submit = $('#dSubmit', m); submit.disabled = true;
    try { const ok = await onSubmit(); if (ok !== false) close(); }
    catch (e) { toastError(e); }
    finally { submit.disabled = false; }
  };
  hydrateStandard(m);
  return { close, root };
}
const fieldVal = (name) => { const el = $(`[name="${name}"]`); return el ? el.value : ''; };
const fieldErr = (name, msg) => {
  const el = $(`[data-err="${name}"]`); if (el) el.textContent = msg || '';
  const inp = $(`[name="${name}"]`); if (!inp) return;
  inp.classList.toggle('invalid', !!msg);
  const box = inp.closest('.input, .select');
  if (box) { box.setAttribute('data-invalid', msg ? 'true' : 'false'); if (box.classList.contains('select')) box.setAttribute('data-state', msg ? 'invalid' : 'default'); }
};
function readForm(names) { const o = {}; names.forEach((n) => { const el = $(`[name="${n}"]`); o[n] = el ? (el.type === 'checkbox' ? (el.checked ? 1 : 0) : el.value) : ''; }); return o; }

/* ── 登录 ── */
function renderLogin(err = '') {
  app.innerHTML = `<div class="login-wrap"><div class="login-card">
    <h1>Scaffold 管理后台</h1>
    <div class="sub">Spring Boot + Vue 脚手架 · 开物内化版 · 珍珠玻璃</div>
    <div class="login-fields">${uiInput({ label: '用户名', name: 'username', id: 'u', value: 'admin', autocomplete: 'username' })}${uiInput({ label: '口令', name: 'password', id: 'p', type: 'password', value: 'admin123', autocomplete: 'current-password' })}</div>
    <div class="login-actions">${btn('登 录', { id: 'loginBtn' })}</div>
    <div class="login-err">${esc(err)}</div>
    <div class="accounts">演示账号（口令均 admin123）：<br>admin＝超级管理员·全部数据<br>chensy＝系统管理员·本部门及以下<br>wumin＝业务管理员·仅本部门</div>
  </div></div>`;
  const doLogin = async () => {
    try {
      const r = await api('/auth/login', { method: 'POST', body: JSON.stringify({ username: $('#u').value.trim(), password: $('#p').value }) });
      TOKEN = r.token; localStorage.setItem('scaffold_token', TOKEN); await enter();
    } catch (e) { renderLogin(e.message); }
  };
  $('#loginBtn').onclick = doLogin;
  $('#p').onkeydown = (e) => { if (e.key === 'Enter') doLogin(); };
}

/* ── 主框架 ── */
async function enter() {
  const nav = await api('/nav'); NAV = nav.nav; PERMS = nav.perms;
  USER = (await api('/auth/me')).user;
  CURRENT = firstMenuPath(NAV) || '/dashboard';
  renderShell(); await renderPage();
}
function firstMenuPath(nodes) {
  for (const n of nodes) { if (n.menuType === 'menu' && n.path) return n.path; if (n.children) { const p = firstMenuPath(n.children); if (p) return p; } }
  return null;
}
function navHtml(nodes) {
  return nodes.map((n) => {
    if (n.menuType === 'dir') return `<div class="nav-dir">${esc(n.name)}</div>${navHtml(n.children || [])}`;
    if (n.menuType === 'menu') return `<button class="nav-item ${n.path === CURRENT ? 'active' : ''}" data-path="${esc(n.path)}"><span class="ico">${ICONS[n.icon] || '•'}</span>${esc(n.name)}</button>`;
    return '';
  }).join('');
}
function renderShell() {
  app.innerHTML = `<div class="shell">
    <aside class="rail"><div class="brand"><span class="logo">◈</span>Scaffold</div>${navHtml(NAV)}
      <div class="nav-dir">可视化</div><button class="nav-item ${CURRENT === '/viz' ? 'active' : ''}" data-path="/viz"><span class="ico">✦</span>酷炫图谱</button>
    </aside>
    <div class="main">
      <div class="topbar"><span class="crumb" id="crumb"></span><span class="spacer"></span>
        <div class="who"><span class="avatar">${esc((USER?.nickname || '?').slice(0, 1))}</span><span><b>${esc(USER?.nickname || '')}</b> <span class="faint">@${esc(USER?.username || '')}</span></span></div>
        ${btn('退出', { variant: 'plain', size: 'sm', id: 'logout' })}
      </div>
      <div class="content" id="content"></div>
    </div>
  </div>`;
  $$('.nav-item').forEach((b) => { b.onclick = async () => { CURRENT = b.dataset.path; renderShell(); await renderPage(); }; });
  $('#logout').onclick = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); TOKEN = ''; localStorage.removeItem('scaffold_token'); renderLogin(); };
}
async function renderPage() {
  const c = $('#content');
  const title = findMenuName(NAV, CURRENT) || (CURRENT === '/viz' ? '酷炫图谱' : '工作台');
  $('#crumb').textContent = title;
  const fn = CURRENT === '/viz' ? pageViz : PAGES[CURRENT];
  if (!fn) { c.innerHTML = `<div class="empty">该模块尚未实现。</div>`; return; }
  c.innerHTML = `<div class="empty">加载中…</div>`;
  try { await fn(c); } catch (e) { c.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}
function findMenuName(nodes, path) {
  for (const n of nodes) { if (n.path === path) return n.name; if (n.children) { const r = findMenuName(n.children, path); if (r) return r; } }
  return null;
}
const pageHead = (title, desc) => `<div class="page-head"><div class="page-title">${esc(title)}</div><div class="page-desc">${esc(desc)}</div></div>`;
const statusTag = (s) => uiTag(s === 1 ? '正常' : '停用', s === 1 ? 'success' : 'neutral');
const permBtn = (perm, html) => has(perm) ? html : '';

/* 模块边界：暴露页面/可视化脚本共享的宿主 helper（与旧经典脚本等价） */
Object.assign(window, { $, $$, api, has, esc, toast, toastError, confirm, openDialog, fieldVal, fieldErr, readForm, pageHead, statusTag, permBtn });

/* 标准组件水合：页面片段替换后自动把标准 Select/Dialog/Tag/Toast 等交互接上 */
new MutationObserver(() => hydrateStandard(document)).observe(document.body, { childList: true, subtree: true });
hydrateStandard(document);

/* ── 启动 ── */
(async () => { if (TOKEN) { try { await enter(); return; } catch (e) {} } renderLogin(); })();