/**
 * 管理后台演示 · HTTP 服务（Node 原生，零依赖）。
 * 入口形态：single（同入口，/api 与页面同源）｜split（管理口独立，命名空间 /admin-api）。
 * 命名空间三分：/admin-api（管理）｜/app-api（前台）｜/public（静态）。
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';
import { createAppState } from './core.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(HERE, 'public');
const state = createAppState();

/** 入口形态：single=管理口与页面同端口；split=管理口挂 /admin-api 前缀（可独立部署） */
const ENTRY_MODE = process.env.ADMIN_ENTRY_MODE === 'split' ? 'split' : 'single';
const PORT = Number(process.env.PORT || 8788);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function json(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function tokenOf(req) {
  // 优先 Authorization: Bearer（iframe/预览面板里 cookie 常被拦，token 更稳）
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  // 回退 cookie（正常浏览器环境）
  const cookie = req.headers.cookie || '';
  for (const part of cookie.split(';')) {
    const [k, v] = part.trim().split('=');
    if (k === 'demo_session') return v;
  }
  return null;
}

async function serveStatic(res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  if (rel.includes('..')) return json(res, 400, { error: 'bad path' });
  try {
    const buf = await readFile(join(PUBLIC_DIR, rel));
    res.writeHead(200, { 'content-type': MIME[extname(rel)] || 'application/octet-stream' });
    res.end(buf);
  } catch {
    json(res, 404, { error: 'not found' });
  }
}

async function handleApi(req, res, pathname) {
  // 管理口命名空间：single 模式用 /api，split 模式用 /admin-api
  const adminPrefix = ENTRY_MODE === 'split' ? '/admin-api' : '/api';
  if (!pathname.startsWith(adminPrefix)) return json(res, 404, { error: 'unknown api' });
  const route = pathname.slice(adminPrefix.length);
  const method = req.method;

  let body = {};
  if (method === 'POST') {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return json(res, 400, { error: 'bad json' }); }
  }

  // 登录：无需会话
  if (route === '/auth/login' && method === 'POST') {
    const result = state.login(body.username, body.password);
    if (!result) return json(res, 401, { error: '用户名或口令错误' });
    res.writeHead(200, { 'set-cookie': `demo_session=${result.token}; Path=/; HttpOnly; SameSite=Lax`, 'content-type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ token: result.token, user: result.user }));
  }

  const user = state.currentUser(tokenOf(req));
  if (!user) return json(res, 401, { error: '未登录或会话失效' });

  // 会话
  if (route === '/auth/me' && method === 'GET') return json(res, 200, { user });
  if (route === '/auth/logout' && method === 'POST') {
    state.logout(tokenOf(req));
    res.writeHead(200, { 'set-cookie': 'demo_session=; Path=/; Max-Age=0', 'content-type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ ok: true }));
  }

  // 菜单与权限（前端按此渲染，走 D09 内核）
  if (route === '/nav' && method === 'GET') return json(res, 200, { nav: state.visibleNav(user), perms: state.permissionsOf(user) });

  // 用户管理（需 user:read / user:write）
  if (route === '/users' && method === 'GET') {
    if (!state.can(user, 'user:read')) return json(res, 403, { error: '无权查看用户' });
    return json(res, 200, { users: state.listUsers() });
  }
  if (route === '/users' && method === 'POST') {
    if (!state.can(user, 'user:write')) return json(res, 403, { error: '无权新建用户' });
    try { return json(res, 201, { user: state.addUser(body) }); } catch (e) { return json(res, 400, { error: e.message }); }
  }
  if (route.startsWith('/users/role') && method === 'POST') {
    if (!state.can(user, 'user:write')) return json(res, 403, { error: '无权改角色' });
    try { return json(res, 200, { user: state.setUserRole(body.username, body.role) }); } catch (e) { return json(res, 400, { error: e.message }); }
  }

  // 角色清单
  if (route === '/roles' && method === 'GET') return json(res, 200, { roles: state.roles() });

  // 前台示例（app-api 命名空间，验证三分）
  if (pathname.startsWith('/app-api')) return json(res, 200, { message: '前台接口（演示）', user: user.username });

  return json(res, 404, { error: 'unknown route' });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  if (pathname.startsWith('/api') || pathname.startsWith('/admin-api') || pathname.startsWith('/app-api')) {
    return handleApi(req, res, pathname);
  }
  return serveStatic(res, pathname);
});

server.listen(PORT, () => {
  console.log(`管理后台演示已启动：http://localhost:${PORT}（入口形态 ${ENTRY_MODE}）`);
  console.log(`演示账号：admin/admin123（管理员）、manager/manager123、viewer/viewer123`);
});
