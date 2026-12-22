/**
 * scaffold-master 内化演示 · HTTP 服务（Node 原生，零依赖，单入口）。
 * /api 管理接口 ＋ 同源静态页面。权限/数据范围/校验/日志/代码生成全由 core→D09 内核裁决，后端强制。
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';
import { createAppState } from './shared/core.mjs';
import { config } from './shared/config.mjs';
import { dispatchApiRoute } from './shared/server/server-api-routes.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(HERE, 'assets');
const state = createAppState(config);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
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

async function readBody(req) {
  const chunks = []; for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return null; }
}

async function handleApi(req, res, pathname, query) {
  const route = pathname.slice('/api'.length);
  const method = req.method;
  const seg = route.split('/').filter(Boolean); // e.g. ['users','5','status']
  let body = {};
  if (method === 'POST' || method === 'PUT') {
    body = await readBody(req);
    if (body === null) return json(res, 400, { error: 'bad json' });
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
  // 写操作统一包装：守卫/校验失败 → 400
  const write = (fn) => { try { return json(res, 200, fn()); } catch (e) { return json(res, 400, { error: e.message }); } };
  const q = Object.fromEntries(query.entries());

  const ctx = { res, state, user, body, q, query, method, seg, json, need, write };
  if (dispatchApiRoute(ctx)) return;
  return json(res, 404, { error: 'unknown route' });
}

export async function handler(req, res, ctx = {}) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = ctx.pathname || url.pathname;
  if (pathname.startsWith('/api')) return handleApi(req, res, pathname, url.searchParams);
  return serveStatic(res, pathname);
}

export default { handler };
