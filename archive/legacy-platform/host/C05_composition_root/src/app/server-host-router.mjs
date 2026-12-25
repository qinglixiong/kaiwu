// C05 应用宿主 · HTTP 路由分发（由 server.mjs 拆分）
// createHostRequestHandler 产出原生 http 请求处理器；各 handle* 子函数按原顺序短路分发，行为与原内联 handler 一致。
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { escapeHtml } from '#a08';
import { h } from '#a01';
import { resolveRequestId } from '#h01';
import { SESSION_COOKIE, parseCookies } from './auth.mjs';
import { SECTIONS } from './discover.mjs';
import { wrapStandaloneResponse } from './switcher.mjs';
import { ActionError, toActionError, toActionErrorBody } from './action-errors.mjs';
import { renderShellWithPort, buildNoticePageModel } from './shell-port.mjs';
import { buildSettingsView, resolveSettingsProject, validatePreferenceInput } from './settings-center.mjs';
import { CLIENT_JS, BOOT_JS } from './server-client-js.mjs';
import {
  send, redirect, readBody, parseForm, loginHtml, accountPasswordHtml,
  safeNext, createNonce, documentHtml,
} from './server-http.mjs';
import { resolveCorsPolicy, handlePreflight, corsHeaders } from '../topology-cors.mjs';
import { resolveFrameworkFile } from './runtime-assets.mjs';

const A10_MIME = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
};

/* 静态资产统一出口：ETag 协商 + gzip + 可重验证缓存；消除整页/首次加载重复传输与解析开销。 */
function sendAsset(req, res, contentType, body) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const useGzip = buf.length > 1024 && /\bgzip\b/.test(acceptEncoding);
  const hash = createHash('sha256').update(buf).digest('hex').slice(0, 16);
  const etag = `"${hash}${useGzip ? '-gz' : ''}"`;
  const headers = {
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Vary': 'Accept-Encoding',
    'ETag': etag,
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  if (useGzip) {
    const compressed = gzipSync(buf);
    send(res, 200, contentType, compressed, { ...headers, 'Content-Encoding': 'gzip' });
  } else {
    send(res, 200, contentType, buf, headers);
  }
}

function serveFrameworkAsset(h, ctx) {
  const { req, res, pathname } = ctx;
  const abs = resolveFrameworkFile(h.platformDir, pathname);
  if (!abs) {
    send(res, 404, 'text/plain; charset=utf-8', 'asset not found');
    return true;
  }
  try {
    const buf = fs.readFileSync(abs);
    sendAsset(req, res, A10_MIME[path.extname(abs)] || 'application/octet-stream', buf);
  } catch {
    send(res, 404, 'text/plain; charset=utf-8', 'asset not found');
  }
  return true;
}

async function handleStaticAssets(h, ctx) {
  const { req, res, pathname } = ctx;
  if (req.method === 'GET' && pathname === '/assets/app.css') { sendAsset(req, res, 'text/css; charset=utf-8', h.css); return true; }
  if (req.method === 'GET' && pathname === '/assets/app.js') { sendAsset(req, res, 'text/javascript; charset=utf-8', CLIENT_JS); return true; }
  if (req.method === 'GET' && pathname === '/assets/boot.js') { sendAsset(req, res, 'text/javascript; charset=utf-8', BOOT_JS); return true; }
  if (req.method === 'GET' && pathname === '/assets/icons.svg') { sendAsset(req, res, 'image/svg+xml; charset=utf-8', `<svg xmlns="http://www.w3.org/2000/svg">${h.sprite}</svg>`); return true; }
  if (req.method === 'GET' && pathname.startsWith('/framework/')) return serveFrameworkAsset(h, ctx);
  return false;
}

