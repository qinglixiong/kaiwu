
// 由 data-ops.mjs 拆分出的纯函数实现（经 __ctx 注入依赖）
export async function canImpl(__ctx, user, perm) {
  const { policy, can } = __ctx;

    try { return (await Promise.resolve(policy.can(user, perm))) === true; } catch { return false; }

}
export async function requireUserImpl(__ctx, user) {
  const { UnauthorizedError } = __ctx;

    if (!user || user.id === undefined || user.id === null || user.id === '') throw new UnauthorizedError();
    return user;

}
export async function requirePermissionImpl(__ctx, user, perm) {
  const { ForbiddenError, can, requireUser } = __ctx;

    await requireUser(user);
    if (!(await can(user, perm))) throw new ForbiddenError(`没有操作权限：${perm}`);

}
export async function scopeOfImpl(__ctx, user) {
  const { configError, deptRows, deptSubtreeIds, isPlainObject, policy } = __ctx;

    const raw = await Promise.resolve(policy.scope(user));
    if (!isPlainObject(raw) || typeof raw.allScope !== 'boolean') throw configError('policy.scope 必须返回 {allScope,userId,deptIds}');
    let deptIds = Array.isArray(raw.deptIds) ? [...raw.deptIds] : [];
    if (Array.isArray(deptRows) && deptRows.length && deptIds.length) {
      deptIds = deptSubtreeIds(deptRows, deptIds);
    }
    return { allScope: raw.allScope === true, userId: raw.userId ?? null, deptIds };

}
export function ctxOfImpl(__ctx, user, tenant) {
  const { now } = __ctx;

    return { user, tenant, now: now() };

}
export function rowInScopeForImpl(__ctx, contractDef, row, criteria) {
  const { rowInScope } = __ctx;

    const scope = contractDef.dataScope ?? { ownerField: 'id', deptField: 'deptId' };
    return rowInScope({ id: row?.[scope.ownerField], deptId: row?.[scope.deptField] }, criteria);

}
export async function rowAllowedImpl(__ctx, contractDef, row, user, criteria, ctx) {
  const { can, compileRowCondition, isShareActive, now, rowInScopeFor } = __ctx;

    if (rowInScopeFor(contractDef, row, criteria)) {
      if (!contractDef.rowPolicy) return true;
      if (await can(user, contractDef.rowPolicy.bypassPermission)) return true;
      const compiled = compileRowCondition(contractDef.rowPolicy.condition, ctx);
      if (compiled && compiled.matches(row)) return true;
    }
    if (contractDef.sharing === true && Array.isArray(row?._shares)) {
      if (row._shares.some((s) => isShareActive(s, { userId: user.id, now: ctx.now }))) return true;
    }
    return false;

}
export function maskAuditImpl(__ctx, contractDef, row) {
  const { maskFields } = __ctx;

    return maskFields(contractDef, row);

}
export async function writeAuditImpl(__ctx, contractDef, action, user, id, before, after, tenant, extra = {}) {
  const { now, audit, maskAudit } = __ctx;

    if (contractDef.audit === false || !audit) return;
    const entry = {
      resource: contractDef.name,
      action,
      id,
      user: user?.id ?? null,
      tenant: tenant ?? user?.tenantId ?? null,
      at: now(),
      before: maskAudit(contractDef, before),
      after: maskAudit(contractDef, after),
      ...extra,
    };
    if (typeof audit === 'function') await audit(entry);
    else await audit.record(entry);

}
export function aadOfImpl(__ctx, contractDef, row, field) {

    return `${row.tenantId ?? row.tenant ?? ''}:${contractDef.name}:${row.id}:${field}`;

}
export async function projectRowImpl(__ctx, contractDef, row, user, tenant, criteria, ctx) {
  const { aadOf, allowsFieldRead, can, encryption, readPermissionOf } = __ctx;

    if (!row) return row;
    const out = { ...row };
    delete out._shares;
    for (const field of contractDef.fields) {
      if (field.persist === false) { delete out[field.name]; continue; }
      if (!Object.prototype.hasOwnProperty.call(row, field.name)) continue;
      const need = readPermissionOf(contractDef, field);
      const allowedPerm = !need || (await can(user, need));
      if (!allowedPerm || !allowsFieldRead(field, row, ctx)) {
        out[field.name] = '***';
        continue;
      }
      if (field.encrypted && typeof row[field.name] === 'string' && row[field.name].startsWith('k:')) {
        try {
          out[field.name] = await encryption.decrypt(row[field.name], { aad: aadOf(contractDef, row, field.name) });
        } catch {
          out[field.name] = '***';
        }
      }
    }
    return out;

}
export async function encryptFieldsImpl(__ctx, contractDef, row, input, existing = null) {
  const { ValidationError, aadOf, encryption } = __ctx;

    const out = { ...row };
    for (const field of contractDef.fields) {
      if (!field.encrypted) continue;
      if (!Object.prototype.hasOwnProperty.call(input, field.name)) continue;
      if (existing && input[field.name] === null) { out[field.name] = null; continue; }
      if (input[field.name] === null || input[field.name] === undefined || input[field.name] === '') { out[field.name] = input[field.name] ?? null; continue; }
      if (typeof input[field.name] === 'string' && input[field.name].startsWith('k:')) {
        throw new ValidationError(`字段「${field.label || field.name}」不接受密文字面量`);
      }
      out[field.name] = await encryption.encrypt(String(input[field.name]), { aad: aadOf(contractDef, row, field.name) });
    }
    return out;

}
export async function assertFieldWriteImpl(__ctx, contractDef, values, current, user, ctx) {
  const { ForbiddenError, allowsFieldWrite, can, writePermissionOf } = __ctx;

    for (const field of contractDef.fields) {
      if (!Object.prototype.hasOwnProperty.call(values, field.name)) continue;
      if (field.readonly) continue;
      const need = writePermissionOf(contractDef, field);
      if (need && !(await can(user, need))) throw new ForbiddenError(`无权修改字段「${field.label || field.name}」`);
      if (!allowsFieldWrite(field, values, current ?? {}, ctx)) throw new ForbiddenError(`字段「${field.label || field.name}」当前条件不允许写入`);
    }

}
export async function assertUniqueImpl(__ctx, contractDef, values, excludeId, tenant) {
  const { ValidationError, list, source } = __ctx;

    const uniques = contractDef.fields.filter((f) => f.unique && Object.prototype.hasOwnProperty.call(values, f.name));
    if (uniques.length === 0) return;
    const all = (await source(contractDef.name).list({})).rows ?? [];
    for (const f of uniques) {
      const v = values[f.name];
      if (v === null || v === undefined || v === '') continue;
      const conflict = all.some((r) => r.id !== excludeId && r[f.name] === v && !(contractDef.softDelete && r[contractDef.softDelete.deletedField] === true));
      if (conflict) throw new ValidationError(`${f.label || f.name}已存在`, { [f.name]: '已存在' });
    }

}
export function isDeletedImpl(__ctx, contractDef, row) {

    return Boolean(contractDef.softDelete && row?.[contractDef.softDelete.deletedField] === true);

}
export async function loadRowImpl(__ctx, contractDef, id, user, tenant, { includeDeleted = false, allowShared = true } = {}) {
  const { ForbiddenError, NotFoundError, ValidationError, ctxOf, isDeleted, rowAllowed, scopeOf, source } = __ctx;

    if (typeof id !== 'string' || !id.trim()) throw new ValidationError('缺少记录 id', { id: '缺少 id' });
    const row = await source(contractDef.name).get(id);
    if (!row) throw new NotFoundError(contractDef.title || contractDef.name, id);
    if (!includeDeleted && isDeleted(contractDef, row)) throw new NotFoundError(contractDef.title || contractDef.name, id);
    const criteria = await scopeOf(user);
    const ctx = ctxOf(user, tenant);
    if (allowShared) {
      if (!(await rowAllowed(contractDef, row, user, criteria, ctx))) throw new ForbiddenError('无权访问该记录');
    }
    return { row, criteria, ctx };

}
export async function invalidateImpl(__ctx, contractName, tenant = '*') {
  const { stats, cache, invalidate } = __ctx;

    stats.invalidations += 1;
    if (!cache) return 0;
    return cache.invalidate(`dataops:${tenant}:${contractName}:*`);

}
export function listKeyImpl(__ctx, contractDef, user, tenant, opts) {
  const { list } = __ctx;

    return `dataops:${tenant ?? ''}:${contractDef.name}:list:${user.id}:${JSON.stringify({ includeDeleted: opts.includeDeleted === true, filter: opts.filter ?? null })}`;

}
export async function allRowsImpl(__ctx, { resource, user, tenant, includeDeleted = false, filter = null, bypassCache = false } = {}) {
  const { cache, cacheTtlMs, compileRowCondition, contract, ctxOf, isDeleted, list, listKey, permissionsOf, projectRow, requirePermission, rowAllowed, scopeOf, source, stats } = __ctx;

    const contractDef = contract(resource);
    await requirePermission(user, permissionsOf(contractDef).list);
    const criteria = await scopeOf(user);
    const ctx = ctxOf(user, tenant);
    const key = listKey(contractDef, user, tenant, { includeDeleted, filter });
    const hasEncrypted = contractDef.fields.some((f) => f.encrypted);
    if (cache && !bypassCache && !hasEncrypted && filter === null) {
      const hit = await cache.get(key);
      if (hit !== undefined) { stats.cacheHits += 1; return hit; }
      stats.cacheMisses += 1;
    }
    const raw = (await source(contractDef.name).list({})).rows ?? [];
    const visible = [];
    for (const row of raw) {
      if (!includeDeleted && isDeleted(contractDef, row)) continue;
      if (!(await rowAllowed(contractDef, row, user, criteria, ctx))) continue;
      if (filter) {
        const compiled = typeof filter === 'function' ? filter : compileRowCondition(filter, ctx);
        if (compiled && !(typeof compiled === 'function' ? compiled(row) : compiled.matches(row))) continue;
      }
      visible.push(row);
    }
    const projected = [];
    for (const row of visible) projected.push(await projectRow(contractDef, row, user, tenant, criteria, ctx));
    if (cache && !bypassCache && !hasEncrypted && filter === null) await cache.set(key, projected, cacheTtlMs);
    return projected;

}
export async function secureRowsImpl(__ctx, { resource, user, tenant, rows = [], includeDeleted = false, filter = null } = {}) {
  const { ValidationError, compileRowCondition, contract, ctxOf, isDeleted, list, permissionsOf, projectRow, requirePermission, rowAllowed, scopeOf } = __ctx;

    const contractDef = contract(resource);
    await requirePermission(user, permissionsOf(contractDef).list);
    if (!Array.isArray(rows)) throw new ValidationError('rows 必须是数组');
    const criteria = await scopeOf(user);
    const ctx = ctxOf(user, tenant);
    const out = [];
    for (const row of rows) {
      if (!includeDeleted && isDeleted(contractDef, row)) continue;
      if (!(await rowAllowed(contractDef, row, user, criteria, ctx))) continue;
      if (filter) {
        const compiled = typeof filter === 'function' ? filter : compileRowCondition(filter, ctx);
        if (compiled && !(typeof compiled === 'function' ? compiled(row) : compiled.matches(row))) continue;
      }
      out.push(await projectRow(contractDef, row, user, tenant, criteria, ctx));
    }
    return out;

}
export async function listImpl(__ctx, { resource, user, tenant, includeDeleted = false, filter = null } = {}) {
  const { allRows } = __ctx;

    return allRows({ resource, user, tenant, includeDeleted, filter });

}
export async function infoImpl(__ctx, { resource, user, tenant, id } = {}) {
  const { contract, list, loadRow, permissionsOf, projectRow, requirePermission } = __ctx;

    const contractDef = contract(resource);
    await requirePermission(user, permissionsOf(contractDef).list);
    const { row, criteria, ctx } = await loadRow(contractDef, id, user, tenant);
    return projectRow(contractDef, row, user, tenant, criteria, ctx);

}
