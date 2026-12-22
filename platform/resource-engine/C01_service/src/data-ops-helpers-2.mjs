
// 由 data-ops.mjs 拆分出的写操作/导出实现（经 __ctx 注入依赖）
export async function createImpl(__ctx, { resource, user, tenant, input, skipUniqueCheck = false } = {}) {
  const { ForbiddenError, ValidationError, assertFieldWrite, assertUnique, configError, contract, ctxOf, encryptFields, ids, invalidate, isPlainObject, now, permissionsOf, projectRow, requirePermission, rowAllowed, scopeOf, source, stats, validateResourceInput, writeAudit } = __ctx;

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
export async function updateImpl(__ctx, { resource, user, tenant, id, input, version, skipUniqueCheck = false } = {}) {
  const { ForbiddenError, ValidationError, assertFieldWrite, assertUnique, contract, encryptFields, invalidate, isPlainObject, loadRow, now, permissionsOf, projectRow, requirePermission, rowAllowed, source, stats, update, validateResourceInput, writeAudit } = __ctx;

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
export async function removeImpl(__ctx, { resource, user, tenant, id, version } = {}) {
  const { contract, invalidate, loadRow, now, permissionsOf, remove, requirePermission, source, stats, writeAudit } = __ctx;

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
export async function shareImpl(__ctx, { resource, user, tenant, id, targetUserId, expiresAt } = {}) {
  const { ValidationError, contract, invalidate, loadRow, now, permissionsOf, projectRow, requirePermission, share, source, stats, update, writeAudit } = __ctx;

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
export async function revokeShareImpl(__ctx, { resource, user, tenant, id, targetUserId } = {}) {
  const { contract, invalidate, loadRow, permissionsOf, requirePermission, revokeShare, source, stats, update, writeAudit } = __ctx;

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
export async function exportRowsImpl(__ctx, { resource, user, tenant, includeDeleted = false, filter = null } = {}) {
  const { contract, allRows, list } = __ctx;

    const contractDef = contract(resource);
    const rows = await allRows({ resource, user, tenant, includeDeleted, filter });
    const columns = contractDef.fields.filter((f) => f.persist !== false && f.list !== false).map((f) => ({ name: f.name, label: f.label }));
    return { resource, columns, rows };

}
