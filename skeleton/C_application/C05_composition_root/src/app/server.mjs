// C05 应用宿主 · 统一 HTTP 运行时（唯一进程、同源页面 + /api；项目按目录发现、按剖面挂载）
// 零框架、零构建：Node 原生 http + A01 VNode + A08 字符串宿主 + A10 设计令牌 CSS + F04/D09 会话权限。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createJsonFileStore } from '#e04';
import { renderVNodeToString, escapeHtml } from '#a08';
import { h } from '#a01';
import { discoverProjects, applyMount, SECTIONS } from './discover.mjs';
import { createAuth, SESSION_COOKIE, parseCookies } from './auth.mjs';
import { renderShell, icon, SECTION_LABEL } from './shell.mjs';
import { wrapStandaloneResponse } from './switcher.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

export class HostError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function httpError(status, message) {
  return new HostError(status, message);
}

export function resolveProfile(config, projects, profileName, { onlyExisting = false } = {}) {
  if (!profileName || profileName === 'dev') {
    return { profileName: 'dev', title: config.apps?.dev?.title ?? '开发入口', projects: projects.map((p) => ({ ...p, sections: SECTIONS })) };
  }
  const profile = config.apps?.[profileName];
  if (!profile) throw new Error(`未知装配剖面：${profileName}（可用：dev、${Object.keys(config.apps ?? {}).filter((k) => k !== 'dev').join('、')}）`);
  let mount = profile.mount ?? [];
  if (onlyExisting) mount = mount.filter((m) => projects.some((p) => p.id === m.project));
  const mounted = applyMount(projects, mount);
  if (!mounted.length) throw new Error(`剖面 ${profileName} 没有可挂载的项目`);
  return { profileName, title: profile.title ?? profileName, projects: mounted };
}

function buildIconSprite(skeletonDir) {
  const dir = path.join(skeletonDir, 'A_client/A10_design_system/icons/svg');
  if (!fs.existsSync(dir)) return '';
  const parts = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort()) {
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    const inner = raw.replace(/^[\s\S]*?<svg[^>]*>/i, '').replace(/<\/svg>\s*$/i, '').trim();
    const id = file.replace(/\.svg$/, '');
    parts.push(`<symbol id="icon-${id}" viewBox="0 0 24 24">${inner}</symbol>`);
  }
  return parts.join('');
}

function readCss(skeletonDir, projects) {
  const a10 = path.join(skeletonDir, 'A_client/A10_design_system');
  const files = [
    path.join(a10, 'tokens/generated/tokens.css'),
    path.join(a10, 'tokens/generated/themes.css'),
    path.join(here, 'assets/app.css'),
  ];
  let css = '';
  for (const f of files) {
    if (fs.existsSync(f)) css += `\n/* ${path.basename(f)} */\n${fs.readFileSync(f, 'utf8')}\n`;
  }
  css += `\n/* 主题：驾驶舱绿灰（A10 themes/cockpit） */\n:root{color-scheme:light}\n`;
  for (const p of projects) {
    if (p.styleFile && fs.existsSync(p.styleFile)) css += `\n/* project:${p.id} */\n${fs.readFileSync(p.styleFile, 'utf8')}\n`;
  }
  return css;
}

const CLIENT_JS = `// 应用壳最小增强：确认提示 + 筛选下拉自动提交 + 同壳项目切换（内容区热替换，不整页刷新）
document.addEventListener('click', function (e) {
  var el = e.target.closest ? e.target.closest('[data-confirm]') : null;
  if (el && !window.confirm(el.getAttribute('data-confirm'))) { e.preventDefault(); e.stopPropagation(); }
});
document.addEventListener('change', function (e) {
  var el = e.target;
  if (el && el.matches && el.matches('[data-autosubmit]')) { el.form && el.form.submit(); }
});
(function () {
  function swap(url, push) {
    fetch(url, { credentials: 'same-origin', headers: { 'X-Kaiwu-Shell': 'switch' } }).then(function (r) {
      if (!r.ok) throw new Error('status ' + r.status);
      return r.text();
    }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var next = doc.getElementById('app');
      var cur = document.getElementById('app');
      if (!next || !cur) { location.href = url; return; }
      cur.innerHTML = next.innerHTML;
      document.title = doc.title;
      if (doc.documentElement.getAttribute('data-brand')) document.documentElement.setAttribute('data-brand', doc.documentElement.getAttribute('data-brand'));
      if (doc.documentElement.getAttribute('data-shell')) document.documentElement.setAttribute('data-shell', doc.documentElement.getAttribute('data-shell'));
      if (push) history.pushState({ kaiwuShell: 1 }, '', url);
      window.scrollTo(0, 0);
    }).catch(function () { location.href = url; });
  }
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest('a.app-project-chip[data-runtime="host"]') : null;
    if (!a || !a.href) return;
    e.preventDefault();
    swap(a.href, true);
  });
  window.addEventListener('popstate', function () { swap(location.href, false); });
})();
`;