async function handleStandalone(h, ctx) {
  const { req, res, url, rawPathname, query } = ctx;
  const standalone = h.mounted.find((p) => p.runtime === 'standalone' && (rawPathname === `/${p.id}` || rawPathname.startsWith(`/${p.id}/`)));
  if (!standalone) return false;
  if (rawPathname === `/${standalone.id}`) { redirect(res, `/${standalone.id}/`); return true; }
  const handler = h.servers.get(standalone.id)?.handler;
  if (typeof handler !== 'function') { send(res, 500, 'text/plain; charset=utf-8', `项目 ${standalone.id} 缺少 handler 导出`); return true; }
  const stripped = rawPathname.slice(standalone.id.length + 1) || '/';
  const savedUrl = req.url;
  req.url = stripped + url.search;
  try {
    await wrapStandaloneResponse(req, res, handler, { project: standalone, pathname: stripped, query }, { mounted: h.mounted, currentId: standalone.id });
  } finally {
    req.url = savedUrl;
  }
  return true;
}

async function handleLoginLogout(h, ctx, cookies) {
  const { req, res, url, pathname, requestId, ip, session } = ctx;
  if (pathname === '/login' && req.method === 'GET') {
    if (session) { redirect(res, '/'); return true; }
    let csrf = cookies.kaiwu_csrf;
    if (!csrf) {
      csrf = createNonce();
      res.setHeader('Set-Cookie', `kaiwu_csrf=${csrf}; Path=/; HttpOnly; SameSite=Lax`);
    }
    send(res, 200, 'text/html; charset=utf-8', loginHtml({ csrf, next: safeNext(url.searchParams.get('next')), error: url.searchParams.get('error') ?? '', config: h.config, projects: h.mounted }));
    return true;
  }
  if (pathname === '/login' && req.method === 'POST') {
    const raw = await readBody(req);
    const form = parseForm(req, raw);
    if (!cookies.kaiwu_csrf || form._csrf !== cookies.kaiwu_csrf) { send(res, 403, 'text/html; charset=utf-8', 'CSRF 校验失败，请刷新登录页'); return true; }
    const created = h.auth.login(form.username, form.password, ip, { requestId });
    if (!created) {
      const msg = h.auth.isLocked(form.username, ip) ? '登录失败次数过多，请 15 分钟后再试' : '账号或密码不正确，或账号已停用';
      redirect(res, `/login?error=${encodeURIComponent(msg)}&next=${encodeURIComponent(safeNext(form._next))}`);
      return true;
    }
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${created.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}`);
    const createdSession = h.auth.resolve(created.token);
    if (createdSession?.user?.mustChangePassword) { redirect(res, `/account/password?next=${encodeURIComponent(safeNext(form._next))}`); return true; }
    redirect(res, safeNext(form._next));
    return true;
  }
  if (pathname === '/logout' && req.method === 'POST') {
    const raw = await readBody(req);
    const form = parseForm(req, raw);
    if (session && form._csrf === session.csrf) {
      h.auth.logout(session.token, session.user.username, { role: session.role?.id ?? '', ip, requestId });
      res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    }
    redirect(res, '/login');
    return true;
  }
  return false;
}

function handleHealthAndGuard(h, ctx, deps) {
  const { res, pathname, url, session, requestId } = ctx;
  if (deps.healthz && deps.healthz(ctx)) return true;
  if (!session) {
    if (pathname.startsWith('/api/')) { send(res, 401, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody({ code: 'UNAUTHORIZED', status: 401, message: '未登录' }, { requestId }))); return true; }
    redirect(res, `/login?next=${encodeURIComponent(pathname + url.search)}`);
    return true;
  }
  if (session.user.mustChangePassword && pathname !== '/account/password' && pathname !== '/logout') {
    if (pathname.startsWith('/api/')) { send(res, 403, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody(new ActionError('PASSWORD_CHANGE_REQUIRED', '请先修改初始密码'), { requestId }))); return true; }
    redirect(res, '/account/password');
    return true;
  }
  return false;
}

async function handleAccountPassword(h, ctx) {
  const { req, res, url, pathname, session, requestId, ip } = ctx;
  if (pathname === '/account/password' && req.method === 'GET') {
    send(res, 200, 'text/html; charset=utf-8', accountPasswordHtml({ csrf: session.csrf, next: safeNext(url.searchParams.get('next')), error: url.searchParams.get('error') ?? '', config: h.config, forced: Boolean(session.user.mustChangePassword) }));
    return true;
  }
  if (pathname === '/account/password' && req.method === 'POST') {
    const raw = await readBody(req);
    const form = parseForm(req, raw);
    if (!form._csrf || form._csrf !== session.csrf) { send(res, 403, 'text/html; charset=utf-8', 'CSRF 校验失败，请返回刷新页面重试'); return true; }
    const inline = form._inline === '1';
    const back = safeNext(form._next || url.searchParams.get('next'));
    try {
      if (String(form.next ?? '') !== String(form.confirm ?? '')) throw new ActionError('VALIDATION_FAILED', '两次输入的新密码不一致');
      h.auth.changeOwnPassword(session, form.current, form.next);
      h.auth.audit({ actor: session.user.username, role: session.role?.id ?? '', action: 'auth.password.change', detail: '修改本人密码', result: 'ok', ip, requestId });
      redirect(res, inline ? `${back}${back.includes('?') ? '&' : '?'}settings=account` : back);
    } catch (e) {
      const aerr = toActionError(e);
      h.auth.audit({ actor: session.user.username, role: session.role?.id ?? '', action: 'auth.password.change', detail: aerr.message, result: 'fail', code: aerr.code, ip, requestId });
      if (inline) redirect(res, `${back}${back.includes('?') ? '&' : '?'}error=${encodeURIComponent(aerr.message)}&settings=account`);
      else redirect(res, `/account/password?error=${encodeURIComponent(aerr.message)}&next=${encodeURIComponent(back)}`);
    }
    return true;
  }
  return false;
}

/* 设置中心 · 个人中心改名（POST /account/profile）：只允许改本人显示名称。 */
async function handleAccountProfile(h, ctx) {
  const { req, res, url, pathname, session, requestId, ip } = ctx;
  if (pathname !== '/account/profile' || req.method !== 'POST') return false;
  const raw = await readBody(req);
  const form = parseForm(req, raw);
  if (!form._csrf || form._csrf !== session.csrf) { send(res, 403, 'text/html; charset=utf-8', 'CSRF 校验失败，请返回刷新页面重试'); return true; }
  const back = safeNext(form._next || url.searchParams.get('next'));
  try {
    const user = h.auth.updateOwnProfile(session, { name: form.name });
    h.auth.audit({ actor: session.user.username, role: session.role?.id ?? '', action: 'auth.profile.update', detail: `显示名称=${user.name}`, result: 'ok', ip, requestId });
    redirect(res, back);
  } catch (e) {
    const aerr = toActionError(e);
    h.auth.audit({ actor: session.user.username, role: session.role?.id ?? '', action: 'auth.profile.update', detail: aerr.message, result: 'fail', code: aerr.code, ip, requestId });
    redirect(res, `${back}${back.includes('?') ? '&' : '?'}error=${encodeURIComponent(aerr.message)}&settings=account`);
  }
  return true;
}

/* 设置中心 · 账号偏好保存（POST /account/preferences）：外壳 / 主题套，空值＝跟随项目；按账号存用户记录。 */
async function handleAccountPreferences(h, ctx) {
  const { req, res, url, pathname, session, requestId, ip } = ctx;
  if (pathname !== '/account/preferences' || req.method !== 'POST') return false;
  const raw = await readBody(req);
  const form = parseForm(req, raw);
  if (!form._csrf || form._csrf !== session.csrf) { send(res, 403, 'text/html; charset=utf-8', 'CSRF 校验失败，请返回刷新页面重试'); return true; }
  const back = safeNext(form._next || url.searchParams.get('next'));
  const valid = validatePreferenceInput(h.platformDir, { shell: form.shell, theme: form.theme });
  if (!valid.ok) {
    h.auth.audit({ actor: session.user.username, role: session.role?.id ?? '', action: 'auth.preferences.save', detail: valid.error, result: 'fail', code: 'VALIDATION_FAILED', ip, requestId });
    send(res, 400, 'text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><title>400</title><p>400 · ${escapeHtml(valid.error)}（<a href="${escapeHtml(back)}">返回</a>）</p>`);
    return true;
  }
  h.auth.setOwnPreferences(session, valid.preferences);
  h.auth.audit({ actor: session.user.username, role: session.role?.id ?? '', action: 'auth.preferences.save', detail: `外壳=${valid.preferences.shell || '跟随项目'} 主题套=${valid.preferences.theme || '跟随项目'}`, result: 'ok', ip, requestId });
  redirect(res, back);
  return true;
}

