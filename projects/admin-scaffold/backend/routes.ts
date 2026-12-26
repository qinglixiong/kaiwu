/**
 * admin-scaffold · /api 业务路由域处理器（从 server.ts 的 handleApi 按内聚职责拆出）。
 * 每个处理器只负责一个资源域；命中并已写出响应（含权限拒绝）返回 true，未命中返回 false。
 * 依赖通过 ctx 注入（res/state/user/body/q/query/method/seg/json/need/write），
 * 不反向 import server.ts，避免循环依赖；行为与原内联分支逐行等价。
 */
import { makeZip } from './zip.ts';
import type {
  RouteContext, CreateUserInput, UpdateUserInput, CreateRoleInput, UpdateRoleInput,
  CreateDeptInput, UpdateDeptInput, CreatePostInput, UpdatePostInput, CreateMenuInput, UpdateMenuInput,
  DictTypeInput, DictDataInput, ConfigInput, ConfigUpdateInput, GenTableUpdateInput,
} from './types.d.ts';

function handleUsersRoute(ctx: RouteContext) {
  const { res, state, user, body, method, seg, q, json, need, write } = ctx;
  if (seg[0] !== 'users') return false;
  if (seg[1] === 'options' && method === 'GET') { if (!need('system:user:list')) return true; json(res, 200, state.userOptions()); return true; }
  if (!seg[1] && method === 'GET') { if (!need('system:user:list')) return true; json(res, 200, { users: state.listUsers(user, q), scope: state.scopeOf(user) }); return true; }
  if (!seg[1] && method === 'POST') { if (!need('system:user:add')) return true; write(() => state.createUser(user, body as unknown as CreateUserInput)); return true; }
  if (seg[1] && seg[2] === 'status' && method === 'PUT') { if (!need('system:user:edit')) return true; write(() => state.updateUserStatus(user, seg[1], body.status)); return true; }
  if (seg[1] && seg[2] === 'password' && method === 'PUT') { if (!need('system:user:resetPwd')) return true; write(() => state.resetPassword(user, seg[1], body.password as string)); return true; }
  if (seg[1] && method === 'PUT') { if (!need('system:user:edit')) return true; write(() => state.updateUser(user, seg[1], body as unknown as UpdateUserInput)); return true; }
  if (seg[1] && method === 'DELETE') { if (!need('system:user:remove')) return true; write(() => state.removeUser(user, seg[1])); return true; }
  return false;
}

function handleRolesRoute(ctx: RouteContext) {
  const { res, state, user, body, method, seg, json, need, write } = ctx;
  if (seg[0] !== 'roles') return false;
  if (!seg[1] && method === 'GET') { if (!need('system:role:list')) return true; json(res, 200, { roles: state.roles() }); return true; }
  if (!seg[1] && method === 'POST') { if (!need('system:role:add')) return true; write(() => state.createRole(user, body as unknown as CreateRoleInput)); return true; }
  if (seg[1] && method === 'PUT') { if (!need('system:role:edit')) return true; write(() => state.updateRole(user, seg[1], body as unknown as UpdateRoleInput)); return true; }
  if (seg[1] && method === 'DELETE') { if (!need('system:role:remove')) return true; write(() => state.removeRole(user, seg[1])); return true; }
  return false;
}

function handleDeptsRoute(ctx: RouteContext) {
  const { res, state, user, body, method, seg, json, need, write } = ctx;
  if (seg[0] !== 'depts') return false;
  if (!seg[1] && method === 'GET') { if (!need('system:dept:list')) return true; json(res, 200, { depts: state.depts() }); return true; }
  if (!seg[1] && method === 'POST') { if (!need('system:dept:add')) return true; write(() => state.createDept(user, body as unknown as CreateDeptInput)); return true; }
  if (seg[1] && method === 'PUT') { if (!need('system:dept:edit')) return true; write(() => state.updateDept(user, seg[1], body as unknown as UpdateDeptInput)); return true; }
  if (seg[1] && method === 'DELETE') { if (!need('system:dept:remove')) return true; write(() => state.removeDept(user, seg[1])); return true; }
  return false;
}

