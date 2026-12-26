/**
 * scaffold-master 内化演示 · 核心编排（零依赖、可测）。
 * 权限/数据范围经 D09 变体点 resolvePermissionSet(config) 按配置选套（默认 scaffold）；
 * 代码生成/日志统计/CRUD 守卫消费 D01 领域服务；分页/CSV 属端侧 log-view。
 * 本文件只做编排与端侧 mutable 状态，业务规则全在纯内核。示例应用，非骨架业务层。
 */
import { createHash, randomBytes } from 'node:crypto';
import { resolvePermissionSet } from './policy.ts';
import { resolveDataScope, filterByScope } from './data-scope.ts';
import * as domainService from './domain-service.ts';
const { validate, required, phone, email, guardPassword, guardUserStatus, guardUsernameUnique, guardBuiltinAdmin, guardRoleCodeUnique, guardBuiltinRole, guardRoleInUse, guardPostCodeUnique, guardDeptHasChildren, guardDeptInUse } = domainService;
import { createCoreExtensions } from './core-extensions.ts';
import {
  DEPTS, POSTS, ROLES, USERS, USER_ROLE, USER_POST, MENUS, ROLE_MENU, ROLE_DEPTS,
  DICT_TYPES, DICT_DATA, CONFIGS, seedLogs,
} from './seed.ts';
import type {
  UserRecord, UserRow, Role, Dept, Post, Menu, MenuLikeNode, RoleMenu, UserRole, UserPost,
  DictType, DictData, Config, OperLog, LoginLog, GenTable, GenColumn, SessionUser, SessionInfo,
  ScopeCriteria, ScopeUser, AuditUser, SeqCounters, SeqKey, UserListQuery, RoleDeptGrant,
  CreateUserInput, UpdateUserInput, CreateRoleInput, UpdateRoleInput,
  CreateDeptInput, UpdateDeptInput, CreatePostInput, UpdatePostInput,
  CreateMenuInput, UpdateMenuInput,
} from './types.d.ts';

function hashPassword(password: string, salt: string = randomBytes(8).toString('hex')): string {
  return `${salt}:${createHash('sha256').update(`${salt}:${password}`).digest('hex')}`;
}
function verifyPassword(password: unknown, stored: unknown): boolean {
  const [salt, digest] = String(stored).split(':');
  if (!salt || !digest) return false;
  return createHash('sha256').update(`${salt}:${password}`).digest('hex') === digest;
}
const pad = (n: number): string => String(n).padStart(2, '0');
function nowStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
const clone = <T extends object>(a: readonly T[]): T[] => a.map((x) => ({ ...x }));

