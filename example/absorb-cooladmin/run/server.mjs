/**
 * 内化版 CoolAdmin · HTTP 服务（Node 原生，零依赖）。
 * 接口命名沿用 cool-admin：/admin-api/base/open/login、/admin-api/base/comm/permmenu 等。
 * 权限判定全部走 D09 内核（permissionViewOf → collectPerms/visibleMenus/buildMenuTree）。
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { MENUS, ROLES, USERS, permissionViewOf, rolesOfUser } from './data.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8790);

const sessions = new Map(); // token -> userId
const captchas = new Map(); // captchaId -> code

function json(res, code, message, data) {
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ code, message, data }));
}

function authUser(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return null;
  const userId = sessions.get(token);
  if (!userId) return null;
  return USERS.find((u) => u.id === userId) || null;
}

function newCaptcha() {
  const id = randomBytes(8).toString('hex');
  const code = String(Math.floor(1000 + Math.random() * 9000));
  captchas.set(id, code);
  return { captchaId: id, code };
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}

export function createAppServer() {
  return createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const p = url.pathname;
    const method = req.method;

    // ---- 开放接口 ----
    if (p === '/admin-api/base/open/captcha' && method === 'GET') {
      return json(res, 1000, 'success', newCaptcha());
    }
    if (p === '/admin-api/base/open/login' && method === 'POST') {
      const body = await readBody(req);
      const expect = captchas.get(body.captchaId);
      if (!expect || String(body.verifyCode) !== expect) return json(res, 1001, '验证码错误', null);
      const user = USERS.find((u) => u.username === body.username && u.password === body.password);
      if (!user) return json(res, 1001, '账号或密码错误', null);
      const token = randomBytes(24).toString('hex');
      sessions.set(token, user.id);
      captchas.delete(body.captchaId);
      return json(res, 1000, 'success', { token, user: { id: user.id, username: user.username, nickName: user.nickName } });
    }

    // ---- 需登录 ----
    const user = authUser(req);
    if (!user) return json(res, 1001, '登录失效，请重新登录', null);
    const view = permissionViewOf(user);
    const can = (perm) => view.perms.includes(perm);

    if (p === '/admin-api/base/open/logout' && method === 'POST') {
      const h = req.headers.authorization || '';
      sessions.delete(h.startsWith('Bearer ') ? h.slice(7) : '');
      return json(res, 1000, 'success', null);
    }
    if (p === '/admin-api/base/comm/permmenu' && method === 'GET') {
      return json(res, 1000, 'success', { menus: view.menuTree, perms: view.perms });
    }
    if (p === '/admin-api/base/sys/menu/list' && method === 'GET') {
      if (!can('base:sys:menu:page')) return json(res, 1001, '无权限', null);
      return json(res, 1000, 'success', { list: MENUS, total: MENUS.length });
    }
    if (p === '/admin-api/base/sys/role/list' && method === 'GET') {
      if (!can('base:sys:role:page')) return json(res, 1001, '无权限', null);
      return json(res, 1000, 'success', { list: ROLES, total: ROLES.length });
    }
    if (p === '/admin-api/base/sys/user/list' && method === 'GET') {
      if (!can('base:sys:user:page')) return json(res, 1001, '无权限', null);
      const list = USERS.map(({ password, ...u }) => ({
        ...u,
        roleNames: rolesOfUser(u, ROLES).map((r) => r.name),
      }));
      return json(res, 1000, 'success', { list, total: list.length });
    }
    if (p === '/admin-api/base/sys/user/add' && method === 'POST') {
      if (!can('base:sys:user:add')) return json(res, 1001, '无权限', null);
      const body = await readBody(req);
      if (!body.username) return json(res, 1001, '用户名不能为空', null);
      if (USERS.some((u) => u.username === body.username)) return json(res, 1001, '用户已存在', null);
      const id = Math.max(0, ...USERS.map((u) => u.id)) + 1;
      USERS.push({ id, username: body.username, password: body.password || '123456', nickName: body.nickName || body.username, roleIds: body.roleIds || [3], status: 1 });
      return json(res, 1000, 'success', { id });
    }

    // ---- 静态页面 ----
    if (p === '/') {
      try {
        const html = await readFile(join(HERE, 'public', 'index.html'));
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(html);
      } catch {
        return json(res, 1001, '界面文件缺失', null);
      }
    }

    return json(res, 404, 'not found', null);
  });
}

if (process.argv[1] && process.argv[1].endsWith('server.mjs')) {
  const server = createAppServer();
  server.listen(PORT, () => {
    console.log(`内化版 CoolAdmin 已启动：http://localhost:${PORT}`);
    console.log('演示账号：admin/123456（超管）、operation/123456（运营）、user/123456（普通用户）；验证码见登录框');
  });
}
