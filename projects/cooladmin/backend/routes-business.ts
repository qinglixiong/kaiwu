/**
 * cooladmin · 业务数据域路由（从 server.ts 的 handler 按内聚职责拆出）。
 * 覆盖：任务、字典、空间文件、数据回收站、插件、应用用户、CRUD 示例。
 * 每个处理器命中并已写出响应（含权限拒绝/校验失败）返回 true，未命中返回 false；
 * 请求级依赖经 ctx 注入（req/res/p/method/q/user/guard），共享工具与数据直接 import。
 */
import {
  TASKS, DICT_TYPES, DICT_ITEMS, SPACES, FILES, RECYCLE, PARAMS,
  PLUGINS, APP_USERS, CRUD_DEMOS,
} from './data.ts';
import {
  ok, fail, readBody, assignFields, asText, now, nextId, asIds, addLog, recycle,
} from './server-shared.ts';
import type { RouteContext } from './types.d.ts';

async function handleTaskRoutes(ctx: RouteContext): Promise<boolean> {
  const { res, req, p, method, user, guard } = ctx;
  if (p === '/admin-api/task/info/list' && method === 'GET') {
    if (!guard('task:info:page')) return true;
    ok(res, { list: TASKS, total: TASKS.length });
    return true;
  }
  if (p === '/admin-api/task/info/add' && method === 'POST') {
    if (!guard('task:info:add')) return true;
    const body = await readBody(req);
    if (!body.name || !body.service) { fail(res, '名称与执行服务不能为空'); return true; }
    const id = nextId(TASKS);
    TASKS.push({ id, name: asText(body.name), service: asText(body.service), taskType: Number(body.taskType ?? 0), cron: asText(body.cron), every: Number(body.every || 0), status: 0, createTime: now() });
    addLog(user, p, body);
    ok(res, { id });
    return true;
  }
  if (p === '/admin-api/task/info/update' && method === 'POST') {
    if (!guard('task:info:update')) return true;
    const body = await readBody(req);
    const t = TASKS.find((x) => x.id === Number(body.id));
    if (!t) { fail(res, '任务不存在'); return true; }
    assignFields(t, body, ['name', 'service', 'taskType', 'cron', 'every', 'status']);
    addLog(user, p, body);
    ok(res);
    return true;
  }
  if (p === '/admin-api/task/info/start' && method === 'POST') {
    if (!guard('task:info:update')) return true;
    const body = await readBody(req);
    const t = TASKS.find((x) => x.id === Number(body.id));
    if (!t) { fail(res, '任务不存在'); return true; }
    t.status = 1;
    addLog(user, p, body);
    ok(res);
    return true;
  }
  if (p === '/admin-api/task/info/stop' && method === 'POST') {
    if (!guard('task:info:update')) return true;
    const body = await readBody(req);
    const t = TASKS.find((x) => x.id === Number(body.id));
    if (!t) { fail(res, '任务不存在'); return true; }
    t.status = 0;
    addLog(user, p, body);
    ok(res);
    return true;
  }
  if (p === '/admin-api/task/info/delete' && method === 'POST') {
    if (!guard('task:info:delete')) return true;
    const body = await readBody(req);
    for (const id of asIds(body)) { const i = TASKS.findIndex((x) => x.id === Number(id)); if (i >= 0) TASKS.splice(i, 1); }
    addLog(user, p, body);
    ok(res);
    return true;
  }
  return false;
}

