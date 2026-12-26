/**
 * cooladmin · 系统管理域路由（从 server.ts 的 handler 按内聚职责拆出）。
 * 覆盖：用户、部门/仪表盘、菜单、角色、参数、请求日志。
 * 每个处理器命中并已写出响应（含权限拒绝/校验失败）返回 true，未命中返回 false；
 * 请求级依赖经 ctx 注入（req/res/p/method/q/user/guard），共享工具与数据直接 import。
 */
import {
  USERS, DEPTS, DASHBOARD, MENUS, ROLES, PARAMS, LOGS,
} from './data.ts';
import {
  ok, fail, readBody, assignFields, asText, asNumberList, now, nextId, asIds, sortByOrder,
  addLog, recycle, getLogKeep, setLogKeep,
} from './server-shared.ts';
import type { RouteContext } from './types.d.ts';

async function handleUserRoutes(ctx: RouteContext): Promise<boolean> {
  const { res, req, p, method, q, user, guard } = ctx;
  if (p === '/admin-api/base/sys/user/list' && method === 'GET') {
    if (!guard('base:sys:user:page')) return true;
    const kw = (q.keyWord || '').trim();
    const list = USERS.map(({ password, ...u }) => ({ ...u, createTime: u.createTime || '2025-01-01 00:00:00' }))
      .filter((u) => !kw || u.username.includes(kw) || u.nickName.includes(kw) || u.name.includes(kw));
    ok(res, { list, total: list.length });
    return true;
  }
  if (p === '/admin-api/base/sys/user/add' && method === 'POST') {
    if (!guard('base:sys:user:add')) return true;
    const body = await readBody(req);
    if (!body.username) { fail(res, '用户名不能为空'); return true; }
    if (USERS.some((u) => u.username === body.username)) { fail(res, '用户已存在'); return true; }
    const id = nextId(USERS);
    const username = asText(body.username);
    USERS.push({ id, username, password: asText(body.password) || '123456', nickName: asText(body.nickName) || username, name: asText(body.name) || username, avatar: '', roleIds: asNumberList(body.roleIds, [3]), departmentId: Number(body.departmentId || 1), status: 1, createTime: now() });
    addLog(user, p, body);
    ok(res, { id });
    return true;
  }
  if (p === '/admin-api/base/sys/user/update' && method === 'POST') {
    if (!guard('base:sys:user:update')) return true;
    const body = await readBody(req);
    const u = USERS.find((x) => x.id === Number(body.id));
    if (!u) { fail(res, '用户不存在'); return true; }
    assignFields(u, body, ['nickName', 'name', 'departmentId', 'roleIds', 'status', 'avatar']);
    addLog(user, p, body);
    ok(res);
    return true;
  }
  if (p === '/admin-api/base/sys/user/delete' && method === 'POST') {
    if (!guard('base:sys:user:delete')) return true;
    const body = await readBody(req);
    const ids = asIds(body);
    for (const id of ids) {
      const i = USERS.findIndex((x) => x.id === Number(id));
      const row = i >= 0 ? USERS[i] : undefined;
      if (row && row.username !== 'admin') USERS.splice(i, 1);
    }
    addLog(user, p, body);
    ok(res);
    return true;
  }
  if (p === '/admin-api/base/sys/user/move' && method === 'POST') {
    if (!guard('base:sys:user:move')) return true;
    const body = await readBody(req);
    for (const id of asIds(body)) { const u = USERS.find((x) => x.id === Number(id)); if (u) u.departmentId = Number(body.departmentId); }
    ok(res);
    return true;
  }
  return false;
}

async function handleDeptDashboardRoutes(ctx: RouteContext): Promise<boolean> {
  const { res, p, method } = ctx;
  if (p === '/admin-api/base/sys/dept/list' && method === 'GET') {
    ok(res, { list: DEPTS });
    return true;
  }
  if (p === '/admin-api/base/sys/dashboard' && method === 'GET') {
    ok(res, DASHBOARD);
    return true;
  }
  return false;
}