function loginHtml({ csrf, next, error, config, projects }) {
  const brand = config.design?.theme ?? 'cockpit';
  const appTitle = config.name ?? '开物';
  const demo = projects.length ? projects.map((p) => p.title).join(' / ') : '开物';
  const body = h('div', { class: 'app-login-wrap' }, [
    h('div', { class: 'app-login-card' }, [
      h('div', { class: 'app-login-brand' }, [
        h('div', { class: 'app-login-logo' }, icon('layers')),
        h('div', {}, [h('h1', {}, appTitle), h('p', {}, `分层底座 · 统一装配（${demo}）`)]),
      ]),
      error ? h('div', { class: 'hs-alert is-danger' }, [h('div', { class: 'hs-alert-title' }, '登录失败'), h('div', { class: 'hs-alert-desc' }, error)]) : null,
      h('form', { method: 'post', action: '/login', class: 'app-form' }, [
        h('input', { type: 'hidden', name: '_csrf', value: csrf }),
        h('input', { type: 'hidden', name: '_next', value: next || '/' }),
        h('label', { class: 'app-field' }, [h('span', { class: 'app-field-label' }, '账号'), h('input', { class: 'app-input', name: 'username', autocomplete: 'username', required: true, autofocus: true, placeholder: 'admin' })]),
        h('label', { class: 'app-field' }, [h('span', { class: 'app-field-label' }, '密码'), h('input', { class: 'app-input', type: 'password', name: 'password', autocomplete: 'current-password', required: true, placeholder: '••••••••' })]),
        h('button', { type: 'submit', class: 'hs-btn is-primary is-lg app-login-submit' }, '登录'),
      ]),
      h('p', { class: 'app-login-hint' }, '初始管理员：admin / admin123（首次登录后请在 后台管理 › 系统 › 账户与安全 修改密码）'),
    ]),
  ]);
  return `<!doctype html><html lang="zh-CN" data-brand="${escapeHtml(brand)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>登录 · ${escapeHtml(appTitle)}</title><link rel="stylesheet" href="/assets/app.css"></head><body class="app-login-body">${renderVNodeToString(body)}${spriteTagCache}</body></html>`;
}

let spriteTagCache = '';

function documentHtml({ title, config, body, sprite, project = null }) {
  const brand = project?.appearance ?? config.design?.theme ?? 'standard';
  const shellKind = project?.shell ?? config.design?.shell ?? 'console';
  const appTitle = config.name ?? '开物';
  return `<!doctype html><html lang="zh-CN" data-brand="${escapeHtml(brand)}" data-shell="${escapeHtml(shellKind)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · ${escapeHtml(appTitle)}</title><link rel="stylesheet" href="/assets/app.css"></head><body><div class="app-sprite" aria-hidden="true">${sprite}</div><div id="app">${renderVNodeToString(body)}</div><script src="/assets/app.js" defer></script></body></html>`;
}

function redirect(res, location, status = 303) {
  res.writeHead(status, { Location: location });
  res.end();
}
function send(res, status, contentType, body, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'; form-action 'self'",
    ...extraHeaders,
  });
  res.end(body);
}

