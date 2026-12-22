/**
 * 内化版 CoolAdmin · HTTP 服务（Node 原生，零依赖）。
 * 接口命名沿用 cool-admin：/admin-api/base/open/login、/admin-api/base/comm/permmenu 等。
 * 权限判定全部走 D09 内核（permissionViewOf → collectPerms/visibleMenus/buildMenuTree）。
 * 内存态演示：所有增删改查/清空/恢复/上传/开关都在进程内生效，重启即还原种子。
 * 路由按内聚职责拆到 server-shared.mjs（共享内核）与 server-system-routes.mjs /
 * server-business-routes.mjs（业务域处理器）；本文件只保留开放接口、静态资源、鉴权与分发编排。
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { USERS, permissionViewOf } from './shared/data.mjs';
import {
  json, ok, fail, authUser, newCaptcha, readBody, sessions, captchas,
} from './shared/server/server-shared.mjs';
import { dispatchSystemRoutes } from './shared/server/server-system-routes.mjs';
import { dispatchBusinessRoutes } from './shared/server/server-business-routes.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(HERE, 'assets');
const MIME = { '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.html': 'text/html; charset=utf-8' };

export async function handler(req, res, ctx = {}) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = ctx.pathname || url.pathname;
  const method = req.method;
  const q = Object.fromEntries(url.searchParams.entries());

  // ---- 开放接口 ----
  if (p === '/admin-api/base/open/captcha' && method === 'GET') {
    return ok(res, newCaptcha());
  }
  if (p === '/admin-api/base/open/login' && method === 'POST') {
    const body = await readBody(req);
    const expect = captchas.get(body.captchaId);
    if (!expect || String(body.verifyCode) !== expect) return fail(res, '验证码错误');
    const user = USERS.find((u) => u.username === body.username && u.password === body.password);
    if (!user) return fail(res, '账号或密码错误');
    const token = randomBytes(24).toString('hex');
    sessions.set(token, user.id);
    captchas.delete(body.captchaId);
    return ok(res, { token, user: { id: user.id, username: user.username, nickName: user.nickName } });
  }

  // ---- 公开静态：登录页与界面资产（A10 由宿主 /framework/a10/ 统一提供）----
  if (p === '/' || p === '/index.html') {
    try {
      const html = await readFile(join(PUBLIC_DIR, 'index.html'), 'utf8');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
      return res.end(html);
    } catch {
      return json(res, 1001, '界面文件缺失', null);
    }
  }
  if (p === '/app.css' || p === '/app.js' || p === '/logo.png') {
    try {
      const buf = await readFile(join(PUBLIC_DIR, p.slice(1)));
      res.writeHead(200, { 'content-type': MIME[p.slice('.').length ? p.slice(p.lastIndexOf('.')) : ''] || 'text/plain; charset=utf-8', 'cache-control': 'no-cache' });
      return res.end(buf);
    } catch {
      return json(res, 404, 'asset not found', null);
    }
  }
  if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }

  // ---- 需登录 ----
  const user = authUser(req);
  if (!user) return json(res, 1001, '登录失效，请重新登录', null);
  const view = permissionViewOf(user);
  const can = (perm) => view.isAdmin || view.perms.includes(perm);
  const guard = (perm) => { if (!can(perm)) { fail(res, '无权限'); return false; } return true; };

  if (p === '/admin-api/base/open/logout' && method === 'POST') {
    const h = req.headers.authorization || '';
    sessions.delete(h.startsWith('Bearer ') ? h.slice(7) : '');
    return ok(res);
  }
  if (p === '/admin-api/base/comm/permmenu' && method === 'GET') {
    return ok(res, { menus: view.menuTree, perms: view.isAdmin ? ['*', ...view.perms] : view.perms, user: { id: user.id, username: user.username, name: user.name, nickName: user.nickName } });
  }

  const routeCtx = { req, res, p, method, q, user, guard };
  if (await dispatchSystemRoutes(routeCtx)) return;
  if (await dispatchBusinessRoutes(routeCtx)) return;

  return json(res, 404, 'not found', null);
}

export default { handler };
