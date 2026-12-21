/**
 * scaffold-master 内化演示 · 核心编排（零依赖、可测）。
 * 权限/数据范围经 D09 变体点 resolvePermissionSet(config) 按配置选套（默认 scaffold）；
 * 代码生成/日志统计/CRUD 守卫消费 D01 领域服务；分页/CSV 属端侧 log-view。
 * 本文件只做编排与端侧 mutable 状态，业务规则全在纯内核。示例应用，非骨架业务层。
 */
import { createHash, randomBytes } from 'node:crypto';
import { resolvePermissionSet, resolveDataScope, filterByScope } from '../../skeleton/D_domain/D09_policy/src/index.mjs';
import {
  tableRow, columnRow, renderFiles, preview as codegenPreview,
  filterOperLogs, filterLoginLogs, operStats, loginStats, loginHeatmap, operTimeline,
  validate, required, phone, email, guardPassword, guardUserStatus, guardUsernameUnique, guardBuiltinAdmin,
  guardRoleCodeUnique, guardBuiltinRole, guardRoleInUse, guardPostCodeUnique, guardDeptHasChildren, guardDeptInUse,
  guardDictTypeUnique, guardConfigKeyUnique,
} from '../../skeleton/D_domain/D01_service/src/index.mjs';
import { paginate, operLogsCsv, loginLogsCsv } from './log-view.mjs';
import {
  DEPTS, POSTS, ROLES, USERS, USER_ROLE, USER_POST, MENUS, ROLE_MENU, ROLE_DEPTS,
  DICT_TYPES, DICT_DATA, CONFIGS, GEN_DB_TABLES, GEN_DB_COLUMNS, seedLogs,
} from './seed.mjs';

function hashPassword(password, salt = randomBytes(8).toString('hex')) {
  return `${salt}:${createHash('sha256').update(`${salt}:${password}`).digest('hex')}`;
}
function verifyPassword(password, stored) {
  const [salt, digest] = String(stored).split(':');
  if (!salt || !digest) return false;
  return createHash('sha256').update(`${salt}:${password}`).digest('hex') === digest;
}
const pad = (n) => String(n).padStart(2, '0');
function nowStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
const clone = (a) => a.map((x) => ({ ...x }));