async function handleDictRoutes(ctx: RouteContext): Promise<boolean> {
  const { res, req, p, method, q, user, guard } = ctx;
  if (p === '/admin-api/dict/type/list' && method === 'GET') {
    if (!guard('dict:info:page')) return true;
    const kw = (q.name || '').trim();
    ok(res, { list: DICT_TYPES.filter((t) => !kw || t.name.includes(kw) || t.key.includes(kw)), total: DICT_TYPES.length });
    return true;
  }
  if (p === '/admin-api/dict/type/add' && method === 'POST') {
    if (!guard('dict:type:add')) return true;
    const body = await readBody(req);
    if (!body.name || !body.key) { fail(res, '名称与键不能为空'); return true; }
    const id = nextId(DICT_TYPES);
    DICT_TYPES.push({ id, name: asText(body.name), key: asText(body.key), createTime: now() });
    ok(res, { id });
    return true;
  }
  if (p === '/admin-api/dict/info/list' && method === 'GET') {
    if (!guard('dict:info:page')) return true;
    const typeId = Number(q.typeId || 0);
    const kw = (q.name || '').trim();
    const list = DICT_ITEMS.filter((i) => i.typeId === typeId && (!kw || i.name.includes(kw))).sort((a, b) => a.orderNum - b.orderNum || a.id - b.id);
    ok(res, { list, total: list.length });
    return true;
  }
  if (p === '/admin-api/dict/info/add' && method === 'POST') {
    if (!guard('dict:info:add')) return true;
    const body = await readBody(req);
    if (!body.name) { fail(res, '名称不能为空'); return true; }
    const id = nextId(DICT_ITEMS);
    DICT_ITEMS.push({ id, typeId: Number(body.typeId || 1), name: asText(body.name), value: asText(body.value), orderNum: Number(body.orderNum ?? 0), parentId: null, createTime: now() });
    addLog(user, p, body);
    ok(res, { id });
    return true;
  }
  if (p === '/admin-api/dict/info/update' && method === 'POST') {
    if (!guard('dict:info:update')) return true;
    const body = await readBody(req);
    const x = DICT_ITEMS.find((i) => i.id === Number(body.id));
    if (!x) { fail(res, '字典项不存在'); return true; }
    assignFields(x, body, ['name', 'value', 'orderNum'], ['orderNum']);
    addLog(user, p, body);
    ok(res);
    return true;
  }
  if (p === '/admin-api/dict/info/delete' && method === 'POST') {
    if (!guard('dict:info:delete')) return true;
    const body = await readBody(req);
    for (const id of asIds(body)) { const i = DICT_ITEMS.findIndex((x) => x.id === Number(id)); if (i >= 0) DICT_ITEMS.splice(i, 1); }
    addLog(user, p, body);
    ok(res);
    return true;
  }
  return false;
}

async function handleSpaceRoutes(ctx: RouteContext): Promise<boolean> {
  const { res, req, p, method, q, user, guard } = ctx;
  if (p === '/admin-api/space/type/list' && method === 'GET') {
    if (!guard('space:info:page')) return true;
    ok(res, { list: SPACES, total: SPACES.length });
    return true;
  }
  if (p === '/admin-api/space/info/list' && method === 'GET') {
    if (!guard('space:info:page')) return true;
    const spaceId = Number(q.spaceId || 1);
    const kw = (q.name || '').trim();
    const list = FILES.filter((f) => f.spaceId === spaceId && (!kw || f.name.includes(kw)));
    ok(res, { list, total: list.length });
    return true;
  }
  if (p === '/admin-api/space/info/upload' && method === 'POST') {
    if (!guard('space:info:add')) return true;
    const body = await readBody(req);
    const id = nextId(FILES);
    FILES.unshift({ id, spaceId: Number(body.spaceId || 1), name: asText(body.name) || `upload-${id}`, ext: (asText(body.ext) || 'JPG').toUpperCase(), size: Number(body.size || 86210), url: '', err: true, createTime: now() });
    addLog(user, p, body);
    ok(res, { id });
    return true;
  }
  if (p === '/admin-api/space/info/delete' && method === 'POST') {
    if (!guard('space:info:delete')) return true;
    const body = await readBody(req);
    for (const id of asIds(body)) { const i = FILES.findIndex((x) => x.id === Number(id)); if (i >= 0) FILES.splice(i, 1); }
    addLog(user, p, body);
    ok(res);
    return true;
  }
  return false;
}

async function handleRecycleRoutes(ctx: RouteContext): Promise<boolean> {
  const { res, req, p, method, user, guard } = ctx;
  if (p === '/admin-api/recycle/data/list' && method === 'GET') {
    if (!guard('recycle:data:page')) return true;
    ok(res, { list: RECYCLE, total: RECYCLE.length });
    return true;
  }
  if (p === '/admin-api/recycle/data/restore' && method === 'POST') {
    if (!guard('recycle:data:restore')) return true;
    const body = await readBody(req);
    const ids = asIds(body);
    let restored = 0;
    for (const id of ids) {
      const i = RECYCLE.findIndex((x) => x.id === Number(id));
      const item = i >= 0 ? RECYCLE[i] : undefined;
      if (!item) continue;
      try {
        const data = JSON.parse(item.data);
        if (item.url.includes('/param/delete')) { if (!PARAMS.some((x) => x.id === data.id)) PARAMS.push({ remark: '', createTime: now(), ...data, dataType: data.dataType ?? 0 }); restored += 1; }
        else restored += 1;
      } catch { restored += 1; }
      RECYCLE.splice(i, 1);
    }
    addLog(user, p, body);
    ok(res, { restored });
    return true;
  }
  return false;
}

