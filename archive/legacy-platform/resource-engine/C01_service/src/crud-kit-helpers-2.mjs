
// 由 crud-kit.mjs 拆分出的纯函数实现（经 __ctx 注入依赖）
export async function listImpl(__ctx, ctx, query = {}) {
  const { ValidationError, assertPermission, contract, deletedModeOf, expandIncludes, filtersFromObject, isPlainObject, list, matchFromKeyword, parseInclude, perms, projectRow, querySource, scopeFilterBranches, scopeOf, softDeleteFilters, sortOf, source } = __ctx;

    const user = ctx?.user;
    await assertPermission(user, perms.list);
    if (!isPlainObject(query)) throw new ValidationError('查询参数必须是对象');
    const criteria = await scopeOf(user);
    const branches = scopeFilterBranches(criteria);
    if (!criteria.allScope && branches.length === 0) return { rows: [], nextCursor: undefined, engine: 'empty' };
    const filters = [...filtersFromObject(query.where, { forPage: false }), ...softDeleteFilters(deletedModeOf(query))];
    const match = matchFromKeyword(query.keyword);
    const sort = sortOf(query.orderBy);
    const limit = query.limit === undefined ? 100 : query.limit;
    if (!Number.isInteger(limit) || limit <= 0) throw new ValidationError('limit 必须是正整数');
    const offset = query.offset === undefined ? 0 : query.offset;
    if (!Number.isInteger(offset) || offset < 0) throw new ValidationError('offset 必须是非负整数');
    const spec = {
      filters,
      ...(match ? { match } : {}),
      sort: [sort],
      limit: Math.min(limit, contract.maxPageSize ?? 200),
      offset,
    };
    if (branches.length) spec.orFilters = branches;
    const result = await querySource(source, spec);
    const rows = await Promise.all((result.rows || []).map((row) => projectRow(user, row)));
    const include = parseInclude(query.include);
    if (include.length) await expandIncludes(user, rows, include);
    return { ...result, rows };

}
export async function pageImpl(__ctx, ctx, query = {}) {
  const { ValidationError, aggregateSource, assertPermission, contract, deletedModeOf, expandIncludes, filtersFromObject, isPlainObject, list, matchFromKeyword, page, parseInclude, perms, projectRow, querySource, scopeFilterBranches, scopeOf, softDeleteFilters, sortOf, source } = __ctx;

    const user = ctx?.user;
    await assertPermission(user, perms.list);
    if (!isPlainObject(query)) throw new ValidationError('查询参数必须是对象');
    const criteria = await scopeOf(user);
    const branches = scopeFilterBranches(criteria);
    if (!criteria.allScope && branches.length === 0) {
      return { rows: [], total: 0, page: 1, pageSize: contract.pageSize ?? 20, nextCursor: undefined, engine: 'empty' };
    }
    const pageNo = query.page === undefined ? 1 : query.page;
    if (!Number.isInteger(pageNo) || pageNo < 1) throw new ValidationError('page 必须是正整数');
    let pageSize = query.pageSize === undefined ? (contract.pageSize ?? 20) : query.pageSize;
    if (!Number.isInteger(pageSize) || pageSize < 1) throw new ValidationError('pageSize 必须是正整数');
    pageSize = Math.min(pageSize, contract.maxPageSize ?? 200);
    const filters = [...filtersFromObject(query.filters, { forPage: true }), ...softDeleteFilters(deletedModeOf(query))];
    const match = matchFromKeyword(query.keyword);
    const sort = sortOf(query.sort);
    const orFilters = !criteria.allScope && branches.length ? branches : undefined;
    const base = {
      filters,
      ...(orFilters ? { orFilters } : {}),
      ...(match ? { match } : {}),
    };
    const [queried, totalRows] = await Promise.all([
      querySource(source, { ...base, sort: [sort], limit: pageSize, offset: (pageNo - 1) * pageSize }),
      aggregateSource(source, { ...base, metrics: [{ kind: 'count', as: 'total' }] }),
    ]);
    const total = totalRows?.[0]?.metrics?.total ?? 0;
    const rows = await Promise.all((queried.rows || []).map((row) => projectRow(user, row)));
    const include = parseInclude(query.include);
    if (include.length) await expandIncludes(user, rows, include);
    return {
      rows,
      total,
      page: pageNo,
      pageSize,
      nextCursor: queried.nextCursor,
      engine: queried.engine,
    };

}
export async function addImpl(__ctx, ctx, payload = {}) {
  const { ValidationError, add, assertFieldWritePermissions, assertFileReferences, assertPermission, assertRelationTargets, assertUnique, assertWritable, configError, contract, emitEvent, ids, isPlainObject, nowMs, perms, projectRow, runGuards, softDelete, source, stripVirtual, validateResourceInput, writeAudit } = __ctx;

    const user = ctx?.user;
    await assertWritable();
    await assertPermission(user, perms.add);
    if (!isPlainObject(payload)) throw new ValidationError('新增输入必须是字段对象');
    await assertFieldWritePermissions(user, payload);
    const { values, errors } = validateResourceInput(contract.fields, payload, { partial: false });
    if (Object.keys(errors).length) throw new ValidationError('字段校验失败', errors);
    await assertFileReferences(values);
    await assertRelationTargets(values);
    runGuards('add', user, values, null);
    const persisted = stripVirtual(values);
    await assertUnique(persisted, null);
    const id = ids.newId();
    if (typeof id !== 'string' || !id.trim()) throw configError('ids.newId() 必须返回非空字符串');
    const entity = { ...persisted, id };
    if (softDelete) {
      entity[softDelete.deletedField] = false;
      entity[softDelete.deletedAtField] = null;
    }
    if (contract.timestamps) {
      const now = nowMs();
      entity[contract.timestamps.createdAt] = now;
      entity[contract.timestamps.updatedAt] = now;
    }
    await source.save(entity);
    const saved = (await source.get(id)) ?? entity;
    await writeAudit('add', user, id, null, saved, ctx?.tenant);
    await emitEvent('add', user, id, null, saved, ctx?.tenant);
    return projectRow(user, saved);

}
export async function updateImpl(__ctx, ctx, payload = {}) {
  const { ValidationError, assertFieldWritePermissions, assertFileReferences, assertPermission, assertRelationTargets, assertUnique, assertVersion, assertWritable, contract, emitEvent, isPlainObject, loadExisting, nowMs, perms, projectRow, runGuards, source, stripVirtual, title, update, validateResourceInput, writeAudit } = __ctx;

    const user = ctx?.user;
    await assertWritable();
    await assertPermission(user, perms.update);
    if (!isPlainObject(payload)) throw new ValidationError('更新输入必须是对象');
    const { id, values, version } = payload;
    if (!isPlainObject(values)) throw new ValidationError('values 必须是字段对象', { values: '必须是字段对象' });
    if (Object.keys(values).length === 0) throw new ValidationError('没有需要更新的字段');
    if (version !== undefined && (!Number.isInteger(version) || version < 1)) throw new ValidationError('version 必须是正整数');
    await assertFieldWritePermissions(user, values);
    const { row: current } = await loadExisting(user, id);
    const validated = validateResourceInput(contract.fields, values, { partial: true });
    if (Object.keys(validated.errors).length) throw new ValidationError('字段校验失败', validated.errors);
    if (Object.keys(validated.values).length === 0) throw new ValidationError('没有可写入的字段');
    const persistedValues = stripVirtual(validated.values);
    if (Object.keys(persistedValues).length === 0) {
      // 只更新虚拟字段（如仅改密）由上层桥接处理，这里不制造空版本。
      return projectRow(user, current);
    }
    await assertFileReferences(persistedValues);
    await assertRelationTargets(persistedValues);
    runGuards('update', user, persistedValues, current);
    await assertUnique(persistedValues, id);
    if (version !== undefined && current.version !== undefined) assertVersion(current.version, version, title);
    const entity = { ...current, ...persistedValues };
    if (contract.timestamps) entity[contract.timestamps.updatedAt] = nowMs();
    const saveOptions = current.version !== undefined ? { expectVersion: current.version } : {};
    await source.save(entity, saveOptions);
    const saved = (await source.get(id)) ?? entity;
    await writeAudit('update', user, id, current, saved, ctx?.tenant);
    await emitEvent('update', user, id, current, saved, ctx?.tenant);
    return projectRow(user, saved);

}
export async function removeImpl(__ctx, ctx, payload = {}) {
  const { ValidationError, assertPermission, assertVersion, assertWritable, contract, emitEvent, isPlainObject, loadExisting, nowMs, perms, remove, runGuards, softDelete, source, title, writeAudit } = __ctx;

    const user = ctx?.user;
    await assertWritable();
    await assertPermission(user, perms.remove);
    if (!isPlainObject(payload)) throw new ValidationError('删除输入必须是对象');
    const { id, version } = payload;
    if (version !== undefined && (!Number.isInteger(version) || version < 1)) throw new ValidationError('version 必须是正整数');
    const { row: current } = await loadExisting(user, id);
    if (version !== undefined && current.version !== undefined) assertVersion(current.version, version, title);
    runGuards('remove', user, {}, current);
    if (softDelete) {
      const entity = {
        ...current,
        [softDelete.deletedField]: true,
        [softDelete.deletedAtField]: nowMs(),
      };
      if (contract.timestamps) entity[contract.timestamps.updatedAt] = nowMs();
      const saveOptions = current.version !== undefined ? { expectVersion: current.version } : {};
      await source.save(entity, saveOptions);
      const saved = (await source.get(id)) ?? entity;
      await writeAudit('remove', user, id, current, saved, ctx?.tenant);
      await emitEvent('remove', user, id, current, saved, ctx?.tenant, { softDeleted: true });
      return { ok: true, id, softDeleted: true };
    }
    await source.remove(id);
    await writeAudit('remove', user, id, current, null, ctx?.tenant);
    await emitEvent('remove', user, id, current, null, ctx?.tenant);
    return { ok: true, id };

}
export async function restoreImpl(__ctx, ctx, payload = {}) {
  const { ValidationError, assertPermission, assertVersion, assertWritable, contract, emitEvent, isPlainObject, loadExisting, nowMs, perms, projectRow, restore, runGuards, softDelete, source, title, writeAudit } = __ctx;

    await assertWritable();
    if (!softDelete) {
      const error = new Error('该资源未启用软删除');
      error.status = 400;
      error.code = 'SOFT_DELETE_DISABLED';
      throw error;
    }
    const user = ctx?.user;
    await assertPermission(user, perms.restore);
    if (!isPlainObject(payload)) throw new ValidationError('恢复输入必须是对象');
    const { id, version } = payload;
    if (version !== undefined && (!Number.isInteger(version) || version < 1)) throw new ValidationError('version 必须是正整数');
    const { row: current } = await loadExisting(user, id, { includeDeleted: true });
    if (current[softDelete.deletedField] !== true) throw new ValidationError('记录未删除，无需恢复');
    if (version !== undefined && current.version !== undefined) assertVersion(current.version, version, title);
    runGuards('restore', user, {}, current);
    const entity = {
      ...current,
      [softDelete.deletedField]: false,
      [softDelete.deletedAtField]: null,
    };
    if (contract.timestamps) entity[contract.timestamps.updatedAt] = nowMs();
    const saveOptions = current.version !== undefined ? { expectVersion: current.version } : {};
    await source.save(entity, saveOptions);
    const saved = (await source.get(id)) ?? entity;
    await writeAudit('restore', user, id, current, saved, ctx?.tenant);
    await emitEvent('restore', user, id, current, saved, ctx?.tenant);
    return projectRow(user, saved);

}
export async function purgeImpl(__ctx, ctx, payload = {}) {
  const { ValidationError, assertPermission, assertVersion, assertWritable, emitEvent, isPlainObject, loadExisting, perms, purge, remove, runGuards, softDelete, source, title, writeAudit } = __ctx;

    await assertWritable();
    if (!softDelete) {
      const error = new Error('该资源未启用软删除');
      error.status = 400;
      error.code = 'SOFT_DELETE_DISABLED';
      throw error;
    }
    const user = ctx?.user;
    await assertPermission(user, perms.remove);
    if (!isPlainObject(payload)) throw new ValidationError('彻底删除输入必须是对象');
    const { id, version } = payload;
    if (version !== undefined && (!Number.isInteger(version) || version < 1)) throw new ValidationError('version 必须是正整数');
    const { row: current } = await loadExisting(user, id, { includeDeleted: true });
    if (current[softDelete.deletedField] !== true) throw new ValidationError('只能彻底删除已软删除的记录');
    if (version !== undefined && current.version !== undefined) assertVersion(current.version, version, title);
    runGuards('purge', user, {}, current);
    await source.remove(id);
    await writeAudit('purge', user, id, current, null, ctx?.tenant);
    await emitEvent('purge', user, id, current, null, ctx?.tenant);
    return { ok: true, id, purged: true };

}
export async function runWorkflowActionImpl(__ctx, ctx, actionName, payload = {}) {
  const { RuleViolationError, ValidationError, assertFieldWritePermissions, assertFileReferences, assertPermission, assertRelationTargets, assertUnique, assertVersion, assertWritable, contract, emitEvent, guards, isPlainObject, loadExisting, nowMs, projectRow, runGuards, source, stateField, title, validateResourceInput, workflow, writeAudit } = __ctx;

    const def = workflow?.actions?.[actionName];
    if (!def) {
      const error = new Error(`不支持的资源动作：${actionName}`);
      error.status = 404;
      error.code = 'ACTION_UNKNOWN';
      throw error;
    }
    const user = ctx?.user;
    await assertWritable();
    await assertPermission(user, def.permission);
    if (!isPlainObject(payload)) throw new ValidationError('业务动作输入必须是对象');
    const { id, version, values = {} } = payload;
    if (!isPlainObject(values)) throw new ValidationError('values 必须是字段对象', { values: '必须是字段对象' });
    if (Object.prototype.hasOwnProperty.call(values, stateField)) {
      throw new ValidationError(`流程动作不能直接修改状态字段`, { [stateField]: '不能通过 values 修改状态字段' });
    }
    if (version !== undefined && (!Number.isInteger(version) || version < 1)) throw new ValidationError('version 必须是正整数');
    await assertFieldWritePermissions(user, values);
    const { row: current } = await loadExisting(user, id);
    const fromState = current[stateField];
    if (!def.from.includes(fromState)) {
      throw new RuleViolationError(`当前状态「${String(fromState)}」不能执行「${def.title || actionName}」`);
    }
    let validatedValues = {};
    if (Object.keys(values).length > 0) {
      const validated = validateResourceInput(contract.fields, values, { partial: true });
      if (Object.keys(validated.errors).length) throw new ValidationError('字段校验失败', validated.errors);
      validatedValues = validated.values;
    }
    await assertFileReferences(validatedValues);
    await assertRelationTargets(validatedValues);
    const guardInput = { ...current, ...validatedValues, [stateField]: def.to };
    runGuards(actionName, user, guardInput, current, def.guards, { from: fromState, to: def.to });
    await assertUnique(validatedValues, id);
    if (version !== undefined && current.version !== undefined) assertVersion(current.version, version, title);
    const entity = { ...current, ...validatedValues, [stateField]: def.to };
    if (contract.timestamps) entity[contract.timestamps.updatedAt] = nowMs();
    const saveOptions = current.version !== undefined ? { expectVersion: current.version } : {};
    await source.save(entity, saveOptions);
    const saved = (await source.get(id)) ?? entity;
    await writeAudit(actionName, user, id, current, saved, ctx?.tenant);
    await emitEvent(actionName, user, id, current, saved, ctx?.tenant, { from: fromState, to: def.to });
    return projectRow(user, saved);

}
export function normalizeIdsImpl(__ctx, raw) {
  const { ValidationError } = __ctx;

    if (!Array.isArray(raw) || raw.length === 0) throw new ValidationError('ids 必须是非空数组', { ids: '必须是非空数组' });
    if (raw.length > 500) throw new ValidationError('单次批量最多 500 条', { ids: '超过 500 条上限' });
    const ids = raw.map((v) => (typeof v === 'string' ? v.trim() : v));
    if (ids.some((v) => !v)) throw new ValidationError('ids 每项必须是非空字符串', { ids: '存在非法 id' });
    return [...new Set(ids)];

}
export async function batchUpdateImpl(__ctx, ctx, payload = {}) {
  const { ValidationError, assertPermission, isPlainObject, normalizeIds, perms, update } = __ctx;

    const user = ctx?.user;
    await assertPermission(user, perms.update);
    if (!isPlainObject(payload)) throw new ValidationError('批量更新输入必须是对象');
    const ids = normalizeIds(payload.ids);
    if (!isPlainObject(payload.values) || Object.keys(payload.values).length === 0) throw new ValidationError('values 必须是非空字段对象');
    const versions = payload.versions === undefined ? {} : payload.versions;
    if (!isPlainObject(versions)) throw new ValidationError('versions 必须是 {id: version} 对象');
    const rows = [];
    for (const id of ids) {
      rows.push(await update(ctx, { id, values: payload.values, ...(versions[id] !== undefined ? { version: versions[id] } : {}) }));
    }
    return { ok: true, affected: rows.length, rows };

}
export async function batchRemoveImpl(__ctx, ctx, payload = {}) {
  const { ValidationError, assertPermission, isPlainObject, normalizeIds, perms, remove, softDelete } = __ctx;

    const user = ctx?.user;
    await assertPermission(user, perms.remove);
    if (!isPlainObject(payload)) throw new ValidationError('批量删除输入必须是对象');
    const ids = normalizeIds(payload.ids);
    const versions = payload.versions === undefined ? {} : payload.versions;
    if (!isPlainObject(versions)) throw new ValidationError('versions 必须是 {id: version} 对象');
    const softDeleted = Boolean(softDelete);
    for (const id of ids) {
      await remove(ctx, { id, ...(versions[id] !== undefined ? { version: versions[id] } : {}) });
    }
    return { ok: true, affected: ids.length, ids, ...(softDeleted ? { softDeleted: true } : {}) };

}
export async function importRowsImpl(__ctx, ctx, payload = {}) {
  const { ForbiddenError, UnauthorizedError, ValidationError, add, assertPermission, csvToObjects, ids, isPlainObject, perms } = __ctx;

    const user = ctx?.user;
    await assertPermission(user, perms.add);
    if (!isPlainObject(payload)) throw new ValidationError('导入输入必须是对象');
    if (payload.mode !== undefined && payload.mode !== 'create') throw new ValidationError('当前仅支持 mode=create', { mode: '只支持 create' });
    let rows;
    if (typeof payload.csv === 'string') {
      try {
        const parsed = csvToObjects(payload.csv);
        rows = parsed.rows;
      } catch (error) {
        throw new ValidationError(`CSV 解析失败：${error?.message ?? error}`, { csv: error?.message ?? 'CSV 非法' });
      }
    } else if (Array.isArray(payload.rows)) {
      rows = payload.rows;
    } else {
      throw new ValidationError('导入需要 rows 数组或 csv 字符串');
    }
    if (rows.length > 1000) throw new ValidationError('单次导入最多 1000 行', { rows: '超过 1000 行上限' });
    const errors = [];
    const idsOut = [];
    let created = 0;
    for (let index = 0; index < rows.length; index += 1) {
      const raw = rows[index];
      if (!isPlainObject(raw)) { errors.push({ index, message: '行必须是字段对象' }); continue; }
      try {
        const saved = await add(ctx, raw);
        created += 1;
        idsOut.push(saved.id);
      } catch (error) {
        if (error instanceof UnauthorizedError || error instanceof ForbiddenError) throw error;
        errors.push({
          index,
          message: error?.message ?? String(error),
          ...(error?.fields ? { fields: error.fields } : {}),
        });
      }
    }
    return { ok: errors.length === 0, created, failed: errors.length, errors, ids: idsOut };

}
export async function exportRowsImpl(__ctx, ctx, query = {}) {
  const { ValidationError, assertPermission, contract, isPlainObject, list, objectsToCsv, page, perms } = __ctx;

    const user = ctx?.user;
    await assertPermission(user, perms.list);
    if (!isPlainObject(query)) throw new ValidationError('导出参数必须是对象');
    const pageSize = Math.min(contract.maxPageSize ?? 200, 200);
    const maxRows = Number.isInteger(query.maxRows) && query.maxRows > 0 ? Math.min(query.maxRows, 5000) : 5000;
    const rows = [];
    let total = 0;
    let pageNo = 1;
    for (;;) {
      const result = await page(ctx, { ...query, page: pageNo, pageSize, include: undefined });
      total = result.total;
      rows.push(...result.rows);
      if (rows.length >= total || result.rows.length === 0 || rows.length >= maxRows) break;
      pageNo += 1;
    }
    const limited = rows.slice(0, maxRows);
    const columns = contract.fields.filter((f) => f.list && f.persist !== false).map((f) => f.name);
    const csv = objectsToCsv(columns, limited);
    return { columns, rows: limited, total, truncated: limited.length < total, csv };

}
export async function infoImpl(__ctx, ctx, payload = {}) {
  const { ValidationError, assertPermission, expandIncludes, isPlainObject, list, loadExisting, parseInclude, perms, projectRow } = __ctx;

    const user = ctx?.user;
    await assertPermission(user, perms.list);
    if (!isPlainObject(payload)) throw new ValidationError('查询参数必须是对象');
    const { row } = await loadExisting(user, payload.id);
    const projected = await projectRow(user, row);
    const include = parseInclude(payload.include);
    if (include.length) await expandIncludes(user, [projected], include);
    return projected;

}