export function createAppState(config = {}) {
  // 权限套按配置装配（变体点 D09_permission_rules）；缺省回退基线 scaffold。
  const perm = resolvePermissionSet(config);
  const { hasPermission, collectPermissions, visibleMenus, buildMenuTree } = perm;
  // mutable 状态（种子副本）
  const users = USERS.map((u) => ({ ...u, passwordHash: hashPassword(u.password) }));
  const roles = clone(ROLES);
  const depts = clone(DEPTS);
  const posts = clone(POSTS);
  const menus = clone(MENUS);
  const roleMenu = clone(ROLE_MENU);
  const roleDepts = clone(ROLE_DEPTS);
  const userRole = clone(USER_ROLE);
  const userPost = clone(USER_POST);
  const dictTypes = clone(DICT_TYPES);
  const dictData = clone(DICT_DATA);
  const configs = clone(CONFIGS);
  const { operLogs, loginLogs } = seedLogs(Date.now());
  const genTables = []; // 已导入的生成表
  const genColumns = [];
  const sessions = new Map();
  const seq = { user: 100, role: 100, dept: 100, post: 100, menu: 9000, dictType: 100, dictData: 100, config: 100, genTable: 0, genColumn: 0, operLog: 100000, loginLog: 100000 };
  const nextId = (k) => ++seq[k];

  const rolesOf = (userId) => {
    const ids = userRole.filter((ur) => ur.userId === userId).map((ur) => ur.roleId);
    return roles.filter((r) => ids.includes(r.id) && r.status === 1);
  };
  const roleCodesOf = (userId) => rolesOf(userId).map((r) => r.code);
  const roleIdsOf = (userId) => rolesOf(userId).map((r) => r.id);
  const permissionsOf = (user) => collectPermissions({ roleIds: roleIdsOf(user.id), menus, roleMenus: roleMenu, roleCodes: roleCodesOf(user.id) });
  const can = (user, permission) => hasPermission({ user, roleCodes: roleCodesOf(user.id), permissions: permissionsOf(user) }, permission);
  const scopeOf = (user) => resolveDataScope({ user, roles: rolesOf(user.id), depts, roleDepts });
  const deptName = (id) => (depts.find((d) => d.id === id) || {}).name || '';
  const postNames = (userId) => userPost.filter((up) => up.userId === userId).map((up) => (posts.find((p) => p.id === up.postId) || {}).name).filter(Boolean).join(',');
  const roleNames = (userId) => rolesOf(userId).map((r) => r.name).join(',');
  const initPassword = () => (configs.find((c) => c.key === 'sys.user.initPassword') || {}).value || 'Yy@123456';
  const alertThreshold = () => Number((configs.find((c) => c.key === 'sys.login.alertThreshold') || {}).value) || 5;

  /* ── 日志记录 ── */
  function recordOper(user, module, action, requestMethod, requestUrl, requestParams, result, errorMsg, cost) {
    operLogs.push({
      id: nextId('operLog'), module, action, requestMethod, requestUrl, requestParams: requestParams || '',
      operName: user?.username || 'system', deptName: deptName(user?.deptId), ip: '127.0.0.1', location: '本地局域网',
      cost: cost ?? 1, result, errorMsg: errorMsg || '', operTime: nowStr(),
    });
  }
  function recordLogin(username, status, msg) {
    loginLogs.push({ id: nextId('loginLog'), username, ip: '127.0.0.1', location: '本地局域网', browser: 'Demo Browser', os: 'Node', status, msg, loginTime: nowStr() });
  }
  /** 包装写操作：记录操作日志（成功/失败）。 */
  function audited(user, module, action, method, url, fn) {
    const t0 = Date.now();
    try {
      const r = fn();
      recordOper(user, module, action, method, url, '', 1, '', Date.now() - t0);
      return r;
    } catch (e) {
      recordOper(user, module, action, method, url, '', 0, e.message, Date.now() - t0);
      throw e;
    }
  }

  const userRow = (u) => ({
    id: u.id, username: u.username, nickname: u.nickname, deptId: u.deptId,
    deptName: deptName(u.deptId), postName: postNames(u.id), roleName: roleNames(u.id),
    phone: u.phone || '', email: u.email || '', status: u.status, createTime: u.createTime || '', lastLogin: u.lastLogin || '',
  });
  const listUsers = (user, query = {}) => {
    let rows = filterByScope(users, scopeOf(user));
    const kw = String(query.keyword || '').trim().toLowerCase();
    if (kw) rows = rows.filter((u) => u.username.toLowerCase().includes(kw) || u.nickname.toLowerCase().includes(kw) || (u.phone || '').includes(kw));
    if (query.status != null && query.status !== '') rows = rows.filter((u) => Number(u.status) === Number(query.status));
    if (query.deptId != null && query.deptId !== '') rows = rows.filter((u) => u.deptId === Number(query.deptId));
    return rows.map(userRow);
  };

  return {
    /* ── 认证 ── */
    login(username, password, meta = {}) {
      const u = users.find((x) => x.username === username);
      if (!u || u.status !== 1 || !verifyPassword(password, u.passwordHash)) {
        recordLogin(username, 0, '账号或密码错误');
        return null;
      }
      const token = randomBytes(16).toString('hex');
      sessions.set(token, u.id);
      u.lastLogin = nowStr();
      recordLogin(username, 1, '登录成功');
      return { token, user: { id: u.id, username: u.username, nickname: u.nickname } };
    },
    currentUser(token) {
      const id = sessions.get(token);
      const u = users.find((x) => x.id === id);
      return u ? { id: u.id, username: u.username, nickname: u.nickname, status: u.status, deptId: u.deptId } : null;
    },
    logout(token) { sessions.delete(token); },
    can, permissionsOf,
    visibleNav(user) {
      return buildMenuTree(visibleMenus({ roleIds: roleIdsOf(user.id), menus, roleMenus: roleMenu, roleCodes: roleCodesOf(user.id) }));
    },

    /* ── 用户 CRUD ── */
    listUsers, scopeOf,
    userOptions: () => ({ roles: roles.map((r) => ({ id: r.id, name: r.name })), posts: posts.map((p) => ({ id: p.id, name: p.name })), depts: depts.map((d) => ({ ...d })), initPassword: initPassword() }),
    createUser(user, p) {
      return audited(user, '用户管理', '新增', 'POST', '/api/system/users', () => {
        const errs = validate(p, { username: [required('请输入登录账号')], nickname: [required('请输入用户姓名')], password: [required('请输入初始密码'), (v) => (String(v).length < 6 ? '密码至少 6 位' : undefined)], deptId: [required('请选择所属部门')], roleId: [required('请选择角色')], phone: [phone], email: [email] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const g = guardUsernameUnique(users, p.username.trim()) || guardPassword(p.password);
        if (g) throw new Error(g);
        const id = nextId('user');
        users.push({ id, username: p.username.trim(), nickname: p.nickname.trim(), deptId: Number(p.deptId), status: p.status ?? 1, phone: p.phone || '', email: p.email || '', createTime: nowStr(), lastLogin: '', passwordHash: hashPassword(p.password) });
        if (p.roleId) userRole.push({ userId: id, roleId: Number(p.roleId) });
        if (p.postId) userPost.push({ userId: id, postId: Number(p.postId) });
        return userRow(users.find((u) => u.id === id));
      });
    },
    updateUser(user, id, p) {
      return audited(user, '用户管理', '编辑', 'PUT', `/api/system/users/${id}`, () => {
        const u = users.find((x) => x.id === Number(id));
        if (!u) throw new Error('用户不存在或已删除');
        const errs = validate(p, { nickname: [required('请输入用户姓名')], deptId: [required('请选择所属部门')], phone: [phone], email: [email] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        Object.assign(u, { nickname: p.nickname.trim(), deptId: Number(p.deptId), phone: p.phone || '', email: p.email || '', status: p.status ?? u.status });
        if (p.roleId != null) { for (let i = userRole.length - 1; i >= 0; i--) if (userRole[i].userId === u.id) userRole.splice(i, 1); if (p.roleId) userRole.push({ userId: u.id, roleId: Number(p.roleId) }); }
        if (p.postId != null) { for (let i = userPost.length - 1; i >= 0; i--) if (userPost[i].userId === u.id) userPost.splice(i, 1); if (p.postId) userPost.push({ userId: u.id, postId: Number(p.postId) }); }
        return userRow(u);
      });
    },
    removeUser(user, id) {
      return audited(user, '用户管理', '删除', 'DELETE', `/api/system/users/${id}`, () => {
        const u = users.find((x) => x.id === Number(id));
        if (!u) throw new Error('用户不存在或已删除');
        const g = guardBuiltinAdmin(u, 'remove');
        if (g) throw new Error(g);
        users.splice(users.indexOf(u), 1);
        for (let i = userRole.length - 1; i >= 0; i--) if (userRole[i].userId === u.id) userRole.splice(i, 1);
        for (let i = userPost.length - 1; i >= 0; i--) if (userPost[i].userId === u.id) userPost.splice(i, 1);
        return { ok: true };
      });
    },
    updateUserStatus(user, id, status) {
      return audited(user, '用户管理', '编辑', 'PUT', `/api/system/users/${id}/status`, () => {
        const u = users.find((x) => x.id === Number(id));
        if (!u) throw new Error('用户不存在或已删除');
        const g = guardUserStatus(status) || (Number(status) === 0 ? guardBuiltinAdmin(u, 'disable') : null);
        if (g) throw new Error(g);
        u.status = Number(status);
        return userRow(u);
      });
    },
    resetPassword(user, id, password) {
      return audited(user, '用户管理', '重置密码', 'PUT', `/api/system/users/${id}/password`, () => {
        const u = users.find((x) => x.id === Number(id));
        if (!u) throw new Error('用户不存在或已删除');
        const g = guardPassword(password);
        if (g) throw new Error(g);
        u.passwordHash = hashPassword(password);
        return { ok: true };
      });
    },

    /* ── 角色 CRUD ── */
    roles: () => roles.map((r) => ({ ...r, userCount: userRole.filter((ur) => ur.roleId === r.id).length, menuIds: roleMenu.filter((rm) => rm.roleId === r.id).map((rm) => rm.menuId) })),
    createRole(user, p) {
      return audited(user, '角色管理', '新增', 'POST', '/api/system/roles', () => {
        const errs = validate(p, { name: [required('请输入角色名称')], code: [required('请输入权限字符')], dataScope: [required('请选择数据范围')] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const g = guardRoleCodeUnique(roles, p.code.trim());
        if (g) throw new Error(g);
        const id = nextId('role');
        roles.push({ id, name: p.name.trim(), code: p.code.trim(), dataScope: p.dataScope, sort: p.sort ?? roles.length + 1, status: p.status ?? 1, builtin: 0 });
        if (Array.isArray(p.menuIds)) p.menuIds.forEach((mid) => roleMenu.push({ roleId: id, menuId: Number(mid) }));
        return { id };
      });
    },
    updateRole(user, id, p) {
      return audited(user, '角色管理', '编辑', 'PUT', `/api/system/roles/${id}`, () => {
        const r = roles.find((x) => x.id === Number(id));
        if (!r) throw new Error('角色不存在或已删除');
        const g = guardBuiltinRole(r);
        if (g) throw new Error(g);
        if (p.code && p.code !== r.code) { const gu = guardRoleCodeUnique(roles, p.code.trim(), r.id); if (gu) throw new Error(gu); }
        Object.assign(r, { name: p.name ?? r.name, code: p.code ? p.code.trim() : r.code, dataScope: p.dataScope ?? r.dataScope, sort: p.sort ?? r.sort, status: p.status ?? r.status });
        if (Array.isArray(p.menuIds)) { for (let i = roleMenu.length - 1; i >= 0; i--) if (roleMenu[i].roleId === r.id) roleMenu.splice(i, 1); p.menuIds.forEach((mid) => roleMenu.push({ roleId: r.id, menuId: Number(mid) })); }
        return { id: r.id };
      });
    },
    removeRole(user, id) {
      return audited(user, '角色管理', '删除', 'DELETE', `/api/system/roles/${id}`, () => {
        const r = roles.find((x) => x.id === Number(id));
        if (!r) throw new Error('角色不存在或已删除');
        const g = guardBuiltinRole(r) || guardRoleInUse(userRole, r.id);
        if (g) throw new Error(g);
        roles.splice(roles.indexOf(r), 1);
        for (let i = roleMenu.length - 1; i >= 0; i--) if (roleMenu[i].roleId === r.id) roleMenu.splice(i, 1);
        return { ok: true };
      });
    },

    /* ── 部门 CRUD ── */
    depts: () => depts.map((d) => ({ ...d, deptName: d.name })),
    createDept(user, p) {
      return audited(user, '部门管理', '新增', 'POST', '/api/system/depts', () => {
        const errs = validate(p, { name: [required('请输入部门名称')] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const id = nextId('dept');
        const parent = depts.find((d) => d.id === Number(p.parentId)) || null;
        const ancestors = parent ? `${parent.ancestors},${parent.id}` : '0';
        depts.push({ id, parentId: Number(p.parentId) || 0, ancestors, name: p.name.trim(), leader: p.leader || '', sort: p.sort ?? depts.length + 1, status: p.status ?? 1 });
        return { id };
      });
    },
    updateDept(user, id, p) {
      return audited(user, '部门管理', '编辑', 'PUT', `/api/system/depts/${id}`, () => {
        const d = depts.find((x) => x.id === Number(id));
        if (!d) throw new Error('部门不存在或已删除');
        Object.assign(d, { name: p.name ?? d.name, leader: p.leader ?? d.leader, sort: p.sort ?? d.sort, status: p.status ?? d.status });
        return { id: d.id };
      });
    },
    removeDept(user, id) {
      return audited(user, '部门管理', '删除', 'DELETE', `/api/system/depts/${id}`, () => {
        const d = depts.find((x) => x.id === Number(id));
        if (!d) throw new Error('部门不存在或已删除');
        const g = guardDeptHasChildren(depts, d.id) || guardDeptInUse(users, d.id);
        if (g) throw new Error(g);
        depts.splice(depts.indexOf(d), 1);
        return { ok: true };
      });
    },

    /* ── 岗位 CRUD ── */
    posts: () => posts.map((p) => ({ ...p })),
    createPost(user, p) {
      return audited(user, '岗位管理', '新增', 'POST', '/api/system/posts', () => {
        const errs = validate(p, { name: [required('请输入岗位名称')], code: [required('请输入岗位编码')] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const g = guardPostCodeUnique(posts, p.code.trim());
        if (g) throw new Error(g);
        const id = nextId('post');
        posts.push({ id, code: p.code.trim(), name: p.name.trim(), sort: p.sort ?? posts.length + 1, status: p.status ?? 1 });
        return { id };
      });
    },
    updatePost(user, id, p) {
      return audited(user, '岗位管理', '编辑', 'PUT', `/api/system/posts/${id}`, () => {
        const x = posts.find((y) => y.id === Number(id));
        if (!x) throw new Error('岗位不存在或已删除');
        if (p.code && p.code !== x.code) { const g = guardPostCodeUnique(posts, p.code.trim(), x.id); if (g) throw new Error(g); }
        Object.assign(x, { name: p.name ?? x.name, code: p.code ? p.code.trim() : x.code, sort: p.sort ?? x.sort, status: p.status ?? x.status });
        return { id: x.id };
      });
    },
    removePost(user, id) {
      return audited(user, '岗位管理', '删除', 'DELETE', `/api/system/posts/${id}`, () => {
        const x = posts.find((y) => y.id === Number(id));
        if (!x) throw new Error('岗位不存在或已删除');
        posts.splice(posts.indexOf(x), 1);
        return { ok: true };
      });
    },

    /* ── 菜单 CRUD ── */
    menus: () => buildMenuTree(menus),
    createMenu(user, p) {
      return audited(user, '菜单管理', '新增', 'POST', '/api/system/menus', () => {
        const errs = validate(p, { name: [required('请输入菜单名称')], menuType: [required('请选择菜单类型')] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const id = nextId('menu');
        menus.push({ id, parentId: Number(p.parentId) || 0, name: p.name.trim(), menuType: p.menuType, icon: p.icon || '', permission: p.permission || '', path: p.path || '', sort: p.sort ?? menus.length + 1, visible: p.visible ?? 1, status: p.status ?? 1 });
        return { id };
      });
    },
    updateMenu(user, id, p) {
      return audited(user, '菜单管理', '编辑', 'PUT', `/api/system/menus/${id}`, () => {
        const m = menus.find((x) => x.id === Number(id));
        if (!m) throw new Error('菜单不存在');
        Object.assign(m, { name: p.name ?? m.name, menuType: p.menuType ?? m.menuType, icon: p.icon ?? m.icon, permission: p.permission ?? m.permission, path: p.path ?? m.path, sort: p.sort ?? m.sort, visible: p.visible ?? m.visible, status: p.status ?? m.status });
        return { id: m.id };
      });
    },
    removeMenu(user, id) {
      return audited(user, '菜单管理', '删除', 'DELETE', `/api/system/menus/${id}`, () => {
        const m = menus.find((x) => x.id === Number(id));
        if (!m) throw new Error('菜单不存在');
        if (menus.some((x) => x.parentId === m.id)) throw new Error('存在子菜单，不能删除');
        menus.splice(menus.indexOf(m), 1);
        for (let i = roleMenu.length - 1; i >= 0; i--) if (roleMenu[i].menuId === m.id) roleMenu.splice(i, 1);
        return { ok: true };
      });
    },

    /* ── 字典 CRUD ── */
    dictTypes: () => dictTypes.map((d) => ({ ...d })),
    dictData: (type) => dictData.filter((d) => !type || d.type === type).map((d) => ({ ...d })),
    createDictType(user, p) {
      return audited(user, '字典管理', '新增', 'POST', '/api/system/dict/types', () => {
        const errs = validate(p, { name: [required('请输入字典名称')], type: [required('请输入字典类型')] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const g = guardDictTypeUnique(dictTypes, p.type.trim());
        if (g) throw new Error(g);
        const id = nextId('dictType');
        dictTypes.push({ id, name: p.name.trim(), type: p.type.trim(), status: p.status ?? 1 });
        return { id };
      });
    },
    removeDictType(user, id) {
      return audited(user, '字典管理', '删除', 'DELETE', `/api/system/dict/types/${id}`, () => {
        const t = dictTypes.find((x) => x.id === Number(id));
        if (!t) throw new Error('字典类型不存在');
        dictTypes.splice(dictTypes.indexOf(t), 1);
        for (let i = dictData.length - 1; i >= 0; i--) if (dictData[i].type === t.type) dictData.splice(i, 1);
        return { ok: true };
      });
    },
    createDictData(user, p) {
      return audited(user, '字典管理', '新增', 'POST', '/api/system/dict/data', () => {
        const errs = validate(p, { type: [required('请选择字典类型')], label: [required('请输入数据标签')], value: [required('请输入数据键值')] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const id = nextId('dictData');
        dictData.push({ id, type: p.type, label: p.label.trim(), value: String(p.value), sort: p.sort ?? dictData.length + 1, status: p.status ?? 1, tone: p.tone || 'neutral', isDefault: p.isDefault ?? 0 });
        return { id };
      });
    },
    removeDictData(user, id) {
      return audited(user, '字典管理', '删除', 'DELETE', `/api/system/dict/data/${id}`, () => {
        const d = dictData.find((x) => x.id === Number(id));
        if (!d) throw new Error('字典数据不存在');
        dictData.splice(dictData.indexOf(d), 1);
        return { ok: true };
      });
    },

    /* ── 参数 CRUD ── */
    configs: () => configs.map((c) => ({ ...c })),
    createConfig(user, p) {
      return audited(user, '参数配置', '新增', 'POST', '/api/system/configs', () => {
        const errs = validate(p, { name: [required('请输入参数名称')], key: [required('请输入参数键名')], value: [required('请输入参数键值')] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const g = guardConfigKeyUnique(configs, p.key.trim());
        if (g) throw new Error(g);
        const id = nextId('config');
        configs.push({ id, name: p.name.trim(), key: p.key.trim(), value: String(p.value), type: p.type || 'N', builtin: 0 });
        return { id };
      });
    },
    updateConfig(user, id, p) {
      return audited(user, '参数配置', '编辑', 'PUT', `/api/system/configs/${id}`, () => {
        const c = configs.find((x) => x.id === Number(id));
        if (!c) throw new Error('参数不存在');
        Object.assign(c, { name: p.name ?? c.name, value: p.value != null ? String(p.value) : c.value, type: p.type ?? c.type });
        return { id: c.id };
      });
    },
    removeConfig(user, id) {
      return audited(user, '参数配置', '删除', 'DELETE', `/api/system/configs/${id}`, () => {
        const c = configs.find((x) => x.id === Number(id));
        if (!c) throw new Error('参数不存在');
        if (c.builtin === 1) throw new Error('内置参数不允许删除');
        configs.splice(configs.indexOf(c), 1);
        return { ok: true };
      });
    },

    /* ── 监控日志 ── */
    operLogs: (query) => paginate(filterOperLogs(operLogs, query), query),
    loginLogs: (query) => paginate(filterLoginLogs(loginLogs, query), query),
    operStats: (range) => operStats(operLogs, { range, now: nowStr() }),
    loginStats: (range) => loginStats(loginLogs, { range, now: nowStr() }),
    loginHeatmap: (days) => loginHeatmap(loginLogs, { days, now: nowStr(), threshold: alertThreshold() }),
    operTimeline: (date) => operTimeline(operLogs, { date, now: nowStr() }),
    exportOperLogs: (query) => operLogsCsv(filterOperLogs(operLogs, query)),
    exportLoginLogs: (query) => loginLogsCsv(filterLoginLogs(loginLogs, query)),
    deleteOperLog(user, id) {
      return audited(user, '操作日志', '删除', 'DELETE', `/api/monitor/oper-logs/${id}`, () => {
        const i = operLogs.findIndex((x) => x.id === Number(id));
        if (i < 0) throw new Error('操作日志不存在');
        operLogs.splice(i, 1); return { ok: true };
      });
    },
    clearOperLogs(user) { return audited(user, '操作日志', '删除', 'DELETE', '/api/monitor/oper-logs', () => { operLogs.length = 0; return { ok: true }; }); },
    deleteLoginLog(user, id) {
      return audited(user, '登录日志', '删除', 'DELETE', `/api/monitor/login-logs/${id}`, () => {
        const i = loginLogs.findIndex((x) => x.id === Number(id));
        if (i < 0) throw new Error('登录日志不存在');
        loginLogs.splice(i, 1); return { ok: true };
      });
    },
    clearLoginLogs(user) { return audited(user, '登录日志', '删除', 'DELETE', '/api/monitor/login-logs', () => { loginLogs.length = 0; return { ok: true }; }); },

    /* ── 代码生成器 ── */
    genTables(keyword) {
      const kw = String(keyword || '').toLowerCase();
      return genTables.filter((t) => !kw || t.tableName.toLowerCase().includes(kw) || String(t.tableComment).toLowerCase().includes(kw));
    },
    genImportable(keyword) {
      const kw = String(keyword || '').toLowerCase();
      const imported = new Set(genTables.map((t) => t.tableName));
      return GEN_DB_TABLES.filter((t) => !imported.has(t.tableName) && (!kw || t.tableName.toLowerCase().includes(kw) || t.tableComment.toLowerCase().includes(kw)))
        .map((t) => ({ ...t, imported: false }));
    },
    genImport(user, tableNames) {
      return audited(user, '代码生成', '导入', 'POST', '/api/tool/gen/import', () => {
        if (!Array.isArray(tableNames) || !tableNames.length) throw new Error('请选择要导入的数据库表');
        const ids = [];
        for (const name of tableNames) {
          const existing = genTables.find((t) => t.tableName === name);
          if (existing) { ids.push(existing.id); continue; }
          const dbTable = GEN_DB_TABLES.find((t) => t.tableName === name);
          if (!dbTable) throw new Error(`数据库表不存在：${name}`);
          const row = tableRow(dbTable);
          const id = nextId('genTable');
          genTables.push({ id, ...row, synced: 1 });
          (GEN_DB_COLUMNS[name] || []).forEach((c) => genColumns.push({ id: nextId('genColumn'), ...columnRow(id, c) }));
          ids.push(id);
        }
        return { imported: ids.length, ids };
      });
    },
    genColumns: (tableId) => genColumns.filter((c) => c.tableId === Number(tableId)),
    genPreview(tableId) {
      const t = genTables.find((x) => x.id === Number(tableId));
      if (!t) throw new Error('代码生成表不存在');
      return codegenPreview(t, genColumns.filter((c) => c.tableId === t.id));
    },
    genUpdateTable(user, id, p) {
      return audited(user, '代码生成', '编辑', 'PUT', `/api/tool/gen/tables/${id}`, () => {
        const t = genTables.find((x) => x.id === Number(id));
        if (!t) throw new Error('代码生成表不存在');
        if (p.tableComment != null) t.tableComment = p.tableComment;
        if (p.synced != null) t.synced = p.synced ? 1 : 0;
        return { id: t.id };
      });
    },
    genFiles(tableId) {
      const t = genTables.find((x) => x.id === Number(tableId));
      if (!t) throw new Error('代码生成表不存在');
      return renderFiles(t, genColumns.filter((c) => c.tableId === t.id));
    },

    /* ── 工作台 ── */
    dashboard(user) {
      const scope = scopeOf(user);
      const os = operStats(operLogs, { range: '24h', now: nowStr() });
      const ls = loginStats(loginLogs, { range: '24h', now: nowStr() });
      return {
        nickname: user.nickname, roleName: roleNames(user.id), deptName: deptName(user.deptId),
        dataScope: scope.allScope ? 'ALL' : (scope.deptIds.length ? `部门[${scope.deptIds.join(',')}]＋本人` : '仅本人'),
        visibleUserCount: filterByScope(users, scope).length, totalUsers: users.length,
        menuCount: visibleMenus({ roleIds: roleIdsOf(user.id), menus, roleMenus: roleMenu, roleCodes: roleCodesOf(user.id) }).length,
        oper24h: os.total, operFailed: os.failed, login24h: ls.total, loginFailed: ls.failed,
        roleCount: roles.length, deptCount: depts.length,
      };
    },
  };
}