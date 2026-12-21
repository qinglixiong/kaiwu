/**
 * 内化版 CoolAdmin · HTTP 服务（Node 原生，零依赖）。
 * 接口命名沿用 cool-admin：/admin-api/base/open/login、/admin-api/base/comm/permmenu 等。
 * 权限判定全部走 D09 内核（permissionViewOf → collectPerms/visibleMenus/buildMenuTree）。
 * 内存态演示：所有增删改查/清空/恢复/上传/开关都在进程内生效，重启即还原种子。
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  MENUS, ROLES, USERS, DEPTS, DASHBOARD, PARAMS, LOGS, LOG_KEEP_DAYS, TASKS,
  DICT_TYPES, DICT_ITEMS, SPACES, FILES, RECYCLE, PLUGINS, APP_USERS, CRUD_DEMOS,
  permissionViewOf, rolesOfUser,
} from './data.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const A10 = join(HERE, '../../../skeleton/A_client/A10_design_system');
const PUBLIC_DIR = join(HERE, 'public');
const PORT = Number(process.env.PORT || 8791);
const MIME = { '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.html': 'text/html; charset=utf-8' };

const sessions = new Map(); // token -> userId
const captchas = new Map(); // captchaId -> code
let logKeep = LOG_KEEP_DAYS;

function json(res, code, message, data) {
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ code, message, data }));
}
const ok = (res, data = null) => json(res, 1000, 'success', data);
const fail = (res, message = '操作失败') => json(res, 1001, message, null);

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

const now = () => {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().replace('T', ' ').slice(0, 19);
};
const nextId = (list) => Math.max(0, ...list.map((x) => Number(x.id) || 0)) + 1;
const asIds = (body) => (Array.isArray(body.ids) ? body.ids : body.id != null ? [body.id] : []);
const sortByOrder = (list) => [...list].sort((a, b) => (a.orderNum || 0) - (b.orderNum || 0) || a.id - b.id);

function addLog(user, action, params) {
  LOGS.unshift({ id: nextId(LOGS), userId: user.id, name: user.nickName || user.username, action, params: JSON.stringify(params || {}), ip: '127.0.0.1', createTime: now() });
  if (LOGS.length > 200) LOGS.length = 200;
}
function recycle(user, action, data, params) {
  RECYCLE.unshift({ id: nextId(RECYCLE), userId: user.id, name: user.nickName || user.username, data: JSON.stringify(data), url: action, params: JSON.stringify(params || {}), count: asIds(params || {}).length || 1, createTime: now() });
}

export function createAppServer() {
  return createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const p = url.pathname;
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

    /* ============ 系统管理 · 用户列表（/sys/user） ============ */
    if (p === '/admin-api/base/sys/user/list' && method === 'GET') {
      if (!guard('base:sys:user:page')) return;
      const kw = (q.keyWord || '').trim();
      const list = USERS.map(({ password, ...u }) => ({ ...u, createTime: u.createTime || '2025-01-01 00:00:00' }))
        .filter((u) => !kw || u.username.includes(kw) || u.nickName.includes(kw) || u.name.includes(kw));
      return ok(res, { list, total: list.length });
    }
    if (p === '/admin-api/base/sys/user/add' && method === 'POST') {
      if (!guard('base:sys:user:add')) return;
      const body = await readBody(req);
      if (!body.username) return fail(res, '用户名不能为空');
      if (USERS.some((u) => u.username === body.username)) return fail(res, '用户已存在');
      const id = nextId(USERS);
      USERS.push({ id, username: body.username, password: body.password || '123456', nickName: body.nickName || body.username, name: body.name || body.username, avatar: '', roleIds: body.roleIds || [3], departmentId: body.departmentId || 1, status: 1, createTime: now() });
      addLog(user, p, body);
      return ok(res, { id });
    }
    if (p === '/admin-api/base/sys/user/update' && method === 'POST') {
      if (!guard('base:sys:user:update')) return;
      const body = await readBody(req);
      const u = USERS.find((x) => x.id === Number(body.id));
      if (!u) return fail(res, '用户不存在');
      for (const k of ['nickName', 'name', 'departmentId', 'roleIds', 'status', 'avatar']) if (body[k] !== undefined) u[k] = body[k];
      addLog(user, p, body);
      return ok(res);
    }
    if (p === '/admin-api/base/sys/user/delete' && method === 'POST') {
      if (!guard('base:sys:user:delete')) return;
      const body = await readBody(req);
      const ids = asIds(body);
      for (const id of ids) {
        const i = USERS.findIndex((x) => x.id === Number(id));
        if (i >= 0 && USERS[i].username !== 'admin') USERS.splice(i, 1);
      }
      addLog(user, p, body);
      return ok(res);
    }
    if (p === '/admin-api/base/sys/user/move' && method === 'POST') {
      if (!guard('base:sys:user:move')) return;
      const body = await readBody(req);
      for (const id of asIds(body)) { const u = USERS.find((x) => x.id === Number(id)); if (u) u.departmentId = body.departmentId; }
      return ok(res);
    }
    if (p === '/admin-api/base/sys/dept/list' && method === 'GET') {
      return ok(res, { list: DEPTS });
    }
    if (p === '/admin-api/base/sys/dashboard' && method === 'GET') {
      return ok(res, DASHBOARD);
    }

    /* ============ 系统管理 · 菜单列表（/sys/menu） ============ */
    if (p === '/admin-api/base/sys/menu/list' && method === 'GET') {
      if (!guard('base:sys:menu:page')) return;
      const kw = (q.name || '').trim();
      const list = kw ? MENUS.filter((m) => m.name.includes(kw)) : MENUS;
      return ok(res, { list: sortByOrder(list), total: list.length });
    }
    if (p === '/admin-api/base/sys/menu/add' && method === 'POST') {
      if (!guard('base:sys:menu:add')) return;
      const body = await readBody(req);
      if (!body.name) return fail(res, '名称不能为空');
      const id = nextId(MENUS);
      MENUS.push({ id, parentId: body.parentId || null, name: body.name, router: body.router || '', viewPath: body.viewPath || '', perms: body.perms || null, type: Number(body.type ?? 1), icon: body.icon || '', orderNum: Number(body.orderNum ?? 0), isShow: body.isShow !== false, keepAlive: body.keepAlive !== false });
      addLog(user, p, body);
      return ok(res, { id });
    }
    if (p === '/admin-api/base/sys/menu/update' && method === 'POST') {
      if (!guard('base:sys:menu:update')) return;
      const body = await readBody(req);
      const m = MENUS.find((x) => x.id === Number(body.id));
      if (!m) return fail(res, '菜单不存在');
      for (const k of ['name', 'router', 'viewPath', 'perms', 'type', 'icon', 'orderNum', 'isShow', 'keepAlive', 'parentId']) if (body[k] !== undefined) m[k] = body[k];
      addLog(user, p, body);
      return ok(res);
    }
    if (p === '/admin-api/base/sys/menu/delete' && method === 'POST') {
      if (!guard('base:sys:menu:delete')) return;
      const body = await readBody(req);
      for (const id of asIds(body)) {
        const n = Number(id);
        if (MENUS.some((m) => m.parentId === n)) return fail(res, '请先删除子菜单');
        const i = MENUS.findIndex((m) => m.id === n);
        if (i >= 0) MENUS.splice(i, 1);
      }
      addLog(user, p, body);
      return ok(res);
    }

    /* ============ 系统管理 · 角色列表（/sys/role） ============ */
    if (p === '/admin-api/base/sys/role/list' && method === 'GET') {
      if (!guard('base:sys:role:page')) return;
      const kw = (q.name || '').trim();
      const list = ROLES.filter((r) => !kw || r.name.includes(kw));
      return ok(res, { list, total: list.length });
    }
    if (p === '/admin-api/base/sys/role/add' && method === 'POST') {
      if (!guard('base:sys:role:add')) return;
      const body = await readBody(req);
      if (!body.name || !body.label) return fail(res, '名称与标识不能为空');
      if (ROLES.some((r) => r.label === body.label)) return fail(res, '标识已存在');
      const id = nextId(ROLES);
      ROLES.push({ id, name: body.name, label: body.label, remark: body.remark || '', menuIdList: body.menuIdList || [], departmentIdList: [], createTime: now(), updateTime: now() });
      addLog(user, p, body);
      return ok(res, { id });
    }
    if (p === '/admin-api/base/sys/role/update' && method === 'POST') {
      if (!guard('base:sys:role:update')) return;
      const body = await readBody(req);
      const r = ROLES.find((x) => x.id === Number(body.id));
      if (!r) return fail(res, '角色不存在');
      for (const k of ['name', 'label', 'remark', 'menuIdList']) if (body[k] !== undefined) r[k] = body[k];
      r.updateTime = now();
      addLog(user, p, body);
      return ok(res);
    }
    if (p === '/admin-api/base/sys/role/delete' && method === 'POST') {
      if (!guard('base:sys:role:delete')) return;
      const body = await readBody(req);
      for (const id of asIds(body)) {
        const i = ROLES.findIndex((r) => r.id === Number(id));
        if (i >= 0 && ROLES[i].label !== 'admin') ROLES.splice(i, 1);
      }
      addLog(user, p, body);
      return ok(res);
    }

    /* ============ 参数配置 · 参数列表（/sys/param） ============ */
    if (p === '/admin-api/base/sys/param/list' && method === 'GET') {
      if (!guard('base:sys:param:page')) return;
      const kw = (q.name || '').trim();
      const dt = q.dataType === undefined || q.dataType === '' ? null : Number(q.dataType);
      const list = PARAMS.filter((x) => (!kw || x.name.includes(kw) || x.keyName.includes(kw)) && (dt === null || x.dataType === dt));
      return ok(res, { list, total: list.length });
    }
    if (p === '/admin-api/base/sys/param/add' && method === 'POST') {
      if (!guard('base:sys:param:add')) return;
      const body = await readBody(req);
      if (!body.name || !body.keyName) return fail(res, '名称与键名不能为空');
      const id = nextId(PARAMS);
      PARAMS.push({ id, name: body.name, keyName: body.keyName, data: body.data || '', dataType: Number(body.dataType ?? 0), remark: body.remark || '', createTime: now() });
      addLog(user, p, body);
      return ok(res, { id });
    }
    if (p === '/admin-api/base/sys/param/update' && method === 'POST') {
      if (!guard('base:sys:param:update')) return;
      const body = await readBody(req);
      const x = PARAMS.find((i) => i.id === Number(body.id));
      if (!x) return fail(res, '参数不存在');
      for (const k of ['name', 'keyName', 'data', 'dataType', 'remark']) if (body[k] !== undefined) x[k] = body[k];
      addLog(user, p, body);
      return ok(res);
    }
    if (p === '/admin-api/base/sys/param/delete' && method === 'POST') {
      if (!guard('base:sys:param:delete')) return;
      const body = await readBody(req);
      for (const id of asIds(body)) {
        const i = PARAMS.findIndex((x) => x.id === Number(id));
        if (i >= 0) { recycle(user, p, PARAMS[i], { id: PARAMS[i].id }); PARAMS.splice(i, 1); }
      }
      addLog(user, p, body);
      return ok(res);
    }

    /* ============ 监控管理 · 请求日志（/sys/log） ============ */
    if (p === '/admin-api/base/sys/log/list' && method === 'GET') {
      if (!guard('base:sys:log:page')) return;
      const kw = (q.keyWord || '').trim();
      const list = LOGS.filter((l) => !kw || l.action.includes(kw) || l.name.includes(kw) || l.params.includes(kw) || l.ip.includes(kw));
      return ok(res, { list, total: list.length, keep: logKeep });
    }
    if (p === '/admin-api/base/sys/log/clear' && method === 'POST') {
      if (!guard('base:sys:log:clear')) return;
      LOGS.length = 0;
      addLog(user, p, {});
      return ok(res);
    }
    if (p === '/admin-api/base/sys/log/keep' && method === 'POST') {
      if (!guard('base:sys:log:page')) return;
      const body = await readBody(req);
      logKeep = Math.max(1, Number(body.keep) || 31);
      return ok(res, { keep: logKeep });
    }

    /* ============ 任务管理 · 任务列表（/task/list） ============ */
    if (p === '/admin-api/task/info/list' && method === 'GET') {
      if (!guard('task:info:page')) return;
      return ok(res, { list: TASKS, total: TASKS.length });
    }
    if (p === '/admin-api/task/info/add' && method === 'POST') {
      if (!guard('task:info:add')) return;
      const body = await readBody(req);
      if (!body.name || !body.service) return fail(res, '名称与执行服务不能为空');
      const id = nextId(TASKS);
      TASKS.push({ id, name: body.name, service: body.service, taskType: Number(body.taskType ?? 0), cron: body.cron || '', every: Number(body.every || 0), status: 0, createTime: now() });
      addLog(user, p, body);
      return ok(res, { id });
    }
    if (p === '/admin-api/task/info/update' && method === 'POST') {
      if (!guard('task:info:update')) return;
      const body = await readBody(req);
      const t = TASKS.find((x) => x.id === Number(body.id));
      if (!t) return fail(res, '任务不存在');
      for (const k of ['name', 'service', 'taskType', 'cron', 'every', 'status']) if (body[k] !== undefined) t[k] = body[k];
      addLog(user, p, body);
      return ok(res);
    }
    if (p === '/admin-api/task/info/start' && method === 'POST') {
      if (!guard('task:info:update')) return;
      const body = await readBody(req);
      const t = TASKS.find((x) => x.id === Number(body.id));
      if (!t) return fail(res, '任务不存在');
      t.status = 1;
      addLog(user, p, body);
      return ok(res);
    }
    if (p === '/admin-api/task/info/stop' && method === 'POST') {
      if (!guard('task:info:update')) return;
      const body = await readBody(req);
      const t = TASKS.find((x) => x.id === Number(body.id));
      if (!t) return fail(res, '任务不存在');
      t.status = 0;
      addLog(user, p, body);
      return ok(res);
    }
    if (p === '/admin-api/task/info/delete' && method === 'POST') {
      if (!guard('task:info:delete')) return;
      const body = await readBody(req);
      for (const id of asIds(body)) { const i = TASKS.findIndex((x) => x.id === Number(id)); if (i >= 0) TASKS.splice(i, 1); }
      addLog(user, p, body);
      return ok(res);
    }

    /* ============ 数据管理 · 字典管理（/dict/list） ============ */
    if (p === '/admin-api/dict/type/list' && method === 'GET') {
      if (!guard('dict:info:page')) return;
      const kw = (q.name || '').trim();
      return ok(res, { list: DICT_TYPES.filter((t) => !kw || t.name.includes(kw) || t.key.includes(kw)), total: DICT_TYPES.length });
    }
    if (p === '/admin-api/dict/type/add' && method === 'POST') {
      if (!guard('dict:type:add')) return;
      const body = await readBody(req);
      if (!body.name || !body.key) return fail(res, '名称与键不能为空');
      const id = nextId(DICT_TYPES);
      DICT_TYPES.push({ id, name: body.name, key: body.key, createTime: now() });
      return ok(res, { id });
    }
    if (p === '/admin-api/dict/info/list' && method === 'GET') {
      if (!guard('dict:info:page')) return;
      const typeId = Number(q.typeId || 0);
      const kw = (q.name || '').trim();
      const list = DICT_ITEMS.filter((i) => i.typeId === typeId && (!kw || i.name.includes(kw))).sort((a, b) => a.orderNum - b.orderNum || a.id - b.id);
      return ok(res, { list, total: list.length });
    }
    if (p === '/admin-api/dict/info/add' && method === 'POST') {
      if (!guard('dict:info:add')) return;
      const body = await readBody(req);
      if (!body.name) return fail(res, '名称不能为空');
      const id = nextId(DICT_ITEMS);
      DICT_ITEMS.push({ id, typeId: Number(body.typeId || 1), name: body.name, value: body.value || '', orderNum: Number(body.orderNum ?? 0), parentId: null, createTime: now() });
      addLog(user, p, body);
      return ok(res, { id });
    }
    if (p === '/admin-api/dict/info/update' && method === 'POST') {
      if (!guard('dict:info:update')) return;
      const body = await readBody(req);
      const x = DICT_ITEMS.find((i) => i.id === Number(body.id));
      if (!x) return fail(res, '字典项不存在');
      for (const k of ['name', 'value', 'orderNum']) if (body[k] !== undefined) x[k] = k === 'orderNum' ? Number(body[k]) : body[k];
      addLog(user, p, body);
      return ok(res);
    }
    if (p === '/admin-api/dict/info/delete' && method === 'POST') {
      if (!guard('dict:info:delete')) return;
      const body = await readBody(req);
      for (const id of asIds(body)) { const i = DICT_ITEMS.findIndex((x) => x.id === Number(id)); if (i >= 0) DICT_ITEMS.splice(i, 1); }
      addLog(user, p, body);
      return ok(res);
    }

    /* ============ 数据管理 · 文件管理（/upload/list） ============ */
    if (p === '/admin-api/space/type/list' && method === 'GET') {
      if (!guard('space:info:page')) return;
      return ok(res, { list: SPACES, total: SPACES.length });
    }
    if (p === '/admin-api/space/info/list' && method === 'GET') {
      if (!guard('space:info:page')) return;
      const spaceId = Number(q.spaceId || 1);
      const kw = (q.name || '').trim();
      const list = FILES.filter((f) => f.spaceId === spaceId && (!kw || f.name.includes(kw)));
      return ok(res, { list, total: list.length });
    }
    if (p === '/admin-api/space/info/upload' && method === 'POST') {
      if (!guard('space:info:add')) return;
      const body = await readBody(req);
      const id = nextId(FILES);
      FILES.unshift({ id, spaceId: Number(body.spaceId || 1), name: body.name || `upload-${id}`, ext: (body.ext || 'JPG').toUpperCase(), size: Number(body.size || 86210), url: '', err: true, createTime: now() });
      addLog(user, p, body);
      return ok(res, { id });
    }
    if (p === '/admin-api/space/info/delete' && method === 'POST') {
      if (!guard('space:info:delete')) return;
      const body = await readBody(req);
      for (const id of asIds(body)) { const i = FILES.findIndex((x) => x.id === Number(id)); if (i >= 0) FILES.splice(i, 1); }
      addLog(user, p, body);
      return ok(res);
    }

    /* ============ 数据管理 · 数据回收站（/recycle/data） ============ */
    if (p === '/admin-api/recycle/data/list' && method === 'GET') {
      if (!guard('recycle:data:page')) return;
      return ok(res, { list: RECYCLE, total: RECYCLE.length });
    }
    if (p === '/admin-api/recycle/data/restore' && method === 'POST') {
      if (!guard('recycle:data:restore')) return;
      const body = await readBody(req);
      const ids = asIds(body);
      let restored = 0;
      for (const id of ids) {
        const i = RECYCLE.findIndex((x) => x.id === Number(id));
        if (i < 0) continue;
        const item = RECYCLE[i];
        try {
          const data = JSON.parse(item.data);
          if (item.url.includes('/param/delete')) { if (!PARAMS.some((x) => x.id === data.id)) PARAMS.push({ remark: '', createTime: now(), ...data, dataType: data.dataType ?? 0 }); restored += 1; }
          else restored += 1;
        } catch { restored += 1; }
        RECYCLE.splice(i, 1);
      }
      addLog(user, p, body);
      return ok(res, { restored });
    }

    /* ============ 扩展管理 · 插件列表（/helper/plugins） ============ */
    if (p === '/admin-api/helper/plugin/list' && method === 'GET') {
      if (!guard('helper:plugin:page')) return;
      const type = q.type || 'installed';
      const kw = (q.keyWord || '').trim();
      let list = PLUGINS.filter((x) => !kw || x.name.includes(kw) || (x.title || '').includes(kw));
      if (type === 'installed') list = list.filter((x) => x.installed);
      if (type === 'dev') list = [];
      return ok(res, { list: list.map((x) => ({ ...x })), total: list.length });
    }
    if (p === '/admin-api/helper/plugin/status' && method === 'POST') {
      if (!guard('helper:plugin:update')) return;
      const body = await readBody(req);
      const x = PLUGINS.find((i) => i.id === body.id);
      if (!x) return fail(res, '插件不存在');
      x.status = Number(body.status) ? 1 : 0;
      addLog(user, p, body);
      return ok(res);
    }
    if (p === '/admin-api/helper/plugin/delete' && method === 'POST') {
      if (!guard('helper:plugin:delete')) return;
      const body = await readBody(req);
      const i = PLUGINS.findIndex((x) => x.id === body.id);
      if (i >= 0) { recycle(user, p, PLUGINS[i], body); PLUGINS.splice(i, 1); }
      addLog(user, p, body);
      return ok(res);
    }

    /* ============ 用户管理 · 应用用户列表（/user/list） ============ */
    if (p === '/admin-api/user/info/list' && method === 'GET') {
      if (!guard('user:info:page')) return;
      const kw = (q.keyWord || '').trim();
      const list = APP_USERS.filter((u) =>
        (q.status === undefined || q.status === '' || String(u.status) === q.status) &&
        (q.gender === undefined || q.gender === '' || String(u.gender) === q.gender) &&
        (q.loginType === undefined || q.loginType === '' || u.loginType === q.loginType) &&
        (!kw || u.nickname.includes(kw) || u.phone.includes(kw)));
      return ok(res, { list, total: list.length });
    }
    if (p === '/admin-api/user/info/update' && method === 'POST') {
      if (!guard('user:info:update')) return;
      const body = await readBody(req);
      const u = APP_USERS.find((x) => x.id === Number(body.id));
      if (!u) return fail(res, '用户不存在');
      for (const k of ['nickname', 'phone', 'gender', 'status', 'loginType']) if (body[k] !== undefined) u[k] = k === 'gender' || k === 'status' ? Number(body[k]) : body[k];
      addLog(user, p, body);
      return ok(res);
    }
    if (p === '/admin-api/user/info/delete' && method === 'POST') {
      if (!guard('user:info:delete')) return;
      const body = await readBody(req);
      for (const id of asIds(body)) {
        const i = APP_USERS.findIndex((x) => x.id === Number(id));
        if (i >= 0) { recycle(user, p, APP_USERS[i], { id: APP_USERS[i].id }); APP_USERS.splice(i, 1); }
      }
      addLog(user, p, body);
      return ok(res);
    }

    /* ============ 框架教程 · crud 示例（/demo/crud） ============ */
    if (p === '/admin-api/demo/crud/get' && method === 'GET') {
      return ok(res, CRUD_DEMOS);
    }

    return json(res, 404, 'not found', null);
  });
}

if (process.argv[1] && process.argv[1].endsWith('server.mjs')) {
  const server = createAppServer();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`内化版 CoolAdmin 已启动：http://localhost:${PORT}`);
    console.log('演示账号：admin/123456（超管）、operation/123456（运营）、user/123456（普通用户）；验证码见登录框');
  });
}