async function handleMenuRoutes(ctx: RouteContext): Promise<boolean> {
  const { res, req, p, method, q, user, guard } = ctx;
  if (p === '/admin-api/base/sys/menu/list' && method === 'GET') {
    if (!guard('base:sys:menu:page')) return true;
    const kw = (q.name || '').trim();
    const list = kw ? MENUS.filter((m) => m.name.includes(kw)) : MENUS;
    ok(res, { list: sortByOrder(list), total: list.length });
    return true;
  }
  if (p === '/admin-api/base/sys/menu/add' && method === 'POST') {
    if (!guard('base:sys:menu:add')) return true;
    const body = await readBody(req);
    if (!body.name) { fail(res, '名称不能为空'); return true; }
    const id = nextId(MENUS);
    MENUS.push({ id, parentId: body.parentId ? Number(body.parentId) : null, name: asText(body.name), router: asText(body.router), viewPath: asText(body.viewPath), perms: asText(body.perms) || null, type: Number(body.type ?? 1), icon: asText(body.icon), orderNum: Number(body.orderNum ?? 0), isShow: body.isShow !== false, keepAlive: body.keepAlive !== false });
    addLog(user, p, body);
    ok(res, { id });
    return true;
  }
  if (p === '/admin-api/base/sys/menu/update' && method === 'POST') {
    if (!guard('base:sys:menu:update')) return true;
    const body = await readBody(req);
    const m = MENUS.find((x) => x.id === Number(body.id));
    if (!m) { fail(res, '菜单不存在'); return true; }
    assignFields(m, body, ['name', 'router', 'viewPath', 'perms', 'type', 'icon', 'orderNum', 'isShow', 'keepAlive', 'parentId']);
    addLog(user, p, body);
    ok(res);
    return true;
  }
  if (p === '/admin-api/base/sys/menu/delete' && method === 'POST') {
    if (!guard('base:sys:menu:delete')) return true;
    const body = await readBody(req);
    for (const id of asIds(body)) {
      const n = Number(id);
      if (MENUS.some((m) => m.parentId === n)) { fail(res, '请先删除子菜单'); return true; }
      const i = MENUS.findIndex((m) => m.id === n);
      if (i >= 0) MENUS.splice(i, 1);
    }
    addLog(user, p, body);
    ok(res);
    return true;
  }
  return false;
}

async function handleRoleRoutes(ctx: RouteContext): Promise<boolean> {
  const { res, req, p, method, q, user, guard } = ctx;
  if (p === '/admin-api/base/sys/role/list' && method === 'GET') {
    if (!guard('base:sys:role:page')) return true;
    const kw = (q.name || '').trim();
    const list = ROLES.filter((r) => !kw || r.name.includes(kw));
    ok(res, { list, total: list.length });
    return true;
  }
  if (p === '/admin-api/base/sys/role/add' && method === 'POST') {
    if (!guard('base:sys:role:add')) return true;
    const body = await readBody(req);
    if (!body.name || !body.label) { fail(res, '名称与标识不能为空'); return true; }
    if (ROLES.some((r) => r.label === body.label)) { fail(res, '标识已存在'); return true; }
    const id = nextId(ROLES);
    ROLES.push({ id, name: asText(body.name), label: asText(body.label), remark: asText(body.remark), menuIdList: asNumberList(body.menuIdList, []), departmentIdList: [], createTime: now(), updateTime: now() });
    addLog(user, p, body);
    ok(res, { id });
    return true;
  }
  if (p === '/admin-api/base/sys/role/update' && method === 'POST') {
    if (!guard('base:sys:role:update')) return true;
    const body = await readBody(req);
    const r = ROLES.find((x) => x.id === Number(body.id));
    if (!r) { fail(res, '角色不存在'); return true; }
    assignFields(r, body, ['name', 'label', 'remark', 'menuIdList']);
    r.updateTime = now();
    addLog(user, p, body);
    ok(res);
    return true;
  }
  if (p === '/admin-api/base/sys/role/delete' && method === 'POST') {
    if (!guard('base:sys:role:delete')) return true;
    const body = await readBody(req);
    for (const id of asIds(body)) {
      const i = ROLES.findIndex((r) => r.id === Number(id));
      const row = i >= 0 ? ROLES[i] : undefined;
      if (row && row.label !== 'admin') ROLES.splice(i, 1);
    }
    addLog(user, p, body);
    ok(res);
    return true;
  }
  return false;
}