async function handleApiRoute(h, ctx) {
  const { req, res, segs, session, query, requestId, ip } = ctx;
  if (segs[0] !== 'api') return false;
  const project = h.mountedById.get(segs[1]);
  if (!project) { send(res, 404, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody({ code: 'NOT_FOUND', status: 404, message: '项目未挂载或不存在' }, { requestId }))); return true; }
  const actionName = segs.slice(2).join('/');
  const raw = req.method === 'POST' ? await readBody(req) : '';
  const input = req.method === 'POST' ? parseForm(req, raw) : {};
  await h.handleApi({ req, res, session, project, actionName, input, query, requestId, ip });
  return true;
}

function handleHomeRoute(h, ctx) {
  const { res, pathname, session } = ctx;
  if (pathname !== '/') return false;
  const first = h.mounted.find((p) => p.defaultPage);
  if (!first) {
    const homeModel = buildNoticePageModel({ id: 'home', title: '开物', content: h('div', { class: 'app-card' }, '还没有可显示的项目') });
    const homeSettings = buildSettingsView({ platformDir: h.platformDir, session, returnTo: '/' });
    const homeBody = renderShellWithPort({ platformDir: h.platformDir, mounted: h.visibleMounted(session), currentProject: null, currentPage: null, title: '开物', session, settings: homeSettings, profileName: h.profile.profileName, flash: {}, pageModel: homeModel });
    send(res, 200, 'text/html; charset=utf-8', documentHtml({ title: '开物', config: h.config, body: homeBody, sprite: h.sprite, settings: homeSettings }));
    return true;
  }
  redirect(res, first.defaultPage.route, 302);
  return true;
}

