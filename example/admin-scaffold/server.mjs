/**
 * scaffold-master 内化演示 · HTTP 服务（Node 原生，零依赖，单入口）。
 * /api 管理接口 ＋ 同源静态页面。权限与数据范围由 core→D09 内核裁决，后端强制校验。
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';
import { createAppState } from './core.mjs';
import { MENUS } from './seed.mjs';
import { buildMenuTree } from '../../skeleton/D_domain/D09_policy/src/index.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(HERE, 'public');
const state = createAppState();
const PORT = Number(process.env.PORT || 8790);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
const tokenOf = (req) => {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  for (const part of (req.headers.cookie || '').split(';')) { const [k, v] = part.trim().split('='); if (k === 'scaffold_session') return v; }
  return null;
};

async function serveStatic(res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  if (rel.includes('..')) return json(res, 400, { error: 'bad path' });
  try {
    const buf = await readFile(join(PUBLIC_DIR, rel));
    res.writeHead(200, { 'content-type': MIME[extname(rel)] || 'application/octet-stream' });
    res.end(buf);
  } catch { json(res, 404, { error: 'not found' }); }
}

async function handleApi(req, res, pathname, query) {
  const route = pathname.slice('/api'.length);
  const method = req.method;
  let body = {};
  if (method === 'POST') {
    const chunks = []; for await (const c of req) chunks.push(c);
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return json(res, 400, { error: 'bad json' }); }
  }

  if (route === '/auth/login' && method === 'POST') {
    const r = state.login(body.username, body.password);
    if (!r) return json(res, 401, { error: '用户名或口令错误' });
    res.writeHead(200, { 'set-cookie': `scaffold_session=${r.token}; Path=/; HttpOnly; SameSite=Lax`, 'content-type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(r));
  }

  const user = state.currentUser(tokenOf(req));
  if (!user) return json(res, 401, { error: '未登录或会话失效' });

  if (route === '/auth/me') return json(res, 200, { user });
  if (route === '/auth/logout' && method === 'POST') {
    state.logout(tokenOf(req));
    res.writeHead(200, { 'set-cookie': 'scaffold_session=; Path=/; Max-Age=0', 'content-type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ ok: true }));
  }
  if (route === '/nav') return json(res, 200, { nav: state.visibleNav(user), perms: state.permissionsOf(user) });
  if (route === '/dashboard') return json(res, 200, state.dashboard(user));

  const need = (perm) => { if (!state.can(user, perm)) { json(res, 403, { error: `无权访问（缺 ${perm}）` }); return false; } return true; };
  if (route === '/users') { if (!need('system:user:list')) return; return json(res, 200, { users: state.listUsers(user), scope: state.scopeOf(user) }); }
  if (route === '/roles') { if (!need('system:role:list')) return; return json(res, 200, { roles: state.roles() }); }
  if (route === '/depts') { if (!need('system:dept:list')) return; return json(res, 200, { depts: state.depts() }); }
  if (route === '/posts') { if (!need('system:post:list')) return; return json(res, 200, { posts: state.posts() }); }
  if (route === '/menus') { if (!need('system:menu:list')) return; return json(res, 200, { menus: buildMenuTree(MENUS) }); }
  if (route === '/dict/types') { if (!need('system:dict:list')) return; return json(res, 200, { types: state.dictTypes() }); }
  if (route === '/dict/data') { if (!need('system:dict:list')) return; return json(res, 200, { data: state.dictData(query.get('type')) }); }
  if (route === '/configs') { if (!need('system:config:list')) return; return json(res, 200, { configs: state.configs() }); }

  return json(res, 404, { error: 'unknown route' });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api')) return handleApi(req, res, url.pathname, url.searchParams);
  return serveStatic(res, url.pathname);
});
server.listen(PORT, () => {
  console.log(`scaffold-master 内化演示已启动：http://localhost:${PORT}`);
  console.log('演示账号（口令均 admin123）：admin=超级管理员(全部数据) / chensy=系统管理员(本部门及以下) / wumin=业务管理员(本部门)');
});