async function handlePluginRoutes(ctx: RouteContext): Promise<boolean> {
  const { res, req, p, method, q, user, guard } = ctx;
  if (p === '/admin-api/helper/plugin/list' && method === 'GET') {
    if (!guard('helper:plugin:page')) return true;
    const type = q.type || 'installed';
    const kw = (q.keyWord || '').trim();
    let list = PLUGINS.filter((x) => !kw || x.name.includes(kw) || (x.title || '').includes(kw));
    if (type === 'installed') list = list.filter((x) => x.installed);
    if (type === 'dev') list = [];
    ok(res, { list: list.map((x) => ({ ...x })), total: list.length });
    return true;
  }
  if (p === '/admin-api/helper/plugin/status' && method === 'POST') {
    if (!guard('helper:plugin:update')) return true;
    const body = await readBody(req);
    const x = PLUGINS.find((i) => i.id === body.id);
    if (!x) { fail(res, '插件不存在'); return true; }
    x.status = Number(body.status) ? 1 : 0;
    addLog(user, p, body);
    ok(res);
    return true;
  }
  if (p === '/admin-api/helper/plugin/delete' && method === 'POST') {
    if (!guard('helper:plugin:delete')) return true;
    const body = await readBody(req);
    const i = PLUGINS.findIndex((x) => x.id === body.id);
    const row = i >= 0 ? PLUGINS[i] : undefined;
    if (row) { recycle(user, p, row, body); PLUGINS.splice(i, 1); }
    addLog(user, p, body);
    ok(res);
    return true;
  }
  return false;
}

async function handleAppUserRoutes(ctx: RouteContext): Promise<boolean> {
  const { res, req, p, method, q, user, guard } = ctx;
  if (p === '/admin-api/user/info/list' && method === 'GET') {
    if (!guard('user:info:page')) return true;
    const kw = (q.keyWord || '').trim();
    const list = APP_USERS.filter((u) =>
      (q.status === undefined || q.status === '' || String(u.status) === q.status) &&
      (q.gender === undefined || q.gender === '' || String(u.gender) === q.gender) &&
      (q.loginType === undefined || q.loginType === '' || u.loginType === q.loginType) &&
      (!kw || u.nickname.includes(kw) || u.phone.includes(kw)));
    ok(res, { list, total: list.length });
    return true;
  }
  if (p === '/admin-api/user/info/update' && method === 'POST') {
    if (!guard('user:info:update')) return true;
    const body = await readBody(req);
    const u = APP_USERS.find((x) => x.id === Number(body.id));
    if (!u) { fail(res, '用户不存在'); return true; }
    assignFields(u, body, ['nickname', 'phone', 'gender', 'status', 'loginType'], ['gender', 'status']);
    addLog(user, p, body);
    ok(res);
    return true;
  }
  if (p === '/admin-api/user/info/delete' && method === 'POST') {
    if (!guard('user:info:delete')) return true;
    const body = await readBody(req);
    for (const id of asIds(body)) {
      const i = APP_USERS.findIndex((x) => x.id === Number(id));
      const row = i >= 0 ? APP_USERS[i] : undefined;
      if (row) { recycle(user, p, row, { id: row.id }); APP_USERS.splice(i, 1); }
    }
    addLog(user, p, body);
    ok(res);
    return true;
  }
  return false;
}

function handleDemoRoutes(ctx: RouteContext): boolean {
  const { res, p, method } = ctx;
  if (p === '/admin-api/demo/crud/get' && method === 'GET') {
    ok(res, CRUD_DEMOS);
    return true;
  }
  return false;
}

const BUSINESS_HANDLERS: Array<(ctx: RouteContext) => boolean | Promise<boolean>> = [
  handleTaskRoutes,
  handleDictRoutes,
  handleSpaceRoutes,
  handleRecycleRoutes,
  handlePluginRoutes,
  handleAppUserRoutes,
  handleDemoRoutes,
];

/** 分发业务数据域路由；任一处理器已响应即返回 true，全部未命中返回 false。 */
export async function dispatchBusinessRoutes(ctx: RouteContext): Promise<boolean> {
  for (const handle of BUSINESS_HANDLERS) {
    if (await handle(ctx)) return true;
  }
  return false;
}