function handlePostsRoute(ctx: RouteContext) {
  const { res, state, user, body, method, seg, json, need, write } = ctx;
  if (seg[0] !== 'posts') return false;
  if (!seg[1] && method === 'GET') { if (!need('system:post:list')) return true; json(res, 200, { posts: state.posts() }); return true; }
  if (!seg[1] && method === 'POST') { if (!need('system:post:add')) return true; write(() => state.createPost(user, body as unknown as CreatePostInput)); return true; }
  if (seg[1] && method === 'PUT') { if (!need('system:post:edit')) return true; write(() => state.updatePost(user, seg[1], body as unknown as UpdatePostInput)); return true; }
  if (seg[1] && method === 'DELETE') { if (!need('system:post:remove')) return true; write(() => state.removePost(user, seg[1])); return true; }
  return false;
}

function handleMenusRoute(ctx: RouteContext) {
  const { res, state, user, body, method, seg, json, need, write } = ctx;
  if (seg[0] !== 'menus') return false;
  if (!seg[1] && method === 'GET') { if (!need('system:menu:list')) return true; json(res, 200, { menus: state.menus() }); return true; }
  if (!seg[1] && method === 'POST') { if (!need('system:menu:add')) return true; write(() => state.createMenu(user, body as unknown as CreateMenuInput)); return true; }
  if (seg[1] && method === 'PUT') { if (!need('system:menu:edit')) return true; write(() => state.updateMenu(user, seg[1], body as unknown as UpdateMenuInput)); return true; }
  if (seg[1] && method === 'DELETE') { if (!need('system:menu:remove')) return true; write(() => state.removeMenu(user, seg[1])); return true; }
  return false;
}

function handleDictRoute(ctx: RouteContext) {
  const { res, state, user, body, method, seg, query, json, need, write } = ctx;
  if (seg[0] !== 'dict') return false;
  if (seg[1] === 'types') {
    if (!seg[2] && method === 'GET') { if (!need('system:dict:list')) return true; json(res, 200, { types: state.dictTypes() }); return true; }
    if (!seg[2] && method === 'POST') { if (!need('system:dict:add')) return true; write(() => state.createDictType(user, body as unknown as DictTypeInput)); return true; }
    if (seg[2] && method === 'DELETE') { if (!need('system:dict:remove')) return true; write(() => state.removeDictType(user, seg[2])); return true; }
  }
  if (seg[1] === 'data') {
    if (!seg[2] && method === 'GET') { if (!need('system:dict:list')) return true; json(res, 200, { data: state.dictData(query.get('type')) }); return true; }
    if (!seg[2] && method === 'POST') { if (!need('system:dict:add')) return true; write(() => state.createDictData(user, body as unknown as DictDataInput)); return true; }
    if (seg[2] && method === 'DELETE') { if (!need('system:dict:remove')) return true; write(() => state.removeDictData(user, seg[2])); return true; }
  }
  return false;
}

function handleConfigsRoute(ctx: RouteContext) {
  const { res, state, user, body, method, seg, json, need, write } = ctx;
  if (seg[0] !== 'configs') return false;
  if (!seg[1] && method === 'GET') { if (!need('system:config:list')) return true; json(res, 200, { configs: state.configs() }); return true; }
  if (!seg[1] && method === 'POST') { if (!need('system:config:add')) return true; write(() => state.createConfig(user, body as unknown as ConfigInput)); return true; }
  if (seg[1] && method === 'PUT') { if (!need('system:config:edit')) return true; write(() => state.updateConfig(user, seg[1], body as unknown as ConfigUpdateInput)); return true; }
  if (seg[1] && method === 'DELETE') { if (!need('system:config:remove')) return true; write(() => state.removeConfig(user, seg[1])); return true; }
  return false;
}

