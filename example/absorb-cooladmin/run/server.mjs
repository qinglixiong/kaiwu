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
import { MENUS, ROLES, USERS, DEPTS, DASHBOARD, permissionViewOf, rolesOfUser } from './data.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const A10 = join(HERE, '../../../skeleton/A_client/A10_design_system');
const PORT = Number(process.env.PORT || 8790);
const MIME = { '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };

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

    // ---- 公开静态：A10 设计系统资产（live 消费外观套）＋登录页（无需登录）----
    if (p.startsWith('/a10/')) {
      const rel = p.slice('/a10/'.length);
      const file = join(A10, rel);
      if (!file.startsWith(A10) || rel.includes('..')) return json(res, 404, 'not found', null);
      try {
        const buf = await readFile(file);
        const ext = file.slice(file.lastIndexOf('.'));
        res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-cache' });
        return res.end(buf);
      } catch {
        return json(res, 404, 'asset not found', null);
      }
    }
    if (p === '/') {
      try {
        const html = await readFile(join(HERE, 'public', 'index.html'));
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(html);
      } catch {
        return json(res, 1001, '界面文件缺失', null);
      }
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
      USERS.push({ id, username: body.username, password: body.password || '123456', nickName: body.nickName || body.username, name: body.name || body.username, roleIds: body.roleIds || [3], departmentId: body.departmentId || 1, status: 1 });
      return json(res, 1000, 'success', { id });
    }
    if (p === '/admin-api/base/sys/user/update' && method === 'POST') {
      if (!can('base:sys:user:update')) return json(res, 1001, '无权限', null);
      const body = await readBody(req);
      const u = USERS.find((x) => x.id === body.id);
      if (!u) return json(res, 1001, '用户不存在', null);
      if (body.nickName !== undefined) u.nickName = body.nickName;
      if (body.name !== undefined) u.name = body.name;
      if (body.departmentId !== undefined) u.departmentId = body.departmentId;
      if (body.roleIds !== undefined) u.roleIds = body.roleIds;
      return json(res, 1000, 'success', null);
    }
    if (p === '/admin-api/base/sys/user/delete' && method === 'POST') {
      if (!can('base:sys:user:delete')) return json(res, 1001, '无权限', null);
      const body = await readBody(req);
      const ids = Array.isArray(body.ids) ? body.ids : [body.id];
      for (const id of ids) { const i = USERS.findIndex((x) => x.id === id); if (i >= 0 && USERS[i].username !== 'admin') USERS.splice(i, 1); }
      return json(res, 1000, 'success', null);
    }
    if (p === '/admin-api/base/sys/dept/list' && method === 'GET') {
      return json(res, 1000, 'success', { list: DEPTS });
    }
    if (p === '/admin-api/base/sys/dashboard' && method === 'GET') {
      return json(res, 1000, 'success', DASHBOARD);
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