async function handlePageRoute(h, ctx) {
  const { req, res, pathname, segs, session, query, requestId, ip } = ctx;
  const project = h.mountedById.get(segs[0]);
  if (!project) {
    // 同源（integrated）拓扑：未匹配的深链回退站点入口；separate 拓扑前端独立产物，不在此兜底。
    if (ctx.corsPolicy?.deepLinkFallback && segs.length === 1) { // 仅根级单段深链回退站点入口；多段未匹配项目路径保持 404，不吞未知项目
    redirect(res, ctx.corsPolicy.deepLinkFallback, 302); return true; }
    send(res, 404, 'text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><title>404</title><p>404 · 未找到 ${escapeHtml(pathname)}（<a href="/">返回首页</a>）</p>`); return true;
  }
  if (segs.length === 1) { redirect(res, project.defaultPage ? project.defaultPage.route : `/${project.id}`, 302); return true; }
  const section = segs[1];
  const moduleId = segs[2];
  const pageId = segs[3];
  if (!SECTIONS.includes(section)) { send(res, 404, 'text/html; charset=utf-8', '404 · 分区不存在'); return true; }
  const mod = project.modules.find((m) => m.id === moduleId && m.section === section);
  if (!mod) { send(res, 404, 'text/html; charset=utf-8', '404 · 模块不存在'); return true; }
  if (!pageId) { redirect(res, mod.pages.find((p) => !p.hidden)?.route ?? `/${project.id}`, 302); return true; }
  const page = mod.pages.find((p) => p.id === pageId);
  if (!page) { send(res, 404, 'text/html; charset=utf-8', '404 · 页面不存在'); return true; }
  if (!h.auth.can(session, page.section, 'view')) {
    const deniedModel = buildNoticePageModel({ page, title: '无权访问', content: h('div', { class: 'app-card' }, '当前角色无权访问该分区') });
    const deniedSettings = buildSettingsView({ platformDir: h.platformDir, session, returnTo: pathname });
    const deniedProject = resolveSettingsProject(h.platformDir, project, deniedSettings.preferences);
    const deniedBody = renderShellWithPort({ platformDir: h.platformDir, mounted: h.visibleMounted(session), currentProject: deniedProject, currentPage: page, title: '无权访问', session, settings: deniedSettings, profileName: h.profile.profileName, flash: { error: '当前角色无权访问该分区' }, pageModel: deniedModel });
    send(res, 403, 'text/html; charset=utf-8', documentHtml({ title: '无权访问', config: h.config, project: deniedProject, body: deniedBody, sprite: h.sprite, settings: deniedSettings }));
    return true;
  }
  const extra = segs.slice(4);
  if (req.method === 'POST') {
    const raw = await readBody(req);
    const input = parseForm(req, raw);
    if (!input._csrf || input._csrf !== session.csrf) { send(res, 403, 'text/html; charset=utf-8', 'CSRF 校验失败，请返回刷新页面重试'); return true; }
    await h.handleAction({ req, res, session, project, page, input, query, pathname, extra, requestId, ip });
    return true;
  }
  if (req.method !== 'GET') { send(res, 405, 'text/plain; charset=utf-8', 'Method Not Allowed'); return true; }
  await h.renderPage({ req, res, session, project, page, query, extra, pathname });
  return true;
}

function handleRequestError(h, ctx, e) {
  const { req, res, requestId, currentSession } = ctx;
  const aerr = toActionError(e);
  if (!h.quiet) h.logger.error('请求处理失败', {
    requestId, method: req.method, url: req.url, status: aerr.status, code: aerr.code,
    user: currentSession?.user?.username ?? '', role: currentSession?.role?.id ?? '',
    message: e?.message ?? String(e), stack: e?.stack ?? '',
  });
  if (!res.headersSent) {
    if (String(req.url).startsWith('/api/')) {
      send(res, aerr.status, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody(aerr, { requestId })));
    } else {
      send(res, aerr.status, 'text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><title>${aerr.status}</title><div style="padding:32px;font-family:sans-serif"><h1>${aerr.status}</h1><p>${escapeHtml(aerr.message)}</p><p><a href="/">返回首页</a></p></div>`);
    }
  }
}

export function createHostRequestHandler(h, deps = {}) {
  return async function hostRequestHandler(req, res) {
    const requestId = resolveRequestId(req.headers['x-request-id']);
    res.setHeader('x-request-id', requestId);
    const ip = req.socket.remoteAddress ?? '';
    const corsPolicy = resolveCorsPolicy(h.config?.dev?.topology ?? 'integrated', {
      allowedOrigins: h.config?.cors?.allowedOrigins ?? [],
    });
    if (handlePreflight(req, res, corsPolicy)) return;
    for (const [k, v] of Object.entries(corsHeaders(corsPolicy, req.headers.origin))) res.setHeader(k, v);
    let currentSession = null;
    try {
      const url = new URL(req.url, 'http://localhost');
      const rawPathname = url.pathname;
      const pathname = rawPathname.length > 1 ? rawPathname.replace(/\/+$/, '') : rawPathname;
      const query = Object.fromEntries(url.searchParams.entries());
      const segs = pathname.split('/').filter(Boolean);
      const ctx = { req, res, url, rawPathname, pathname, query, segs, requestId, ip, session: null, corsPolicy };
      if (await handleStaticAssets(h, ctx)) return;
      if (await handleStandalone(h, ctx)) return;
      const cookies = parseCookies(req.headers.cookie ?? '');
      const session = h.auth.resolve(cookies[SESSION_COOKIE]);
      currentSession = session;
      ctx.session = session;
      if (await handleLoginLogout(h, ctx, cookies)) return;
      if (handleHealthAndGuard(h, ctx, deps)) return;
      if (await handleAccountPassword(h, ctx)) return;
      if (await handleAccountProfile(h, ctx)) return;
      if (await handleAccountPreferences(h, ctx)) return;
      if (await handleApiRoute(h, ctx)) return;
      if (handleHomeRoute(h, ctx)) return;
      if (await handlePageRoute(h, ctx)) return;
    } catch (e) {
      handleRequestError(h, { req, res, requestId, currentSession }, e);
    }
  };
}
