/**
 * C05 装配根 · 系统管理域桥（S28）。
 * 复用同一套 C05 CRUD 管道管理用户/角色/菜单/组织/部门/字典/参数/通知模板/审计日志；
 * 只做 F04 账户/角色策略与系统域资源的同步、密码不回传、空租户种子初始化，不复制认证或存储实现。
 */
const DEFAULT_ROLE_META = Object.freeze({
  admin: { name: '管理员', dataScope: 'ALL' },
  sales: { name: '销售', dataScope: 'DEPT' },
  viewer: { name: '访客', dataScope: 'SELF' },
});

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function httpError(status, message, code = 'REQUEST_FAILED', fields) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  if (fields) error.fields = fields;
  return error;
}

function resultError(result, fallback = '系统域操作失败') {
  const status = Number.isInteger(result?.status) ? result.status : 500;
  const body = result?.body ?? {};
  return httpError(status, body.error || fallback, body.code || 'REQUEST_FAILED', body.fields);
}

function parsePermissions(value) {
  let raw = value;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return [];
    try { raw = JSON.parse(text); } catch { return []; }
  }
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()))];
}

function actorHasPermission(actor, permission) {
  if (!actor) return false;
  const perms = actor.perms;
  if (Array.isArray(perms)) return perms.includes('*') || perms.includes(permission);
  if (perms instanceof Set) return perms.has('*') || perms.has(permission);
  if (typeof perms === 'string') {
    const list = perms.split(',').map((x) => x.trim());
    return list.includes('*') || list.includes(permission);
  }
  return false;
}

/**
 * @param {object} options
 * @param {object} options.app createCrudApplication 产物
 * @param {object} options.auth F04 createMemoryAuth 产物（带 service/accountControl）
 * @param {string} [options.tenant] 默认租户
 * @param {Record<string,string[]>} [options.defaultRolePermissions] 默认角色权限点（兜底）
 * @param {Array<object>} [options.contracts] 系统域/业务契约（菜单种子来源）
 * @param {(contract: object) => Array<object>} [options.menuSeedFor] 契约 → 菜单种子（由 I02 注入）
 */