export function createAppState(config: { permissionSet?: string | undefined; [key: string]: unknown } = {}) {
  let persist: (() => void) | null = null;
  // 权限套按配置装配（变体点 D09_permission_rules）；缺省回退基线 scaffold。
  const perm = resolvePermissionSet(config);
  const { hasPermission, collectPermissions, visibleMenus, buildMenuTree } = perm;
  // mutable 状态（种子副本）
  const users: UserRecord[] = USERS.map((u) => ({ ...u, passwordHash: hashPassword(u.password) }));
  const roles: Role[] = clone(ROLES);
  const depts: Dept[] = clone(DEPTS);
  const posts: Post[] = clone(POSTS);
  const menus: Menu[] = clone(MENUS);
  const roleMenu: RoleMenu[] = clone(ROLE_MENU);
  const roleDepts: RoleDeptGrant[] = clone(ROLE_DEPTS);
  const userRole: UserRole[] = clone(USER_ROLE);
  const userPost: UserPost[] = clone(USER_POST);
  const dictTypes: DictType[] = clone(DICT_TYPES);
  const dictData: DictData[] = clone(DICT_DATA);
  const configs: Config[] = clone(CONFIGS);
  const { operLogs, loginLogs }: { operLogs: OperLog[]; loginLogs: LoginLog[] } = seedLogs(Date.now());
  const genTables: GenTable[] = []; // 已导入的生成表
  const genColumns: GenColumn[] = [];
  const sessions = new Map<string, number>();
  const seq: SeqCounters = { user: 100, role: 100, dept: 100, post: 100, menu: 9000, dictType: 100, dictData: 100, config: 100, genTable: 0, genColumn: 0, operLog: 100000, loginLog: 100000 };
  const nextId = (k: SeqKey): number => ++seq[k];

  const rolesOf = (userId: number): Role[] => {
    const ids = userRole.filter((ur) => ur.userId === userId).map((ur) => ur.roleId);
    return roles.filter((r) => ids.includes(r.id) && r.status === 1);
  };
  const roleCodesOf = (userId: number): string[] => rolesOf(userId).map((r) => r.code);
  const roleIdsOf = (userId: number): number[] => rolesOf(userId).map((r) => r.id);
  const permissionsOf = (user: SessionUser): string[] => collectPermissions({ roleIds: roleIdsOf(user.id), menus, roleMenus: roleMenu, roleCodes: roleCodesOf(user.id) });
  const can = (user: SessionUser, permission: string): boolean => hasPermission({ user, roleCodes: roleCodesOf(user.id), permissions: permissionsOf(user) }, permission);
  const scopeOf = (user: ScopeUser): ScopeCriteria => resolveDataScope({ user, roles: rolesOf(user.id), depts, roleDepts });
  const deptName = (id: number | null | undefined): string => depts.find((d) => d.id === id)?.name || '';
  const postNames = (userId: number): string => userPost.filter((up) => up.userId === userId).map((up) => posts.find((p) => p.id === up.postId)?.name).filter(Boolean).join(',');
  const roleNames = (userId: number): string => rolesOf(userId).map((r) => r.name).join(',');
  const initPassword = (): string => configs.find((c) => c.key === 'sys.user.initPassword')?.value || 'Yy@123456';
  const alertThreshold = (): number => Number(configs.find((c) => c.key === 'sys.login.alertThreshold')?.value) || 5;

  /* ── 日志记录 ── */
  function recordOper(user: AuditUser | null | undefined, module: string, action: string, requestMethod: string, requestUrl: string, requestParams: string, result: number, errorMsg: string, cost?: number): void {
    operLogs.push({
      id: nextId('operLog'), module, action, requestMethod, requestUrl, requestParams: requestParams || '',
      operName: user?.username || 'system', deptName: deptName(user?.deptId), ip: '127.0.0.1', location: '本地局域网',
      cost: cost ?? 1, result, errorMsg: errorMsg || '', operTime: nowStr(),
    });
  }
  function recordLogin(username: string, status: number, msg: string): void {
    loginLogs.push({ id: nextId('loginLog'), username, ip: '127.0.0.1', location: '本地局域网', browser: 'Demo Browser', os: 'Node', status, msg, loginTime: nowStr() });
  }
  /** 包装写操作：记录操作日志（成功/失败）。 */
  function audited<T>(user: AuditUser | null | undefined, module: string, action: string, method: string, url: string, fn: () => T): T {
    const t0 = Date.now();
    try {
      const r = fn();
      recordOper(user, module, action, method, url, '', 1, '', Date.now() - t0);
      if (persist) persist();
      return r;
    } catch (e) {
      recordOper(user, module, action, method, url, '', 0, e instanceof Error ? e.message : '', Date.now() - t0);
      throw e;
    }
  }

  const userRow = (u: UserRecord): UserRow => ({
    id: u.id, username: u.username, nickname: u.nickname, deptId: u.deptId,
    deptName: deptName(u.deptId), postName: postNames(u.id), roleName: roleNames(u.id),
    phone: u.phone || '', email: u.email || '', status: u.status, createTime: u.createTime || '', lastLogin: u.lastLogin || '',
  });
  const listUsers = (user: ScopeUser, query: UserListQuery = {}): UserRow[] => {
    let rows = filterByScope(users, scopeOf(user));
    const kw = String(query.keyword || '').trim().toLowerCase();
    if (kw) rows = rows.filter((u) => u.username.toLowerCase().includes(kw) || u.nickname.toLowerCase().includes(kw) || (u.phone || '').includes(kw));
    if (query.status != null && query.status !== '') rows = rows.filter((u) => Number(u.status) === Number(query.status));
    if (query.deptId != null && query.deptId !== '') rows = rows.filter((u) => u.deptId === Number(query.deptId));
    return rows.map(userRow);
  };

  const persistable = {
    users, roles, depts, posts, menus, roleMenu, roleDepts, userRole, userPost,
    dictTypes, dictData, configs, operLogs, loginLogs, genTables, genColumns, seq,
  };
  const fill = (target: unknown[], source: unknown): void => {
    if (!Array.isArray(source)) return;
    target.length = 0;
    target.push(...structuredClone(source));
  };
  return {
    setPersistence(fn: () => void): void { persist = fn; },
    snapshot() { return structuredClone(persistable); },
    restore(data: unknown): void {
      if (!data || typeof data !== 'object') return;
      const source = data as Record<string, unknown>;
      for (const [key, value] of Object.entries(persistable)) {
        if (Array.isArray(value)) fill(value, source[key]);
        else if (value && typeof value === 'object' && source[key]) Object.assign(value, source[key]);
      }
    },
    /* ── 认证 ── */
    login(username: string, password: string, meta: Record<string, unknown> = {}): SessionInfo | null {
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
    currentUser(token: string): SessionUser | null {
      const id = sessions.get(token);
      const u = users.find((x) => x.id === id);
      return u ? { id: u.id, username: u.username, nickname: u.nickname, status: u.status, deptId: u.deptId } : null;
    },
    logout(token: string): void { sessions.delete(token); },
    can, permissionsOf,
    visibleNav(user: SessionUser): MenuLikeNode[] {
      return buildMenuTree(visibleMenus({ roleIds: roleIdsOf(user.id), menus, roleMenus: roleMenu, roleCodes: roleCodesOf(user.id) }));
    },

    /* ── 用户 CRUD ── */
    listUsers, scopeOf,
    userOptions: () => ({ roles: roles.map((r) => ({ id: r.id, name: r.name })), posts: posts.map((p) => ({ id: p.id, name: p.name })), depts: depts.map((d) => ({ ...d })), initPassword: initPassword() }),
    createUser(user: AuditUser, p: CreateUserInput) {
      return audited(user, '用户管理', '新增', 'POST', '/api/system/users', () => {
        const errs = validate(p, { username: [required('请输入登录账号')], nickname: [required('请输入用户姓名')], password: [required('请输入初始密码'), (v: unknown) => (String(v).length < 6 ? '密码至少 6 位' : undefined)], deptId: [required('请选择所属部门')], roleId: [required('请选择角色')], phone: [phone], email: [email] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const g = guardUsernameUnique(users, p.username.trim()) || guardPassword(p.password);
        if (g) throw new Error(g);
        const id = nextId('user');
        users.push({ id, username: p.username.trim(), nickname: p.nickname.trim(), deptId: Number(p.deptId), status: p.status ?? 1, phone: p.phone || '', email: p.email || '', createTime: nowStr(), lastLogin: '', passwordHash: hashPassword(p.password) });
        if (p.roleId) userRole.push({ userId: id, roleId: Number(p.roleId) });
        if (p.postId) userPost.push({ userId: id, postId: Number(p.postId) });
        return userRow(users.find((u) => u.id === id)!);
      });
    },
    updateUser(user: AuditUser, id: unknown, p: UpdateUserInput) {
      return audited(user, '用户管理', '编辑', 'PUT', `/api/system/users/${id}`, () => {
        const u = users.find((x) => x.id === Number(id));
        if (!u) throw new Error('用户不存在或已删除');
        const errs = validate(p, { nickname: [required('请输入用户姓名')], deptId: [required('请选择所属部门')], phone: [phone], email: [email] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        Object.assign(u, { nickname: p.nickname.trim(), deptId: Number(p.deptId), phone: p.phone || '', email: p.email || '', status: p.status ?? u.status });
        if (p.roleId != null) { for (let i = userRole.length - 1; i >= 0; i--) { const ur = userRole[i]; if (ur && ur.userId === u.id) userRole.splice(i, 1); } if (p.roleId) userRole.push({ userId: u.id, roleId: Number(p.roleId) }); }
        if (p.postId != null) { for (let i = userPost.length - 1; i >= 0; i--) { const up = userPost[i]; if (up && up.userId === u.id) userPost.splice(i, 1); } if (p.postId) userPost.push({ userId: u.id, postId: Number(p.postId) }); }
        return userRow(u);
      });
    },
    removeUser(user: AuditUser, id: unknown) {
      return audited(user, '用户管理', '删除', 'DELETE', `/api/system/users/${id}`, () => {
        const u = users.find((x) => x.id === Number(id));
        if (!u) throw new Error('用户不存在或已删除');
        const g = guardBuiltinAdmin(u, 'remove');
        if (g) throw new Error(g);
        users.splice(users.indexOf(u), 1);
        for (let i = userRole.length - 1; i >= 0; i--) { const ur = userRole[i]; if (ur && ur.userId === u.id) userRole.splice(i, 1); }
        for (let i = userPost.length - 1; i >= 0; i--) { const up = userPost[i]; if (up && up.userId === u.id) userPost.splice(i, 1); }
        return { ok: true };
      });
    },
    updateUserStatus(user: AuditUser, id: unknown, status: unknown) {
      return audited(user, '用户管理', '编辑', 'PUT', `/api/system/users/${id}/status`, () => {
        const u = users.find((x) => x.id === Number(id));
        if (!u) throw new Error('用户不存在或已删除');
        const g = guardUserStatus(status) || (Number(status) === 0 ? guardBuiltinAdmin(u, 'disable') : null);
        if (g) throw new Error(g);
        u.status = Number(status);
        return userRow(u);
      });
    },
    resetPassword(user: AuditUser, id: unknown, password: string) {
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
    createRole(user: AuditUser, p: CreateRoleInput) {
      return audited(user, '角色管理', '新增', 'POST', '/api/system/roles', () => {
        const errs = validate(p, { name: [required('请输入角色名称')], code: [required('请输入权限字符')], dataScope: [required('请选择数据范围')] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const g = guardRoleCodeUnique(roles, p.code.trim());
        if (g) throw new Error(g);
        const id = nextId('role');
        roles.push({ id, name: p.name.trim(), code: p.code.trim(), dataScope: p.dataScope, sort: p.sort ?? roles.length + 1, status: p.status ?? 1, builtin: 0 });
        if (Array.isArray(p.menuIds)) p.menuIds.forEach((mid: unknown) => roleMenu.push({ roleId: id, menuId: Number(mid) }));
        return { id };
      });
    },
    updateRole(user: AuditUser, id: unknown, p: UpdateRoleInput) {
      return audited(user, '角色管理', '编辑', 'PUT', `/api/system/roles/${id}`, () => {
        const r = roles.find((x) => x.id === Number(id));
        if (!r) throw new Error('角色不存在或已删除');
        const g = guardBuiltinRole(r);
        if (g) throw new Error(g);
        if (p.code && p.code !== r.code) { const gu = guardRoleCodeUnique(roles, p.code.trim(), r.id); if (gu) throw new Error(gu); }
        Object.assign(r, { name: p.name ?? r.name, code: p.code ? p.code.trim() : r.code, dataScope: p.dataScope ?? r.dataScope, sort: p.sort ?? r.sort, status: p.status ?? r.status });
        if (Array.isArray(p.menuIds)) { for (let i = roleMenu.length - 1; i >= 0; i--) { const rm = roleMenu[i]; if (rm && rm.roleId === r.id) roleMenu.splice(i, 1); } p.menuIds.forEach((mid: unknown) => roleMenu.push({ roleId: r.id, menuId: Number(mid) })); }
        return { id: r.id };
      });
    },
    removeRole(user: AuditUser, id: unknown) {
      return audited(user, '角色管理', '删除', 'DELETE', `/api/system/roles/${id}`, () => {
        const r = roles.find((x) => x.id === Number(id));
        if (!r) throw new Error('角色不存在或已删除');
        const g = guardBuiltinRole(r) || guardRoleInUse(userRole, r.id);
        if (g) throw new Error(g);
        roles.splice(roles.indexOf(r), 1);
        for (let i = roleMenu.length - 1; i >= 0; i--) { const rm = roleMenu[i]; if (rm && rm.roleId === r.id) roleMenu.splice(i, 1); }
        return { ok: true };
      });
    },

    /* ── 部门 CRUD ── */
    depts: () => depts.map((d) => ({ ...d, deptName: d.name })),
    createDept(user: AuditUser, p: CreateDeptInput) {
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
    updateDept(user: AuditUser, id: unknown, p: UpdateDeptInput) {
      return audited(user, '部门管理', '编辑', 'PUT', `/api/system/depts/${id}`, () => {
        const d = depts.find((x) => x.id === Number(id));
        if (!d) throw new Error('部门不存在或已删除');
        Object.assign(d, { name: p.name ?? d.name, leader: p.leader ?? d.leader, sort: p.sort ?? d.sort, status: p.status ?? d.status });
        return { id: d.id };
      });
    },
    removeDept(user: AuditUser, id: unknown) {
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
    createPost(user: AuditUser, p: CreatePostInput) {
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
    updatePost(user: AuditUser, id: unknown, p: UpdatePostInput) {
      return audited(user, '岗位管理', '编辑', 'PUT', `/api/system/posts/${id}`, () => {
        const x = posts.find((y) => y.id === Number(id));
        if (!x) throw new Error('岗位不存在或已删除');
        if (p.code && p.code !== x.code) { const g = guardPostCodeUnique(posts, p.code.trim(), x.id); if (g) throw new Error(g); }
        Object.assign(x, { name: p.name ?? x.name, code: p.code ? p.code.trim() : x.code, sort: p.sort ?? x.sort, status: p.status ?? x.status });
        return { id: x.id };
      });
    },
    removePost(user: AuditUser, id: unknown) {
      return audited(user, '岗位管理', '删除', 'DELETE', `/api/system/posts/${id}`, () => {
        const x = posts.find((y) => y.id === Number(id));
        if (!x) throw new Error('岗位不存在或已删除');
        posts.splice(posts.indexOf(x), 1);
        return { ok: true };
      });
    },

    /* ── 菜单 CRUD ── */
    menus: () => buildMenuTree(menus),
    createMenu(user: AuditUser, p: CreateMenuInput) {
      return audited(user, '菜单管理', '新增', 'POST', '/api/system/menus', () => {
        const errs = validate(p, { name: [required('请输入菜单名称')], menuType: [required('请选择菜单类型')] });
        if (Object.keys(errs).length) throw new Error(Object.values(errs)[0]);
        const id = nextId('menu');
        menus.push({ id, parentId: Number(p.parentId) || 0, name: p.name.trim(), menuType: p.menuType, icon: p.icon || '', permission: p.permission || '', path: p.path || '', sort: p.sort ?? menus.length + 1, visible: p.visible ?? 1, status: p.status ?? 1 });
        return { id };
      });
    },
    updateMenu(user: AuditUser, id: unknown, p: UpdateMenuInput) {
      return audited(user, '菜单管理', '编辑', 'PUT', `/api/system/menus/${id}`, () => {
        const m = menus.find((x) => x.id === Number(id));
        if (!m) throw new Error('菜单不存在');
        Object.assign(m, { name: p.name ?? m.name, menuType: p.menuType ?? m.menuType, icon: p.icon ?? m.icon, permission: p.permission ?? m.permission, path: p.path ?? m.path, sort: p.sort ?? m.sort, visible: p.visible ?? m.visible, status: p.status ?? m.status });
        return { id: m.id };
      });
    },
    removeMenu(user: AuditUser, id: unknown) {
      return audited(user, '菜单管理', '删除', 'DELETE', `/api/system/menus/${id}`, () => {
        const m = menus.find((x) => x.id === Number(id));
        if (!m) throw new Error('菜单不存在');
        if (menus.some((x) => x.parentId === m.id)) throw new Error('存在子菜单，不能删除');
        menus.splice(menus.indexOf(m), 1);
        for (let i = roleMenu.length - 1; i >= 0; i--) { const rm = roleMenu[i]; if (rm && rm.menuId === m.id) roleMenu.splice(i, 1); }
        return { ok: true };
      });
    },

    ...createCoreExtensions({
      users, roles, depts, menus, roleMenu, dictTypes, dictData, configs, operLogs, loginLogs,
      genTables, genColumns, audited, nextId, nowStr, deptName, roleNames, scopeOf,
      roleIdsOf, roleCodesOf, visibleMenus, alertThreshold,
    }),
  };
}