async function handleParamRoutes(ctx: RouteContext): Promise<boolean> {
  const { res, req, p, method, q, user, guard } = ctx;
  if (p === '/admin-api/base/sys/param/list' && method === 'GET') {
    if (!guard('base:sys:param:page')) return true;
    const kw = (q.name || '').trim();
    const dt = q.dataType === undefined || q.dataType === '' ? null : Number(q.dataType);
    const list = PARAMS.filter((x) => (!kw || x.name.includes(kw) || x.keyName.includes(kw)) && (dt === null || x.dataType === dt));
    ok(res, { list, total: list.length });
    return true;
  }
  if (p === '/admin-api/base/sys/param/add' && method === 'POST') {
    if (!guard('base:sys:param:add')) return true;
    const body = await readBody(req);
    if (!body.name || !body.keyName) { fail(res, '名称与键名不能为空'); return true; }
    const id = nextId(PARAMS);
    PARAMS.push({ id, name: asText(body.name), keyName: asText(body.keyName), data: asText(body.data), dataType: Number(body.dataType ?? 0), remark: asText(body.remark), createTime: now() });
    addLog(user, p, body);
    ok(res, { id });
    return true;
  }
  if (p === '/admin-api/base/sys/param/update' && method === 'POST') {
    if (!guard('base:sys:param:update')) return true;
    const body = await readBody(req);
    const x = PARAMS.find((i) => i.id === Number(body.id));
    if (!x) { fail(res, '参数不存在'); return true; }
    assignFields(x, body, ['name', 'keyName', 'data', 'dataType', 'remark']);
    addLog(user, p, body);
    ok(res);
    return true;
  }
  if (p === '/admin-api/base/sys/param/delete' && method === 'POST') {
    if (!guard('base:sys:param:delete')) return true;
    const body = await readBody(req);
    for (const id of asIds(body)) {
      const i = PARAMS.findIndex((x) => x.id === Number(id));
      const row = i >= 0 ? PARAMS[i] : undefined;
      if (row) { recycle(user, p, row, { id: row.id }); PARAMS.splice(i, 1); }
    }
    addLog(user, p, body);
    ok(res);
    return true;
  }
  return false;
}

async function handleLogRoutes(ctx: RouteContext): Promise<boolean> {
  const { res, req, p, method, q, user, guard } = ctx;
  if (p === '/admin-api/base/sys/log/list' && method === 'GET') {
    if (!guard('base:sys:log:page')) return true;
    const kw = (q.keyWord || '').trim();
    const list = LOGS.filter((l) => !kw || l.action.includes(kw) || l.name.includes(kw) || l.params.includes(kw) || l.ip.includes(kw));
    ok(res, { list, total: list.length, keep: getLogKeep() });
    return true;
  }
  if (p === '/admin-api/base/sys/log/clear' && method === 'POST') {
    if (!guard('base:sys:log:clear')) return true;
    LOGS.length = 0;
    addLog(user, p, {});
    ok(res);
    return true;
  }
  if (p === '/admin-api/base/sys/log/keep' && method === 'POST') {
    if (!guard('base:sys:log:page')) return true;
    const body = await readBody(req);
    const keep = Math.max(1, Number(body.keep) || 31);
    setLogKeep(keep);
    ok(res, { keep: getLogKeep() });
    return true;
  }
  return false;
}

const SYSTEM_HANDLERS: Array<(ctx: RouteContext) => boolean | Promise<boolean>> = [
  handleUserRoutes,
  handleDeptDashboardRoutes,
  handleMenuRoutes,
  handleRoleRoutes,
  handleParamRoutes,
  handleLogRoutes,
];

/** 分发系统管理域路由；任一处理器已响应即返回 true，全部未命中返回 false。 */
export async function dispatchSystemRoutes(ctx: RouteContext): Promise<boolean> {
  for (const handle of SYSTEM_HANDLERS) {
    if (await handle(ctx)) return true;
  }
  return false;
}