function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(httpError(413, '请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseForm(req, raw) {
  const ct = String(req.headers['content-type'] ?? '');
  if (ct.includes('application/json')) {
    try { return JSON.parse(raw || '{}'); } catch { throw httpError(400, 'JSON 格式错误'); }
  }
  const out = {};
  for (const [k, v] of new URLSearchParams(raw)) {
    if (k in out) { out[k] = [].concat(out[k], v); } else out[k] = v;
  }
  return out;
}

function withFlash(url, key, message) {
  const u = new URL(url, 'http://local');
  u.searchParams.set(key, message);
  if (key === 'flash') u.searchParams.delete('error');
  if (key === 'error') u.searchParams.delete('flash');
  return `${u.pathname}${u.search}`;
}

function safeNext(value) {
  const s = String(value ?? '/');
  return s.startsWith('/') && !s.startsWith('//') ? s : '/';
}

export async function createAppHost({ rootDir, config, profileName = 'dev', dataDir, projectDataRoot, host = '0.0.0.0', port, onlyExisting = false, quiet = false } = {}) {
  const skeletonDir = path.join(rootDir, 'skeleton');
  const projectsRoot = path.join(rootDir, 'projects');
  const globalDataDir = dataDir || process.env.KAIWU_DATA_DIR || path.join(rootDir, '.local', 'app-data');
  const discovery = discoverProjects(projectsRoot);
  if (discovery.errors.length && !quiet) for (const e of discovery.errors) console.error(`[项目发现] ${e}`);
  const profile = resolveProfile(config, discovery.projects, profileName, { onlyExisting });
  const mounted = profile.projects;
  const mountedById = new Map(mounted.map((p) => [p.id, p]));
  const auth = createAuth({ dataDir: globalDataDir });
  const stores = new Map();
  const servers = new Map();
  const viewCache = new Map();

  for (const project of mounted) {
    const serverPath = project.serverFile;
    let mod = {};
    if (serverPath) {
      try {
        mod = (await import(pathToFileURL(serverPath).href)).default ?? {};
      } catch (e) {
        throw new Error(`项目 ${project.id} 的 server.mjs 加载失败：${e.message}`);
      }
    }
    servers.set(project.id, mod);
    const storeDir = projectDataRoot ? path.join(projectDataRoot, project.id) : project.dataDir;
    stores.set(project.id, createJsonFileStore({ dir: storeDir, seed: mod.seed ?? {} }));
  }

  const sprite = buildIconSprite(skeletonDir);
  spriteTagCache = `<div class="app-sprite" aria-hidden="true">${sprite}</div>`;
  const css = readCss(skeletonDir, mounted);

  async function loadView(page) {
    if (viewCache.has(page.viewFile)) return viewCache.get(page.viewFile);
    const mod = await import(pathToFileURL(page.viewFile).href);
    const fn = mod.default ?? mod.view;
    if (typeof fn !== 'function') throw new Error(`页面未导出默认视图函数：${page.viewFile}`);
    viewCache.set(page.viewFile, fn);
    return fn;
  }

  function baseCtx({ session, project, page, query = {}, extra = [], pathname }) {
    const db = stores.get(project.id);
    const section = page?.section ?? 'business';
    const ctx = {
      project,
      projects: mounted,
      page,
      module: page ? project.modules.find((m) => m.id === page.moduleId) : null,
      section,
      user: session.user,
      role: session.role,
      session,
      db,
      query,
      extra,
      path: pathname,
      auth,
      config,
      profile: profile.profileName,
      can: (act, sec = section) => auth.can(session, sec, act),
      require: (act, sec = section) => {
        if (!auth.can(session, sec, act)) throw httpError(403, '无权执行该操作');
      },
      flash: { message: query.flash ?? '', error: query.error ?? '' },
    };
    return ctx;
  }

  function visibleMounted(session) {
    return mounted.map((p) => {
      const modules = p.modules
        .filter((m) => auth.can(session, m.section, 'view'))
        .map((m) => ({ ...m, pages: m.pages.filter((pg) => !pg.hidden) }))
        .filter((m) => m.pages.length > 0);
      return { ...p, modules, pages: modules.flatMap((m) => m.pages) };
    });
  }

  async function renderPage({ res, session, project, page, query, extra, pathname, flashOverride, status = 200 }) {
    const view = await loadView(page);
    const ctx = baseCtx({ session, project, page, query, extra, pathname });
    if (flashOverride) ctx.flash = flashOverride;
    let content;
    try {
      content = await view(ctx);
    } catch (e) {
      if (e instanceof HostError) {
        send(res, e.status, 'text/html; charset=utf-8', documentHtml({ title: '无权访问', config, project, body: renderShell({ mounted: visibleMounted(session), currentProject: project, currentPage: page, title: '无权访问', session, profileName: profile.profileName, flash: { error: e.message }, content: h('div', { class: 'app-card' }, e.message) }), sprite }));
        return;
      }
      throw e;
    }
    const shellMounted = visibleMounted(session);
    const currentProject = shellMounted.find((p) => p.id === project.id) ?? project;
    const body = renderShell({
      mounted: shellMounted,
      currentProject,
      currentPage: page,
      title: page.title,
      session,
      profileName: profile.profileName,
      flash: ctx.flash,
      content,
    });
    send(res, status, 'text/html; charset=utf-8', documentHtml({ title: page.title, config, body, sprite, project }));
  }

  async function handleAction({ req, res, session, project, page, input, query, pathname, extra }) {
    const actionName = String(input._action ?? '');
    const server = servers.get(project.id);
    const action = server.actions?.[actionName];
    if (typeof action !== 'function') throw httpError(404, `项目 ${project.id} 未登记动作：${actionName}`);
    const ctx = baseCtx({ session, project, page, query, extra, pathname });
    let result;
    try {
      result = await action({ ctx, input, query });
    } catch (e) {
      const status = e instanceof HostError ? e.status : 400;
      if (status === 403) auth.audit({ actor: session.user.username, action: `${project.id}.${actionName}.denied`, detail: e.message, ip: req.socket.remoteAddress ?? '' });
      if (String(req.headers.accept ?? '').includes('application/json')) {
        send(res, status, 'application/json; charset=utf-8', JSON.stringify({ ok: false, error: { code: status, message: e.message } }));
        return;
      }
      redirect(res, withFlash(input._next || pathname, 'error', e.message));
      return;
    }
    if (result && result.redirect) {
      redirect(res, result.redirect);
      return;
    }
    const message = result?.message ?? '已保存';
    if (result?.ok === false) {
      redirect(res, withFlash(input._next || pathname, 'error', result.error ?? '操作失败'));
      return;
    }
    redirect(res, withFlash(input._next || pathname, 'flash', message));
  }

  async function handleApi({ req, res, session, project, actionName, input, query }) {
    const server = servers.get(project.id);
    const action = server.actions?.[actionName];
    if (typeof action !== 'function') {
      send(res, 404, 'application/json; charset=utf-8', JSON.stringify({ ok: false, error: { code: 404, message: `未登记动作：${actionName}` } }));
      return;
    }
    if (req.method === 'POST') {
      const token = req.headers['x-csrf-token'] ?? input._csrf;
      if (!token || token !== session.csrf) {
        send(res, 403, 'application/json; charset=utf-8', JSON.stringify({ ok: false, error: { code: 403, message: 'CSRF 校验失败' } }));
        return;
      }
    }
    const ctx = baseCtx({ session, project, page: { route: `/api/${project.id}`, section: 'business' }, query, pathname: '' });
    ctx.section = typeof input.section === 'string' ? input.section : 'business';
    try {
      const data = await action({ ctx, input, query });
      send(res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, data }));
    } catch (e) {
      const status = e instanceof HostError ? e.status : 400;
      send(res, status, 'application/json; charset=utf-8', JSON.stringify({ ok: false, error: { code: status, message: e.message } }));
    }
  }

  const A10_DIR = path.join(skeletonDir, 'A_client/A10_design_system');
  const A10_MIME = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const rawPathname = url.pathname;
      const pathname = rawPathname.length > 1 ? rawPathname.replace(/\/+$/, '') : rawPathname;
      const query = Object.fromEntries(url.searchParams.entries());

      if (req.method === 'GET' && pathname === '/assets/app.css') { send(res, 200, 'text/css; charset=utf-8', css); return; }
      if (req.method === 'GET' && pathname === '/assets/app.js') { send(res, 200, 'text/javascript; charset=utf-8', CLIENT_JS); return; }
      if (req.method === 'GET' && pathname === '/assets/icons.svg') { send(res, 200, 'image/svg+xml; charset=utf-8', `<svg xmlns="http://www.w3.org/2000/svg">${sprite}</svg>`); return; }

      // 设计系统静态资源（A10）：供消费外观套的独立项目按 /framework/a10/<相对路径> 取用
      if (req.method === 'GET' && pathname.startsWith('/framework/a10/')) {
        const rel = pathname.slice('/framework/a10/'.length);
        const abs = path.resolve(A10_DIR, rel);
        if (rel.includes('..') || !(abs === A10_DIR || abs.startsWith(A10_DIR + path.sep))) { send(res, 400, 'text/plain; charset=utf-8', 'bad path'); return; }
        try {
          const buf = fs.readFileSync(abs);
          send(res, 200, A10_MIME[path.extname(abs)] || 'application/octet-stream', buf, { 'Cache-Control': 'no-cache' });
        } catch { send(res, 404, 'text/plain; charset=utf-8', 'asset not found'); }
        return;
      }

      // 独立界面项目（runtime=standalone）：挂载在 /<项目id>/ 前缀下，自带登录与界面，宿主只做统一域名与前缀转发
      const standalone = mounted.find((p) => p.runtime === 'standalone' && (rawPathname === `/${p.id}` || rawPathname.startsWith(`/${p.id}/`)));
      if (standalone) {
        if (rawPathname === `/${standalone.id}`) { redirect(res, `/${standalone.id}/`); return; }
        const handler = servers.get(standalone.id)?.handler;
        if (typeof handler !== 'function') { send(res, 500, 'text/plain; charset=utf-8', `项目 ${standalone.id} 缺少 handler 导出`); return; }
        const stripped = rawPathname.slice(standalone.id.length + 1) || '/';
        const savedUrl = req.url;
        req.url = stripped + url.search;
        try {
          await wrapStandaloneResponse(req, res, handler, { project: standalone, pathname: stripped, query }, { mounted, currentId: standalone.id });
        } finally {
          req.url = savedUrl;
        }
        return;
      }

      const cookies = parseCookies(req.headers.cookie ?? '');
      const session = auth.resolve(cookies[SESSION_COOKIE]);

      if (pathname === '/login' && req.method === 'GET') {
        if (session) { redirect(res, '/'); return; }
        let csrf = cookies.kaiwu_csrf;
        if (!csrf) {
          csrf = createNonce();
          res.setHeader('Set-Cookie', `kaiwu_csrf=${csrf}; Path=/; HttpOnly; SameSite=Lax`);
        }
        send(res, 200, 'text/html; charset=utf-8', loginHtml({ csrf, next: safeNext(url.searchParams.get('next')), error: url.searchParams.get('error') ?? '', config, projects: mounted }));
        return;
      }
      if (pathname === '/login' && req.method === 'POST') {
        const raw = await readBody(req);
        const form = parseForm(req, raw);
        if (!cookies.kaiwu_csrf || form._csrf !== cookies.kaiwu_csrf) { send(res, 403, 'text/html; charset=utf-8', 'CSRF 校验失败，请刷新登录页'); return; }
        const created = auth.login(form.username, form.password, req.socket.remoteAddress ?? '');
        if (!created) {
          redirect(res, `/login?error=${encodeURIComponent('账号或密码不正确，或账号已停用')}&next=${encodeURIComponent(safeNext(form._next))}`);
          return;
        }
        res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${created.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}`);
        redirect(res, safeNext(form._next));
        return;
      }
      if (pathname === '/logout' && req.method === 'POST') {
        const raw = await readBody(req);
        const form = parseForm(req, raw);
        if (session && form._csrf === session.csrf) {
          auth.logout(session.token, session.user.username);
          res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
        }
        redirect(res, '/login');
        return;
      }
      if (pathname === '/healthz') { send(res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, profile: profile.profileName, projects: mounted.map((p) => p.id) })); return; }
      if (!session) {
        if (pathname.startsWith('/api/')) { send(res, 401, 'application/json; charset=utf-8', JSON.stringify({ ok: false, error: { code: 401, message: '未登录' } })); return; }
        redirect(res, `/login?next=${encodeURIComponent(pathname + url.search)}`);
        return;
      }

      const segs = pathname.split('/').filter(Boolean);

      if (segs[0] === 'api') {
        const project = mountedById.get(segs[1]);
        if (!project) { send(res, 404, 'application/json; charset=utf-8', JSON.stringify({ ok: false, error: { code: 404, message: '项目未挂载或不存在' } })); return; }
        const actionName = segs.slice(2).join('/');
        const raw = req.method === 'POST' ? await readBody(req) : '';
        const input = req.method === 'POST' ? parseForm(req, raw) : {};
        await handleApi({ req, res, session, project, actionName, input, query });
        return;
      }

      if (pathname === '/') {
        const first = mounted.find((p) => p.defaultPage);
        if (!first) { send(res, 200, 'text/html; charset=utf-8', documentHtml({ title: '开物', config, body: renderShell({ mounted: visibleMounted(session), currentProject: null, currentPage: null, title: '开物', session, profileName: profile.profileName, flash: {}, content: h('div', { class: 'app-card' }, '还没有可显示的项目') }), sprite })); return; }
        redirect(res, first.defaultPage.route, 302);
        return;
      }

      const project = mountedById.get(segs[0]);
      if (!project) { send(res, 404, 'text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><title>404</title><p>404 · 未找到 ${escapeHtml(pathname)}（<a href="/">返回首页</a>）</p>`); return; }
      if (segs.length === 1) { redirect(res, project.defaultPage ? project.defaultPage.route : `/${project.id}`, 302); return; }
      const section = segs[1];
      const moduleId = segs[2];
      const pageId = segs[3];
      if (!SECTIONS.includes(section)) { send(res, 404, 'text/html; charset=utf-8', '404 · 分区不存在'); return; }
      const mod = project.modules.find((m) => m.id === moduleId && m.section === section);
      if (!mod) { send(res, 404, 'text/html; charset=utf-8', '404 · 模块不存在'); return; }
      if (!pageId) { redirect(res, mod.pages.find((p) => !p.hidden)?.route ?? `/${project.id}`, 302); return; }
      const page = mod.pages.find((p) => p.id === pageId);
      if (!page) { send(res, 404, 'text/html; charset=utf-8', '404 · 页面不存在'); return; }
      if (!auth.can(session, page.section, 'view')) {
        send(res, 403, 'text/html; charset=utf-8', documentHtml({ title: '无权访问', config, project, body: renderShell({ mounted: visibleMounted(session), currentProject: project, currentPage: page, title: '无权访问', session, profileName: profile.profileName, flash: { error: '当前角色无权访问该分区' }, content: h('div', { class: 'app-card' }, '当前角色无权访问该分区') }), sprite }));
        return;
      }
      const extra = segs.slice(4);

      if (req.method === 'POST') {
        const raw = await readBody(req);
        const input = parseForm(req, raw);
        if (!input._csrf || input._csrf !== session.csrf) { send(res, 403, 'text/html; charset=utf-8', 'CSRF 校验失败，请返回刷新页面重试'); return; }
        await handleAction({ req, res, session, project, page, input, query, pathname, extra });
        return;
      }
      if (req.method !== 'GET') { send(res, 405, 'text/plain; charset=utf-8', 'Method Not Allowed'); return; }
      await renderPage({ res, session, project, page, query, extra, pathname });
    } catch (e) {
      const status = e instanceof HostError ? e.status : 500;
      if (!quiet) console.error(`[host] ${req.method} ${req.url} → ${status} ${e.stack ?? e.message}`);
      if (!res.headersSent) {
        if (String(req.url).startsWith('/api/')) send(res, status, 'application/json; charset=utf-8', JSON.stringify({ ok: false, error: { code: status, message: e.message } }));
        else send(res, status, 'text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><title>${status}</title><div style="padding:32px;font-family:sans-serif"><h1>${status}</h1><p>${escapeHtml(e.message)}</p><p><a href="/">返回首页</a></p></div>`);
      }
    }
  });

  function listen() {
    return new Promise((resolve, reject) => {
      const p = port ?? config.dev?.port ?? 5173;
      server.once('error', reject);
      server.listen(p, host, () => {
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : p;
        resolve({ port: actualPort, host });
      });
    });
  }

  function close() {
    return new Promise((resolve) => server.close(() => resolve()));
  }

  return { server, listen, close, auth, discovery, mounted, profile, stores, servers, config };
}

function createNonce() {
  return `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}