/**
 * C01 应用服务层 · 数据运营用例（S30）
 * 权限进阶与敏感保护、行级条件、共享协作者、字段级加密读写的统一数据访问入口；
 * 列表/详情/更新/删除/导出/报表全部走同一套访问判定，避免各处口径分叉。
 * 业务规则来自 D01/D09 纯函数；存储只认 DataSource 端口；加密由注入的密码学适配器完成。
 */
import { readPermissionOf, writePermissionOf, permissionsOf, fieldOf } from '#b07';
import { rowInScope } from '#d09';
import {
  validateResourceInput,
  compileRowCondition,
  deptSubtreeIds,
  allowsFieldRead,
  allowsFieldWrite,
  isShareActive,
  maskFields,
} from '#d01';
import {
  NotFoundError, UnauthorizedError, ForbiddenError, ValidationError,
} from './errors.mjs';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => (v === undefined ? undefined : structuredClone(v));

function configError(message) {
  const error = new Error(`数据运营装配配置错误：${message}`);
  error.status = 500;
  error.code = 'DATAOPS_CONFIG_INVALID';
  return error;
}

export function createDataOperations(options = {}) {
  const {
    contracts, sources, policy, ids, clock, audit, encryption,
    cache, cacheTtlMs = 60000, deptRows = [], observe,
  } = options;
  if (!Array.isArray(contracts) || contracts.length === 0) throw configError('需要 contracts');
  if (!isPlainObject(sources)) throw configError('需要 sources {资源名: DataSource}');
  if (!policy || typeof policy.can !== 'function' || typeof policy.scope !== 'function') throw configError('需要 policy {can,scope}');
  if (!ids || typeof ids.newId !== 'function') throw configError('需要 ids.newId');
  if (!clock || typeof clock.now !== 'function') throw configError('需要 clock.now');
  const byName = new Map();
  for (const contract of contracts) {
    if (!contract || typeof contract.name !== 'string') throw configError('契约缺少 name');
    if (byName.has(contract.name)) throw configError(`契约重复：${contract.name}`);
    if (!sources[contract.name] || typeof sources[contract.name].get !== 'function' || typeof sources[contract.name].list !== 'function') {
      throw configError(`资源 ${contract.name} 缺少 DataSource`);
    }
    if ((contract.fields ?? []).some((f) => f.encrypted) && (!encryption || typeof encryption.encrypt !== 'function' || typeof encryption.decrypt !== 'function')) {
      throw configError(`资源 ${contract.name} 声明了 encrypted 字段，必须注入 encryption 适配器`);
    }
    byName.set(contract.name, contract);
  }
  if (typeof audit === 'function' || (audit && typeof audit.record === 'function')) { /* ok */ }
  else if ([...byName.values()].some((c) => c.audit !== false)) throw configError('资源启用审计，必须注入 audit');
  if (cache && (typeof cache.get !== 'function' || typeof cache.set !== 'function' || typeof cache.invalidate !== 'function')) throw configError('cache 必须实现 get/set/invalidate');
  const stats = { cacheHits: 0, cacheMisses: 0, invalidations: 0, writes: 0 };
  const contract = (name) => {
    const c = byName.get(name);
    if (!c) throw new NotFoundError('资源', name);
    return c;
  };
  const source = (name) => sources[name];
  const now = () => {
    const t = clock.now();
    return t instanceof Date ? t.getTime() : Number(t);
  };

  async function can(user, perm) {
    try { return (await Promise.resolve(policy.can(user, perm))) === true; } catch { return false; }
  }
  async function requireUser(user) {
    if (!user || user.id === undefined || user.id === null || user.id === '') throw new UnauthorizedError();
    return user;
  }
  async function requirePermission(user, perm) {
    await requireUser(user);
    if (!(await can(user, perm))) throw new ForbiddenError(`没有操作权限：${perm}`);
  }
  async function scopeOf(user) {
    const raw = await Promise.resolve(policy.scope(user));
    if (!isPlainObject(raw) || typeof raw.allScope !== 'boolean') throw configError('policy.scope 必须返回 {allScope,userId,deptIds}');
    let deptIds = Array.isArray(raw.deptIds) ? [...raw.deptIds] : [];
    if (Array.isArray(deptRows) && deptRows.length && deptIds.length) {
      deptIds = deptSubtreeIds(deptRows, deptIds);
    }
    return { allScope: raw.allScope === true, userId: raw.userId ?? null, deptIds };
  }
  function ctxOf(user, tenant) {
    return { user, tenant, now: now() };
  }
  function rowInScopeFor(contractDef, row, criteria) {
    const scope = contractDef.dataScope ?? { ownerField: 'id', deptField: 'deptId' };
    return rowInScope({ id: row?.[scope.ownerField], deptId: row?.[scope.deptField] }, criteria);
  }
  async function rowAllowed(contractDef, row, user, criteria, ctx) {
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
  function maskAudit(contractDef, row) {
    return maskFields(contractDef, row);
  }
  async function writeAudit(contractDef, action, user, id, before, after, tenant, extra = {}) {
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
  function aadOf(contractDef, row, field) {
    return `${row.tenantId ?? row.tenant ?? ''}:${contractDef.name}:${row.id}:${field}`;
  }
  async function projectRow(contractDef, row, user, tenant, criteria, ctx) {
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
  async function encryptFields(contractDef, row, input, existing = null) {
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
  async function assertFieldWrite(contractDef, values, current, user, ctx) {
    for (const field of contractDef.fields) {
      if (!Object.prototype.hasOwnProperty.call(values, field.name)) continue;
      if (field.readonly) continue;
      const need = writePermissionOf(contractDef, field);
      if (need && !(await can(user, need))) throw new ForbiddenError(`无权修改字段「${field.label || field.name}」`);
      if (!allowsFieldWrite(field, values, current ?? {}, ctx)) throw new ForbiddenError(`字段「${field.label || field.name}」当前条件不允许写入`);
    }
  }
  async function assertUnique(contractDef, values, excludeId, tenant) {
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
  function isDeleted(contractDef, row) {
    return Boolean(contractDef.softDelete && row?.[contractDef.softDelete.deletedField] === true);
  }
  async function loadRow(contractDef, id, user, tenant, { includeDeleted = false, allowShared = true } = {}) {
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
  async function invalidate(contractName, tenant = '*') {
    stats.invalidations += 1;
    if (!cache) return 0;
    return cache.invalidate(`dataops:${tenant}:${contractName}:*`);
  }
  function listKey(contractDef, user, tenant, opts) {
    return `dataops:${tenant ?? ''}:${contractDef.name}:list:${user.id}:${JSON.stringify({ includeDeleted: opts.includeDeleted === true, filter: opts.filter ?? null })}`;
  }
  async function allRows({ resource, user, tenant, includeDeleted = false, filter = null, bypassCache = false } = {}) {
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

  /** 对大报表读模型/快照行做同一套权限、行级条件、共享、脱敏裁决。 */
  async function secureRows({ resource, user, tenant, rows = [], includeDeleted = false, filter = null } = {}) {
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

  async function list({ resource, user, tenant, includeDeleted = false, filter = null } = {}) {
    return allRows({ resource, user, tenant, includeDeleted, filter });
  }

  async function info({ resource, user, tenant, id } = {}) {
    const contractDef = contract(resource);
    await requirePermission(user, permissionsOf(contractDef).list);
    const { row, criteria, ctx } = await loadRow(contractDef, id, user, tenant);
    return projectRow(contractDef, row, user, tenant, criteria, ctx);
  }

  async function create({ resource, user, tenant, input, skipUniqueCheck = false } = {}) {
    const contractDef = contract(resource);
    await requirePermission(user, permissionsOf(contractDef).add);
    if (!isPlainObject(input)) throw new ValidationError('新增输入必须是字段对象');
    const { values, errors } = validateResourceInput(contractDef.fields, input, { partial: false });
    if (Object.keys(errors).length) throw new ValidationError('字段校验失败', errors);
    const criteria = await scopeOf(user);
    const ctx = ctxOf(user, tenant);
    await assertFieldWrite(contractDef, values, null, user, ctx);
    if (!skipUniqueCheck) await assertUnique(contractDef, values, null, tenant);
    const id = ids.newId();
    if (typeof id !== 'string' || !id.trim()) throw configError('ids.newId() 必须返回非空字符串');
    let entity = { ...values, id, ...(tenant !== undefined ? { tenantId: tenant } : {}) };
    if (contractDef.softDelete) {
      entity[contractDef.softDelete.deletedField] = false;
      entity[contractDef.softDelete.deletedAtField] = null;
    }
    if (contractDef.timestamps) {
      entity[contractDef.timestamps.createdAt] = now();
      entity[contractDef.timestamps.updatedAt] = now();
    }
    const allowed = await rowAllowed(contractDef, entity, user, criteria, ctx);
    if (!allowed) throw new ForbiddenError('新增记录超出数据范围或行级条件');
    entity = await encryptFields(contractDef, entity, values);
    await source(contractDef.name).save(entity);
    const saved = (await source(contractDef.name).get(id)) ?? entity;
    stats.writes += 1;
    await invalidate(contractDef.name, tenant ?? '*');
    await writeAudit(contractDef, 'add', user, id, null, saved, tenant);
    return projectRow(contractDef, saved, user, tenant, criteria, ctx);
  }

  async function update({ resource, user, tenant, id, input, version, skipUniqueCheck = false } = {}) {
    const contractDef = contract(resource);
    await requirePermission(user, permissionsOf(contractDef).update);
    if (!isPlainObject(input)) throw new ValidationError('更新输入必须是字段对象');
    const { row: current, criteria, ctx } = await loadRow(contractDef, id, user, tenant);
    if (version !== undefined && current.version !== undefined && Number(version) !== current.version) {
      const e = new Error('记录版本已变化，请刷新后重试'); e.status = 409; e.code = 'VERSION_CONFLICT'; throw e;
    }
    const { values, errors } = validateResourceInput(contractDef.fields, input, { partial: true });
    if (Object.keys(errors).length) throw new ValidationError('字段校验失败', errors);
    if (Object.keys(values).length === 0) throw new ValidationError('没有可写入的字段');
    await assertFieldWrite(contractDef, values, current, user, ctx);
    if (!skipUniqueCheck) await assertUnique(contractDef, values, id, tenant);
    const next = { ...current, ...values };
    if (contractDef.timestamps) next[contractDef.timestamps.updatedAt] = now();
    const allowed = await rowAllowed(contractDef, next, user, criteria, ctx);
    if (!allowed) throw new ForbiddenError('更新后记录超出数据范围或行级条件');
    const encrypted = await encryptFields(contractDef, next, values, current);
    const saveOptions = current.version !== undefined ? { expectVersion: current.version } : {};
    await source(contractDef.name).save(encrypted, saveOptions);
    const saved = (await source(contractDef.name).get(id)) ?? encrypted;
    stats.writes += 1;
    await invalidate(contractDef.name, tenant ?? '*');
    await writeAudit(contractDef, 'update', user, id, current, saved, tenant);
    return projectRow(contractDef, saved, user, tenant, criteria, ctx);
  }

  async function remove({ resource, user, tenant, id, version } = {}) {
    const contractDef = contract(resource);
    await requirePermission(user, permissionsOf(contractDef).remove);
    const { row: current, criteria, ctx } = await loadRow(contractDef, id, user, tenant);
    if (version !== undefined && current.version !== undefined && Number(version) !== current.version) {
      const e = new Error('记录版本已变化，请刷新后重试'); e.status = 409; e.code = 'VERSION_CONFLICT'; throw e;
    }
    if (contractDef.softDelete) {
      const next = { ...current, [contractDef.softDelete.deletedField]: true, [contractDef.softDelete.deletedAtField]: now() };
      if (contractDef.timestamps) next[contractDef.timestamps.updatedAt] = now();
      await source(contractDef.name).save(next, current.version !== undefined ? { expectVersion: current.version } : {});
      stats.writes += 1;
      await invalidate(contractDef.name, tenant ?? '*');
      await writeAudit(contractDef, 'remove', user, id, current, next, tenant, { softDeleted: true });
      return { ok: true, id, softDeleted: true };
    }
    await source(contractDef.name).remove(id);
    stats.writes += 1;
    await invalidate(contractDef.name, tenant ?? '*');
    await writeAudit(contractDef, 'remove', user, id, current, null, tenant);
    return { ok: true, id };
  }

  async function share({ resource, user, tenant, id, targetUserId, expiresAt } = {}) {
    const contractDef = contract(resource);
    if (contractDef.sharing !== true) {
      const e = new Error('该资源未启用共享协作者'); e.status = 400; e.code = 'SHARING_DISABLED'; throw e;
    }
    await requirePermission(user, permissionsOf(contractDef).update);
    if (typeof targetUserId !== 'string' || !targetUserId) throw new ValidationError('targetUserId 必填');
    const { row, criteria, ctx } = await loadRow(contractDef, id, user, tenant, { allowShared: false });
    if (expiresAt !== undefined && expiresAt !== null && !Number.isFinite(Number(expiresAt))) throw new ValidationError('expiresAt 必须是毫秒时间戳');
    const shares = (Array.isArray(row._shares) ? row._shares : []).filter((s) => s.userId !== targetUserId);
    shares.push({ userId: targetUserId, expiresAt: expiresAt ?? null, grantedBy: user.id, grantedAt: now() });
    const next = { ...row, _shares: shares };
    await source(contractDef.name).save(next, row.version !== undefined ? { expectVersion: row.version } : {});
    stats.writes += 1;
    await invalidate(contractDef.name, tenant ?? '*');
    await writeAudit(contractDef, 'share', user, id, row, next, tenant, { targetUserId, expiresAt: expiresAt ?? null });
    return projectRow(contractDef, next, user, tenant, criteria, ctx);
  }

  async function revokeShare({ resource, user, tenant, id, targetUserId } = {}) {
    const contractDef = contract(resource);
    await requirePermission(user, permissionsOf(contractDef).update);
    const { row } = await loadRow(contractDef, id, user, tenant, { allowShared: false });
    const shares = (Array.isArray(row._shares) ? row._shares : []).map((s) => (s.userId === targetUserId ? { ...s, revoked: true } : s));
    const next = { ...row, _shares: shares };
    await source(contractDef.name).save(next, row.version !== undefined ? { expectVersion: row.version } : {});
    stats.writes += 1;
    await invalidate(contractDef.name, tenant ?? '*');
    await writeAudit(contractDef, 'revokeShare', user, id, row, next, tenant, { targetUserId });
    return { ok: true, id, targetUserId };
  }

  async function exportRows({ resource, user, tenant, includeDeleted = false, filter = null } = {}) {
    const contractDef = contract(resource);
    const rows = await allRows({ resource, user, tenant, includeDeleted, filter });
    const columns = contractDef.fields.filter((f) => f.persist !== false && f.list !== false).map((f) => ({ name: f.name, label: f.label }));
    return { resource, columns, rows };
  }

  return Object.freeze({
    contract, can, allRows, secureRows, list, info, create, update, remove, share, revokeShare, exportRows,
    invalidate, stats: () => ({ ...stats }), decrypt: (token, opts) => encryption.decrypt(token, opts),
  });
}