function handleMonitorRoute(ctx: RouteContext) {
  const { res, state, user, method, seg, query, q, json, need, write } = ctx;
  if (seg[0] !== 'monitor') return false;
  if (seg[1] === 'oper-logs') {
    if (seg[2] === 'stats' && method === 'GET') { if (!need('monitor:operlog:list')) return true; json(res, 200, state.operStats(query.get('range'))); return true; }
    if (seg[2] === 'timeline' && method === 'GET') { if (!need('monitor:operlog:list')) return true; json(res, 200, state.operTimeline(query.get('date'))); return true; }
    if (seg[2] === 'export' && method === 'GET') { if (!need('monitor:operlog:list')) return true; res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="oper-logs.csv"' }); res.end('\ufeff' + state.exportOperLogs(q)); return true; }
    if (!seg[2] && method === 'GET') { if (!need('monitor:operlog:list')) return true; json(res, 200, state.operLogs(q)); return true; }
    if (!seg[2] && method === 'DELETE') { if (!need('monitor:operlog:remove')) return true; write(() => state.clearOperLogs(user)); return true; }
    if (seg[2] && method === 'DELETE') { if (!need('monitor:operlog:remove')) return true; write(() => state.deleteOperLog(user, seg[2])); return true; }
  }
  if (seg[1] === 'login-logs') {
    if (seg[2] === 'stats' && method === 'GET') { if (!need('monitor:loginlog:list')) return true; json(res, 200, state.loginStats(query.get('range'))); return true; }
    if (seg[2] === 'heatmap' && method === 'GET') { if (!need('monitor:loginlog:list')) return true; json(res, 200, state.loginHeatmap(query.get('days'))); return true; }
    if (seg[2] === 'export' && method === 'GET') { if (!need('monitor:loginlog:list')) return true; res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="login-logs.csv"' }); res.end('\ufeff' + state.exportLoginLogs(q)); return true; }
    if (!seg[2] && method === 'GET') { if (!need('monitor:loginlog:list')) return true; json(res, 200, state.loginLogs(q)); return true; }
    if (!seg[2] && method === 'DELETE') { if (!need('monitor:loginlog:remove')) return true; write(() => state.clearLoginLogs(user)); return true; }
    if (seg[2] && method === 'DELETE') { if (!need('monitor:loginlog:remove')) return true; write(() => state.deleteLoginLog(user, seg[2])); return true; }
  }
  return false;
}

function handleToolRoute(ctx: RouteContext) {
  const { res, state, user, body, method, seg, query, json, need, write } = ctx;
  if (seg[0] !== 'tool' || seg[1] !== 'gen') return false;
  if (seg[2] === 'tables' && !seg[3] && method === 'GET') { if (!need('tool:gen:list')) return true; json(res, 200, { tables: state.genTables(query.get('keyword')) }); return true; }
  if (seg[2] === 'importable' && method === 'GET') { if (!need('tool:gen:list')) return true; json(res, 200, { tables: state.genImportable(query.get('keyword')) }); return true; }
  if (seg[2] === 'import' && method === 'POST') { if (!need('tool:gen:edit')) return true; write(() => state.genImport(user, body.tableNames)); return true; }
  if (seg[2] === 'columns' && method === 'GET') { if (!need('tool:gen:list')) return true; json(res, 200, { columns: state.genColumns(query.get('tableId')) }); return true; }
  if (seg[2] === 'preview' && method === 'GET') { if (!need('tool:gen:list')) return true; write(() => state.genPreview(query.get('tableId'))); return true; }
  if (seg[2] === 'tables' && seg[3] && method === 'PUT') { if (!need('tool:gen:edit')) return true; write(() => state.genUpdateTable(user, seg[3], body as unknown as GenTableUpdateInput)); return true; }
  if (seg[2] === 'download' && method === 'GET') {
    if (!need('tool:gen:list')) return true;
    try {
      const files = state.genFiles(query.get('tableId'));
      const zip = makeZip(files);
      res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="scaffold-code.zip"' });
      res.end(Buffer.from(zip));
    } catch (e) { json(res, 400, { error: e instanceof Error ? e.message : undefined }); }
    return true;
  }
  return false;
}

const ROUTE_HANDLERS = [
  handleUsersRoute,
  handleRolesRoute,
  handleDeptsRoute,
  handlePostsRoute,
  handleMenusRoute,
  handleDictRoute,
  handleConfigsRoute,
  handleMonitorRoute,
  handleToolRoute,
];

/** 按 seg[0] 顺序分发 /api 业务路由；任一处理器已响应即返回 true，全部未命中返回 false。 */
export function dispatchApiRoute(ctx: RouteContext): boolean {
  for (const handle of ROUTE_HANDLERS) {
    if (handle(ctx)) return true;
  }
  return false;
}
