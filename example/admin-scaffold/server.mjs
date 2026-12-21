/**
 * scaffold-master 内化演示 · HTTP 服务（Node 原生，零依赖，单入口）。
 * /api 管理接口 ＋ 同源静态页面。权限/数据范围/校验/日志/代码生成全由 core→D09 内核裁决，后端强制。
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';
import { createAppState } from './core.mjs';
import { config } from './config.mjs';
import { makeZip } from './zip.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(HERE, 'public');
const state = createAppState(config);
const PORT = Number(process.env.PORT || 8790);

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

  /* ── 用户 ── */
  if (seg[0] === 'users') {
    if (seg[1] === 'options' && method === 'GET') { if (!need('system:user:list')) return; return json(res, 200, state.userOptions()); }
    if (!seg[1] && method === 'GET') { if (!need('system:user:list')) return; return json(res, 200, { users: state.listUsers(user, q), scope: state.scopeOf(user) }); }
    if (!seg[1] && method === 'POST') { if (!need('system:user:add')) return; return write(() => state.createUser(user, body)); }
    if (seg[1] && seg[2] === 'status' && method === 'PUT') { if (!need('system:user:edit')) return; return write(() => state.updateUserStatus(user, seg[1], body.status)); }
    if (seg[1] && seg[2] === 'password' && method === 'PUT') { if (!need('system:user:resetPwd')) return; return write(() => state.resetPassword(user, seg[1], body.password)); }
    if (seg[1] && method === 'PUT') { if (!need('system:user:edit')) return; return write(() => state.updateUser(user, seg[1], body)); }
    if (seg[1] && method === 'DELETE') { if (!need('system:user:remove')) return; return write(() => state.removeUser(user, seg[1])); }
  }

  /* ── 角色 ── */
  if (seg[0] === 'roles') {
    if (!seg[1] && method === 'GET') { if (!need('system:role:list')) return; return json(res, 200, { roles: state.roles() }); }
    if (!seg[1] && method === 'POST') { if (!need('system:role:add')) return; return write(() => state.createRole(user, body)); }
    if (seg[1] && method === 'PUT') { if (!need('system:role:edit')) return; return write(() => state.updateRole(user, seg[1], body)); }
    if (seg[1] && method === 'DELETE') { if (!need('system:role:remove')) return; return write(() => state.removeRole(user, seg[1])); }
  }

  /* ── 部门 ── */
  if (seg[0] === 'depts') {
    if (!seg[1] && method === 'GET') { if (!need('system:dept:list')) return; return json(res, 200, { depts: state.depts() }); }
    if (!seg[1] && method === 'POST') { if (!need('system:dept:add')) return; return write(() => state.createDept(user, body)); }
    if (seg[1] && method === 'PUT') { if (!need('system:dept:edit')) return; return write(() => state.updateDept(user, seg[1], body)); }
    if (seg[1] && method === 'DELETE') { if (!need('system:dept:remove')) return; return write(() => state.removeDept(user, seg[1])); }
  }

  /* ── 岗位 ── */
  if (seg[0] === 'posts') {
    if (!seg[1] && method === 'GET') { if (!need('system:post:list')) return; return json(res, 200, { posts: state.posts() }); }
    if (!seg[1] && method === 'POST') { if (!need('system:post:add')) return; return write(() => state.createPost(user, body)); }
    if (seg[1] && method === 'PUT') { if (!need('system:post:edit')) return; return write(() => state.updatePost(user, seg[1], body)); }
    if (seg[1] && method === 'DELETE') { if (!need('system:post:remove')) return; return write(() => state.removePost(user, seg[1])); }
  }

  /* ── 菜单 ── */
  if (seg[0] === 'menus') {
    if (!seg[1] && method === 'GET') { if (!need('system:menu:list')) return; return json(res, 200, { menus: state.menus() }); }
    if (!seg[1] && method === 'POST') { if (!need('system:menu:add')) return; return write(() => state.createMenu(user, body)); }
    if (seg[1] && method === 'PUT') { if (!need('system:menu:edit')) return; return write(() => state.updateMenu(user, seg[1], body)); }
    if (seg[1] && method === 'DELETE') { if (!need('system:menu:remove')) return; return write(() => state.removeMenu(user, seg[1])); }
  }

  /* ── 字典 ── */
  if (seg[0] === 'dict') {
    if (seg[1] === 'types') {
      if (!seg[2] && method === 'GET') { if (!need('system:dict:list')) return; return json(res, 200, { types: state.dictTypes() }); }
      if (!seg[2] && method === 'POST') { if (!need('system:dict:add')) return; return write(() => state.createDictType(user, body)); }
      if (seg[2] && method === 'DELETE') { if (!need('system:dict:remove')) return; return write(() => state.removeDictType(user, seg[2])); }
    }
    if (seg[1] === 'data') {
      if (!seg[2] && method === 'GET') { if (!need('system:dict:list')) return; return json(res, 200, { data: state.dictData(query.get('type')) }); }
      if (!seg[2] && method === 'POST') { if (!need('system:dict:add')) return; return write(() => state.createDictData(user, body)); }
      if (seg[2] && method === 'DELETE') { if (!need('system:dict:remove')) return; return write(() => state.removeDictData(user, seg[2])); }
    }
  }

  /* ── 参数 ── */
  if (seg[0] === 'configs') {
    if (!seg[1] && method === 'GET') { if (!need('system:config:list')) return; return json(res, 200, { configs: state.configs() }); }
    if (!seg[1] && method === 'POST') { if (!need('system:config:add')) return; return write(() => state.createConfig(user, body)); }
    if (seg[1] && method === 'PUT') { if (!need('system:config:edit')) return; return write(() => state.updateConfig(user, seg[1], body)); }
    if (seg[1] && method === 'DELETE') { if (!need('system:config:remove')) return; return write(() => state.removeConfig(user, seg[1])); }
  }

  /* ── 监控日志 ── */
  if (seg[0] === 'monitor') {
    if (seg[1] === 'oper-logs') {
      if (seg[2] === 'stats' && method === 'GET') { if (!need('monitor:operlog:list')) return; return json(res, 200, state.operStats(query.get('range'))); }
      if (seg[2] === 'timeline' && method === 'GET') { if (!need('monitor:operlog:list')) return; return json(res, 200, state.operTimeline(query.get('date'))); }
      if (seg[2] === 'export' && method === 'GET') { if (!need('monitor:operlog:list')) return; res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="oper-logs.csv"' }); return res.end('\ufeff' + state.exportOperLogs(q)); }
      if (!seg[2] && method === 'GET') { if (!need('monitor:operlog:list')) return; return json(res, 200, state.operLogs(q)); }
      if (!seg[2] && method === 'DELETE') { if (!need('monitor:operlog:remove')) return; return write(() => state.clearOperLogs(user)); }
      if (seg[2] && method === 'DELETE') { if (!need('monitor:operlog:remove')) return; return write(() => state.deleteOperLog(user, seg[2])); }
    }
    if (seg[1] === 'login-logs') {
      if (seg[2] === 'stats' && method === 'GET') { if (!need('monitor:loginlog:list')) return; return json(res, 200, state.loginStats(query.get('range'))); }
      if (seg[2] === 'heatmap' && method === 'GET') { if (!need('monitor:loginlog:list')) return; return json(res, 200, state.loginHeatmap(query.get('days'))); }
      if (seg[2] === 'export' && method === 'GET') { if (!need('monitor:loginlog:list')) return; res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="login-logs.csv"' }); return res.end('\ufeff' + state.exportLoginLogs(q)); }
      if (!seg[2] && method === 'GET') { if (!need('monitor:loginlog:list')) return; return json(res, 200, state.loginLogs(q)); }
      if (!seg[2] && method === 'DELETE') { if (!need('monitor:loginlog:remove')) return; return write(() => state.clearLoginLogs(user)); }
      if (seg[2] && method === 'DELETE') { if (!need('monitor:loginlog:remove')) return; return write(() => state.deleteLoginLog(user, seg[2])); }
    }
  }

  /* ── 代码生成器 ── */
  if (seg[0] === 'tool' && seg[1] === 'gen') {
    if (seg[2] === 'tables' && !seg[3] && method === 'GET') { if (!need('tool:gen:list')) return; return json(res, 200, { tables: state.genTables(query.get('keyword')) }); }
    if (seg[2] === 'importable' && method === 'GET') { if (!need('tool:gen:list')) return; return json(res, 200, { tables: state.genImportable(query.get('keyword')) }); }
    if (seg[2] === 'import' && method === 'POST') { if (!need('tool:gen:edit')) return; return write(() => state.genImport(user, body.tableNames)); }
    if (seg[2] === 'columns' && method === 'GET') { if (!need('tool:gen:list')) return; return json(res, 200, { columns: state.genColumns(query.get('tableId')) }); }
    if (seg[2] === 'preview' && method === 'GET') { if (!need('tool:gen:list')) return; return write(() => state.genPreview(query.get('tableId'))); }
    if (seg[2] === 'tables' && seg[3] && method === 'PUT') { if (!need('tool:gen:edit')) return; return write(() => state.genUpdateTable(user, seg[3], body)); }
    if (seg[2] === 'download' && method === 'GET') {
      if (!need('tool:gen:list')) return;
      try {
        const files = state.genFiles(query.get('tableId'));
        const zip = makeZip(files);
        res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="scaffold-code.zip"' });
        return res.end(Buffer.from(zip));
      } catch (e) { return json(res, 400, { error: e.message }); }
    }
  }

  return json(res, 404, { error: 'unknown route' });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api')) return handleApi(req, res, url.pathname, url.searchParams);
  return serveStatic(res, url.pathname);
});
server.listen(PORT, () => {
  console.log(`scaffold-master 内化演示已启动：http://localhost:${PORT}`);
  console.log('演示账号（口令均 admin123）：admin=超级管理员(全部) / chensy=系统管理员(本部门及以下) / wumin=业务管理员(本部门)');
});