export function createSystemAdminBridge(options = {}) {
  const {
    app, auth, tenant = 't1', defaultRolePermissions = {},
    contracts = [], menuSeedFor,
  } = options;
  if (!app || typeof app.dispatchAs !== 'function') throw new TypeError('createSystemAdminBridge 需要 C05 app');
  if (!auth || typeof auth.listUsers !== 'function' || typeof auth.createUser !== 'function') {
    throw new TypeError('createSystemAdminBridge 需要 F04 auth 适配器');
  }
  const bootstrapActor = Object.freeze({ id: 'system-bridge', name: '系统桥', role: 'admin', perms: ['*'], allScope: true });
  const rolePermissions = new Map();
  const roleDataScope = new Map();
  const profileByAccount = new Map();
  const profileById = new Map();
  const authIdToAccount = new Map();
  const accountToAuthId = new Map();
  let refreshingRoles = false;
  let refreshingProfiles = false;

  async function dispatch(resource, action, payload = {}, { tenantId = tenant, actor = bootstrapActor } = {}) {
    return app.dispatchAs({ resource, action, actor, tenant: tenantId, payload });
  }

  async function listAll(resource, tenantId = tenant) {
    const rows = [];
    let page = 1;
    for (;;) {
      const result = await dispatch(resource, 'page', { page, pageSize: 200 }, { tenantId });
      if (result.status !== 200) throw resultError(result, `读取 ${resource} 失败`);
      const batch = Array.isArray(result.body?.rows) ? result.body.rows : [];
      rows.push(...batch);
      const total = Number(result.body?.total ?? rows.length);
      if (batch.length === 0 || rows.length >= total || page >= 50) break;
      page += 1;
    }
    return rows;
  }

  async function refreshRoles(tenantId = tenant) {
    if (refreshingRoles) return;
    refreshingRoles = true;
    try {
      const rows = await listAll('roles', tenantId);
      const nextPerms = new Map();
      const nextScope = new Map();
      for (const row of rows) {
        const code = String(row.code ?? '').trim();
        if (!code) continue;
        nextPerms.set(code, parsePermissions(row.permissions));
        nextScope.set(code, row.dataScope || 'SELF');
      }
      rolePermissions.clear();
      roleDataScope.clear();
      for (const [code, perms] of nextPerms) rolePermissions.set(code, perms);
      for (const [code, scope] of nextScope) roleDataScope.set(code, scope);
    } finally {
      refreshingRoles = false;
    }
  }

  async function refreshProfiles(tenantId = tenant) {
    if (refreshingProfiles) return;
    refreshingProfiles = true;
    try {
      const rows = await listAll('users', tenantId);
      profileByAccount.clear();
      profileById.clear();
      for (const row of rows) {
        profileByAccount.set(String(row.account), row);
        profileById.set(row.id, row);
      }
    } finally {
      refreshingProfiles = false;
    }
  }

  async function observe(info) {
    if (!info || info.result?.status !== 200) return;
    if (info.resource === 'roles' && ['add', 'update', 'remove', 'restore', 'purge'].includes(info.verb)) {
      await refreshRoles(info.tenant ?? tenant);
    }
    if (info.resource === 'users' && ['add', 'update', 'remove', 'restore', 'purge'].includes(info.verb)) {
      await refreshProfiles(info.tenant ?? tenant);
    }
  }

  async function syncFromAuth({ adminCookie, tenant: tenantId = tenant, actor = bootstrapActor } = {}) {
    if (!adminCookie) throw httpError(400, '需要管理员会话', 'ADMIN_SESSION_REQUIRED');
    const authUsers = await auth.listUsers(adminCookie);
    const existing = await listAll('users', tenantId);
    const byAccount = new Map(existing.map((r) => [String(r.account), r]));
    let created = 0;
    let updated = 0;
    for (const au of authUsers) {
      const account = String(au.account ?? '');
      if (!account) continue;
      authIdToAccount.set(au.id, account);
      accountToAuthId.set(account, au.id);
      const desired = {
        account,
        name: au.name || account,
        role: au.role || 'viewer',
        status: au.banned ? 'disabled' : 'active',
      };
      const current = byAccount.get(account);
      if (!current) {
        const res = await dispatch('users', 'add', desired, { tenantId, actor });
        if (res.status !== 200) throw resultError(res, '初始化用户档案失败');
        byAccount.set(account, res.body);
        created += 1;
      } else {
        const patch = {};
        for (const key of ['name', 'role', 'status']) if (current[key] !== desired[key]) patch[key] = desired[key];
        if (Object.keys(patch).length) {
          const res = await dispatch('users', 'update', { id: current.id, values: patch, ...(current.version !== undefined ? { version: current.version } : {}) }, { tenantId, actor });
          if (res.status !== 200) throw resultError(res, '同步用户档案失败');
          byAccount.set(account, res.body);
          updated += 1;
        }
      }
    }
    await refreshProfiles(tenantId);
    return { accounts: authUsers.length, created, updated };
  }

  async function ensureUnique(resource, code, payload, tenantId, count) {
    const rows = await listAll(resource, tenantId);
    const hit = rows.find((r) => String(r.code ?? '') === code);
    if (hit) return hit;
    const res = await dispatch(resource, 'add', payload, { tenantId, actor: bootstrapActor });
    if (res.status !== 200) throw resultError(res, `初始化 ${resource} 种子失败`);
    if (count) count.created += 1;
    return res.body;
  }

  async function bootstrap({ tenant: tenantId = tenant, actor = bootstrapActor } = {}) {
    const counts = { roles: { created: 0 }, menus: { created: 0 }, organizations: { created: 0 }, departments: { created: 0 }, dictionaries: { created: 0 }, parameters: { created: 0 }, templates: { created: 0 } };
    const existingRoles = await listAll('roles', tenantId);
    const roleByCode = new Map(existingRoles.map((r) => [String(r.code), r]));
    for (const [code, perms] of Object.entries(defaultRolePermissions)) {
      if (roleByCode.has(code)) continue;
      const meta = DEFAULT_ROLE_META[code] ?? { name: code, dataScope: 'SELF' };
      const res = await dispatch('roles', 'add', { code, name: meta.name, dataScope: meta.dataScope, permissions: [...perms] }, { tenantId, actor });
      if (res.status !== 200) throw resultError(res, '初始化角色种子失败');
      roleByCode.set(code, res.body);
      counts.roles.created += 1;
    }
    await refreshRoles(tenantId);

    const orgRoot = await ensureUnique('organizations', 'root', { code: 'root', name: '默认组织', sort: 0, remark: '租户初始化' }, tenantId, counts.organizations);
    const deptRoot = await ensureUnique('departments', 'root', { code: 'root', name: '默认部门', orgId: orgRoot.id, sort: 0, remark: '租户初始化' }, tenantId, counts.departments);
    await ensureUnique('parameters', 'system.name', { code: 'system.name', name: '系统名称', value: '开物', scope: 'tenant', remark: '租户初始化' }, tenantId, counts.parameters);
    await ensureUnique('parameters', 'system.pageSize', { code: 'system.pageSize', name: '默认分页大小', value: '20', scope: 'tenant', remark: '租户初始化' }, tenantId, counts.parameters);
    await ensureUnique('dictionaries', 'customer_level', { code: 'customer_level', label: '客户等级', value: 'vip', sort: 1, remark: '租户初始化' }, tenantId, counts.dictionaries);
    await ensureUnique('notification-templates', 'welcome', { code: 'welcome', name: '欢迎通知', channel: 'system', subject: '欢迎加入', body: '欢迎 {{name}}', enabled: true, remark: '租户初始化' }, tenantId, counts.templates);

    if (typeof menuSeedFor === 'function') {
      const existingMenus = await listAll('menus', tenantId);
      const menuByCode = new Map(existingMenus.map((m) => [String(m.code), m]));
      for (const contract of contracts) {
        const seeds = menuSeedFor(contract) || [];
        const idMap = new Map();
        for (const seed of seeds) {
          const code = String(seed.code ?? '');
          if (!code) continue;
          let row = menuByCode.get(code);
          if (!row) {
            const parentId = seed.parent ? (idMap.get(seed.parent) ?? menuByCode.get(seed.parent)?.id ?? null) : null;
            const res = await dispatch('menus', 'add', {
              code,
              label: seed.label ?? code,
              type: seed.type ?? 'menu',
              parentId,
              path: seed.path ?? null,
              permission: seed.permission ?? code,
              sort: seed.sort ?? 0,
            }, { tenantId, actor });
            if (res.status !== 200) throw resultError(res, `初始化菜单种子失败：${code}`);
            row = res.body;
            menuByCode.set(code, row);
            counts.menus.created += 1;
          }
          if (seed.id) idMap.set(seed.id, row.id);
        }
      }
    }
    return { tenant: tenantId, counts, deptRootId: deptRoot.id, orgRootId: orgRoot.id };
  }

  function actorFor(authUserId, req = {}) {
    const account = authIdToAccount.get(authUserId);
    const header = req.headers ?? {};
    const allScopeHeader = header['x-all-scope'] === '1';
    if (!account) {
      return { id: authUserId, allScope: allScopeHeader, account: null, perms: undefined };
    }
    const profile = profileByAccount.get(account);
    if (!profile || profile.status === 'disabled') return null;
    const role = profile.role || 'viewer';
    const perms = rolePermissions.has(role) ? rolePermissions.get(role) : (defaultRolePermissions[role] ?? []);
    const scope = roleDataScope.get(role) ?? (DEFAULT_ROLE_META[role]?.dataScope ?? 'SELF');
    return {
      id: authUserId,
      account,
      name: profile?.name ?? account,
      role,
      perms: [...perms],
      allScope: scope === 'ALL' || allScopeHeader,
      deptId: profile?.deptId ?? null,
      deptIds: profile?.deptId ? [profile.deptId] : [],
      status: profile?.status ?? 'active',
    };
  }

  function errorWithFields(error, fallbackField = '_') {
    const message = error?.message || '操作失败';
    const fields = {};
    if (/账号已存在|已存在/.test(message)) fields.account = '账号已存在';
    else if (/密码|口令/.test(message)) fields.password = message;
    else fields[fallbackField] = message;
    const status = /已存在/.test(message) ? 409 : 400;
    return httpError(status, message, 'AUTH_SYNC_FAILED', fields);
  }

  async function createUser({ adminCookie, actor, tenant: tenantId = tenant, values } = {}) {
    if (!isPlainObject(values)) throw httpError(400, '用户数据必须是对象', 'VALIDATION_FAILED');
    const password = typeof values.password === 'string' ? values.password : '';
    if (!password.trim()) throw httpError(400, '密码必填', 'VALIDATION_FAILED', { password: '密码必填' });
    const profileInput = { ...values };
    delete profileInput.password;
    if (!profileInput.role) profileInput.role = 'viewer';
    const created = await dispatch('users', 'add', profileInput, { tenantId, actor });
    if (created.status !== 200) throw resultError(created, '用户档案创建失败');
    const profile = created.body;
    try {
      await auth.createUser(adminCookie, { account: profileInput.account, password, name: profileInput.name });
      const authUsers = await auth.listUsers(adminCookie);
      const au = authUsers.find((u) => u.account === profileInput.account);
      if (!au) throw new Error('F04 账户创建后未找到');
      if (typeof auth.accountControl?.setUserRole === 'function') {
        await auth.accountControl.setUserRole(adminCookie, au.id, profileInput.role);
      }
      authIdToAccount.set(au.id, profileInput.account);
      accountToAuthId.set(profileInput.account, au.id);
      profileByAccount.set(profileInput.account, profile);
      profileById.set(profile.id, profile);
      return profile;
    } catch (error) {
      try {
        await dispatch('users', 'remove', { id: profile.id, ...(profile.version !== undefined ? { version: profile.version } : {}) }, { tenantId, actor });
      } catch { /* 补偿失败交给审计/人工核对 */ }
      throw errorWithFields(error, 'password');
    }
  }

  async function findAuthUser(adminCookie, account) {
    if (accountToAuthId.has(account)) return { id: accountToAuthId.get(account), account };
    const list = await auth.listUsers(adminCookie);
    const hit = list.find((u) => u.account === account);
    if (hit) {
      authIdToAccount.set(hit.id, account);
      accountToAuthId.set(account, hit.id);
    }
    return hit ?? null;
  }

  async function updateUser({ adminCookie, actor, tenant: tenantId = tenant, payload } = {}) {
    if (!isPlainObject(payload)) throw httpError(400, '更新输入必须是对象', 'VALIDATION_FAILED');
    const { id, values, version } = payload;
    if (!isPlainObject(values)) throw httpError(400, 'values 必须是字段对象', 'VALIDATION_FAILED', { values: '必须是字段对象' });
    const currentBefore = profileById.get(id) ?? (await dispatch('users', 'info', { id }, { tenantId, actor })).body;
    if (values.account !== undefined && String(values.account) !== String(currentBefore?.account)) {
      throw httpError(400, '账号不可修改', 'VALIDATION_FAILED', { account: '账号不可修改' });
    }
    const password = typeof values.password === 'string' && values.password.trim() ? values.password : null;
    const profileValues = { ...values };
    delete profileValues.password;
    let profile = currentBefore;
    if (Object.keys(profileValues).length > 0) {
      const res = await dispatch('users', 'update', { id, values: profileValues, ...(version !== undefined ? { version } : {}) }, { tenantId, actor });
      if (res.status !== 200) throw resultError(res, '用户档案更新失败');
      profile = res.body;
    } else if (!actorHasPermission(actor, 'users:update')) {
      throw httpError(403, '无权修改用户', 'FORBIDDEN');
    }
    const merged = { ...currentBefore, ...profileValues };
    const au = await findAuthUser(adminCookie, merged.account);
    if (!au) throw httpError(400, 'F04 账户不存在', 'AUTH_SYNC_FAILED', { account: '账户不存在' });
    try {
      if (merged.role !== undefined && merged.role !== currentBefore.role && typeof auth.accountControl?.setUserRole === 'function') {
        await auth.accountControl.setUserRole(adminCookie, au.id, merged.role);
      }
      if (merged.status !== undefined && merged.status !== currentBefore.status) {
        await auth.setBanned(adminCookie, au.id, merged.status === 'disabled');
      }
      if (password) await auth.setUserPassword(adminCookie, au.id, password);
    } catch (error) {
      throw errorWithFields(error, 'password');
    }
    if (profile?.id) {
      profileByAccount.set(profile.account, profile);
      profileById.set(profile.id, profile);
    }
    return profile;
  }

  async function removeUser({ adminCookie, actor, tenant: tenantId = tenant, payload } = {}) {
    if (!isPlainObject(payload)) throw httpError(400, '删除输入必须是对象', 'VALIDATION_FAILED');
    const { id, version } = payload;
    const current = profileById.get(id) ?? (await dispatch('users', 'info', { id }, { tenantId, actor })).body;
    const res = await dispatch('users', 'remove', { id, ...(version !== undefined ? { version } : {}) }, { tenantId, actor });
    if (res.status !== 200) throw resultError(res, '用户档案删除失败');
    try {
      const au = await findAuthUser(adminCookie, current.account);
      if (au) {
        await auth.setBanned(adminCookie, au.id, true);
        if (typeof auth.accountControl?.revokeUserSessions === 'function') await auth.accountControl.revokeUserSessions(au.id);
      }
    } catch (error) {
      throw errorWithFields(error, 'account');
    }
    if (current?.account) {
      accountToAuthId.delete(String(current.account));
      profileByAccount.delete(String(current.account));
    }
    profileById.delete(id);
    return res.body;
  }

  return Object.freeze({
    bootstrap,
    syncFromAuth,
    observe,
    refreshRoles,
    refreshProfiles,
    actorFor,
    createUser,
    updateUser,
    removeUser,
    rolePermissions: () => new Map([...rolePermissions.entries()].map(([k, v]) => [k, [...v]])),
    bootstrapActor,
  });
}
