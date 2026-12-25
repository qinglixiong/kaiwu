
// 由 crud-kit.mjs 拆分出的纯函数实现（经 __ctx 注入依赖）
export function stripVirtualImpl(__ctx, values) {
  const { isPlainObject, virtualFieldNames } = __ctx;

    if (virtualFieldNames.size === 0 || !isPlainObject(values)) return values;
    const out = { ...values };
    for (const name of virtualFieldNames) delete out[name];
    return out;

}
export function assertWritableImpl(__ctx) {
  const { ForbiddenError, contract } = __ctx;

    if (contract.readOnly === true) throw new ForbiddenError('只读资源不允许写入');

}
export function requireRelatedImpl(__ctx, name) {
  const { configError, list, relatedSources, source } = __ctx;

    const raw = typeof relatedSources === 'function' ? relatedSources(name) : relatedSources?.[name];
    if (!raw) throw configError(`缺少关联资源数据源：${name}`);
    const entry = typeof raw.get === 'function' && typeof raw.list === 'function' && typeof raw.save === 'function'
      ? { source: raw }
      : raw;
    if (!entry || !entry.source || typeof entry.source.get !== 'function') throw configError(`关联资源 ${name} 的 source 不符合 DataSource 端口`);
    return entry;

}
export function nowMsImpl(__ctx) {
  const { clock, configError } = __ctx;

    if (clock && typeof clock.now === 'function') {
      const v = clock.now();
      if (Number.isFinite(v)) return v;
      if (v instanceof Date && Number.isFinite(v.getTime())) return v.getTime();
      throw configError('clock.now() 必须返回毫秒时间戳或 Date');
    }
    return Date.now();

}
export async function hasPermissionImpl(__ctx, user, permission) {
  const { policy, logger } = __ctx;

    try { return (await Promise.resolve(policy.can(user, permission))) === true; } catch (error) {
      if (logger && typeof logger.error === 'function') logger.error('权限策略执行失败', { error: String(error?.message ?? error) });
      return false;
    }

}
export async function assertPermissionImpl(__ctx, user, permission) {
  const { ForbiddenError, UnauthorizedError, hasPermission } = __ctx;

    if (!user || user.id === undefined || user.id === null || user.id === '') throw new UnauthorizedError();
    const ok = await hasPermission(user, permission);
    if (!ok) throw new ForbiddenError();

}
export async function scopeOfImpl(__ctx, user) {
  const { configError, isPlainObject, policy } = __ctx;

    let criteria;
    try { criteria = await Promise.resolve(policy.scope(user)); } catch (error) {
      throw configError(`policy.scope 执行失败：${error?.message ?? error}`);
    }
    if (!isPlainObject(criteria) || typeof criteria.allScope !== 'boolean') throw configError('policy.scope 必须返回 D09 数据范围判据 {allScope,userId,deptIds}');
    if (!criteria.allScope) {
      const deptIds = criteria.deptIds;
      if ((criteria.userId === null || criteria.userId === undefined) && (!Array.isArray(deptIds) || deptIds.length === 0)) {
        // 合法的"什么都看不到"判据
      } else if (deptIds !== undefined && !Array.isArray(deptIds)) {
        throw configError('policy.scope.deptIds 必须是数组');
      }
    }
    return criteria;

}
export function rowInDataScopeImpl(__ctx, row, criteria) {
  const { rowInScope, scopeFields } = __ctx;

    const view = {
      id: row?.[scopeFields.ownerField],
      deptId: row?.[scopeFields.deptField],
    };
    return rowInScope(view, criteria);

}
export function scopeFilterBranchesImpl(__ctx, criteria) {
  const { scopeFields, canFilterField } = __ctx;

    if (criteria.allScope) return [];
    const branches = [];
    if (criteria.userId !== undefined && criteria.userId !== null && canFilterField(scopeFields.ownerField)) {
      branches.push({ field: scopeFields.ownerField, op: 'eq', value: criteria.userId });
    }
    const deptIds = Array.isArray(criteria.deptIds) ? criteria.deptIds : [];
    if (deptIds.length > 0 && canFilterField(scopeFields.deptField)) {
      branches.push({ field: scopeFields.deptField, op: 'in', value: deptIds });
    }
    return branches;

}
export function deletedModeOfImpl(__ctx, query) {
  const { softDelete } = __ctx;

    if (!softDelete) return 'active';
    if (query && query.includeDeleted === true) return 'all';
    if (query && query.deleted === true) return 'deleted';
    return 'active';

}
export function softDeleteFiltersImpl(__ctx, mode = 'active') {
  const { softDelete } = __ctx;

    if (!softDelete || mode === 'all') return [];
    return [{ field: softDelete.deletedField, op: 'eq', value: mode === 'deleted' }];

}
export function filtersFromObjectImpl(__ctx, obj, { forPage = true } = {}) {
  const { ValidationError, contract, isPlainObject } = __ctx;

    if (obj === undefined || obj === null) return [];
    if (!isPlainObject(obj)) throw new ValidationError('filters 必须是对象');
    const out = [];
    for (const [name, value] of Object.entries(obj)) {
      const field = contract.fields.find((f) => f.name === name);
      if (!field) throw new ValidationError(`不支持的筛选字段：${name}`, { [name]: '不支持的筛选字段' });
      if (forPage && field.query === false) throw new ValidationError(`字段「${field.label}」未开放筛选`, { [name]: '该字段未开放筛选' });
      if (value === undefined) continue;
      if (field.query === 'range' && Array.isArray(value)) {
        if (value.length !== 2) throw new ValidationError(`字段「${field.label}」范围筛选需要 [最小值, 最大值]`, { [name]: '范围筛选格式错误' });
        if (value[0] !== undefined && value[0] !== null) out.push({ field: name, op: 'gte', value: value[0] });
        if (value[1] !== undefined && value[1] !== null) out.push({ field: name, op: 'lte', value: value[1] });
      } else if (field.query === 'like' && forPage) {
        out.push({ field: name, op: 'like', value });
      } else {
        out.push({ field: name, op: 'eq', value });
      }
    }
    return out;

}
export function matchFromKeywordImpl(__ctx, keyword) {
  const { ValidationError, contract } = __ctx;

    if (keyword === undefined || keyword === null || String(keyword).trim() === '') return null;
    // 敏感/受读权限保护的字段不参与关键字检索，避免通过命中数侧信道泄露。
    const fields = contract.fields
      .filter((f) => (f.searchable || f.query === 'like') && !f.sensitive && !f.readPermission)
      .map((f) => f.name);
    if (!fields.length) throw new ValidationError('该资源没有声明可搜索字段');
    return { term: String(keyword).trim(), fields };

}
export function sortOfImpl(__ctx, sort, fallback = __ctx.contract.defaultSort) {
  const { ValidationError, contract, isPlainObject, normalizeDirection } = __ctx;

    const raw = sort === undefined || sort === null ? fallback : sort;
    if (!isPlainObject(raw)) throw new ValidationError('sort 必须是 {field, direction}');
    const field = raw.field ?? 'id';
    const direction = normalizeDirection(raw.direction);
    if (field !== 'id') {
      const def = contract.fields.find((f) => f.name === field);
      if (!def) throw new ValidationError(`不支持的排序字段：${field}`);
      if (def.sortable === false) throw new ValidationError(`字段「${def.label}」不支持排序`);
    }
    return { field, direction };

}
export function parseIncludeImpl(__ctx, raw) {
  const { ValidationError, relations } = __ctx;

    if (raw === undefined || raw === null || raw === '') return [];
    let names;
    if (typeof raw === 'string') names = raw.split(',').map((s) => s.trim()).filter(Boolean);
    else if (Array.isArray(raw)) names = raw.map((s) => String(s).trim()).filter(Boolean);
    else throw new ValidationError('include 必须是关联名数组或逗号分隔字符串', { include: '格式错误' });
    const unique = [...new Set(names)];
    for (const name of unique) {
      if (!relations.some((r) => r.name === name)) throw new ValidationError(`未知关联：${name}`, { include: `不支持的关联：${name}` });
    }
    return unique;

}
export async function projectRowImpl(__ctx, user, row) {
  const { contract, hasPermission, readPermOf, sensitiveFields, virtualFieldNames } = __ctx;

    if (!row) return row;
    if (sensitiveFields.length === 0 && virtualFieldNames.size === 0) return { ...row };
    const out = { ...row };
    for (const name of virtualFieldNames) delete out[name];
    for (const field of sensitiveFields) {
      const need = readPermOf(contract, field);
      if (!need) continue;
      if (!(await hasPermission(user, need))) out[field.name] = '***';
    }
    return out;

}
export async function assertFieldWritePermissionsImpl(__ctx, user, input) {
  const { ForbiddenError, contract, hasPermission, isPlainObject, writeGuardedFields, writePermOf } = __ctx;

    if (writeGuardedFields.length === 0 || !isPlainObject(input)) return;
    for (const field of writeGuardedFields) {
      if (!Object.prototype.hasOwnProperty.call(input, field.name)) continue;
      if (field.readonly) continue;
      const need = writePermOf(contract, field);
      if (need && !(await hasPermission(user, need))) {
        throw new ForbiddenError(`无权修改字段「${field.label || field.name}」`);
      }
    }

}
export async function assertFileReferencesImpl(__ctx, values) {
  const { ValidationError, configError, fileFields, fileKeyOf, files } = __ctx;

    if (!files || fileFields.length === 0) return;
    for (const field of fileFields) {
      if (!Object.prototype.hasOwnProperty.call(values, field.name)) continue;
      const key = fileKeyOf(values[field.name]);
      if (!key) continue;
      let ok = false;
      try { ok = (await files.exists(key)) === true; } catch (error) {
        throw configError(`files.exists 执行失败：${error?.message ?? error}`);
      }
      if (!ok) throw new ValidationError(`${field.label || field.name}引用的文件不存在`, { [field.name]: '文件引用不存在' });
    }

}
export async function assertRelationTargetsImpl(__ctx, values) {
  const { ValidationError, isPlainObject, relations, requireRelated, source } = __ctx;

    if (relations.length === 0 || !isPlainObject(values)) return;
    for (const rel of relations) {
      if (rel.type !== 'belongsTo') continue;
      if (!Object.prototype.hasOwnProperty.call(values, rel.foreignKey)) continue;
      const fk = values[rel.foreignKey];
      if (fk === null || fk === undefined || fk === '') continue;
      const entry = requireRelated(rel.target);
      let targetRow = null;
      try { targetRow = await entry.source.get(fk); } catch { targetRow = null; }
      const deleted = targetRow && entry.isDeleted ? entry.isDeleted(targetRow) : false;
      if (!targetRow || deleted) {
        const msg = `关联的${rel.label || rel.target}不存在`;
        throw new ValidationError(msg, { [rel.foreignKey]: msg });
      }
    }

}
export async function expandIncludesImpl(__ctx, user, rows, includeNames) {
  const { assertPermission, list, querySource, relations, requireRelated, source } = __ctx;

    if (!includeNames.length || !rows.length) return rows;
    for (const name of includeNames) {
      const rel = relations.find((r) => r.name === name);
      const need = rel.readPermission ?? `${rel.target}:list`;
      await assertPermission(user, need);
    }
    for (const name of includeNames) {
      const rel = relations.find((r) => r.name === name);
      const targetEntry = requireRelated(rel.target);
      const projectTarget = async (row) => (row && typeof targetEntry.project === 'function' ? targetEntry.project(row, user) : row);
      if (rel.type === 'belongsTo') {
        for (const row of rows) {
          const fk = row[rel.foreignKey];
          if (fk === null || fk === undefined || fk === '') { row[rel.name] = null; continue; }
          const target = await targetEntry.source.get(fk);
          row[rel.name] = await projectTarget(target);
        }
      } else if (rel.type === 'hasMany') {
        for (const row of rows) {
          const value = row[rel.sourceKey];
          const queried = await querySource(targetEntry.source, {
            filters: [{ field: rel.foreignKey, op: 'eq', value }],
            limit: 200,
          });
          row[rel.name] = await Promise.all((queried.rows || []).map(projectTarget));
        }
      } else if (rel.type === 'manyToMany') {
        const throughEntry = requireRelated(rel.through);
        for (const row of rows) {
          const value = row[rel.sourceKey];
          const links = await querySource(throughEntry.source, {
            filters: [{ field: rel.foreignKey, op: 'eq', value }],
            limit: 500,
          });
          const targets = [];
          for (const link of links.rows || []) {
            const target = await targetEntry.source.get(link[rel.targetForeignKey]);
            if (target) targets.push(await projectTarget(target));
          }
          row[rel.name] = targets;
        }
      }
    }
    return rows;

}
export async function loadExistingImpl(__ctx, user, id, { includeDeleted = false } = {}) {
  const { ForbiddenError, NotFoundError, ValidationError, rowInDataScope, scopeOf, softDelete, source, title } = __ctx;

    if (typeof id !== 'string' || !id.trim()) throw new ValidationError('缺少记录 id', { id: '缺少记录 id' });
    const row = await source.get(id);
    if (!row) throw new NotFoundError(title, id);
    if (softDelete && row[softDelete.deletedField] === true && !includeDeleted) throw new NotFoundError(title, id);
    const criteria = await scopeOf(user);
    if (!rowInDataScope(row, criteria)) throw new ForbiddenError('无权访问该记录');
    return { row, criteria };

}
export async function assertUniqueImpl(__ctx, values, excludeId) {
  const { ValidationError, querySource, softDeleteFilters, source, uniqueFields } = __ctx;

    for (const field of uniqueFields) {
      if (!Object.prototype.hasOwnProperty.call(values, field.name)) continue;
      const value = values[field.name];
      if (value === null || value === undefined || value === '') continue;
      const result = await querySource(source, {
        filters: [{ field: field.name, op: 'eq', value }, ...softDeleteFilters()],
        limit: 2,
      });
      const conflict = (result.rows || []).some((r) => r.id !== excludeId);
      if (conflict) {
        const message = `${field.label || field.name}已存在`;
        throw new ValidationError(message, { [field.name]: message });
      }
    }

}
export function runGuardsImpl(__ctx, action, user, input, current, extraNames = [], extra = {}) {
  const { RuleViolationError, contract, guards, runResourceGuards } = __ctx;

    const names = [...new Set([...(contract.guards ?? []), ...extraNames])];
    const result = runResourceGuards(guards, names, {
      action,
      contract,
      input,
      current,
      user,
      ...extra,
    });
    if (!result.ok) throw new RuleViolationError(result.message, result.guard);

}
export async function writeAuditImpl(__ctx, action, user, id, before, after, tenant = null) {
  const { contract, audit, logger, nowMs } = __ctx;

    if (!contract.audit) return;
    const entry = {
      resource: contract.name,
      action,
      id,
      user: user?.id ?? null,
      tenant: tenant ?? user?.tenantId ?? null,
      at: nowMs(),
      before: before ?? null,
      after: after ?? null,
    };
    try {
      if (typeof audit === 'function') await audit(entry);
      else await audit.record(entry);
    } catch (error) {
      if (logger && typeof logger.error === 'function') {
        logger.error('审计写入失败', { resource: contract.name, action, id, error: String(error?.message ?? error) });
      }
    }

}
export async function emitEventImpl(__ctx, action, user, id, before, after, tenant = null, extra = {}) {
  const { contract, logger, events, nowMs } = __ctx;

    if (!events) return;
    const ev = {
      type: `${contract.name}.${action}`,
      resource: contract.name,
      action,
      id,
      actor: user?.id ?? null,
      tenant: tenant ?? user?.tenantId ?? null,
      at: nowMs(),
      before: before ?? null,
      after: after ?? null,
      ...extra,
    };
    try {
      if (typeof events === 'function') await events(ev);
      else await events.emit(ev);
    } catch (error) {
      if (logger && typeof logger.error === 'function') {
        logger.error('事件发布失败', { resource: contract.name, action, id, error: String(error?.message ?? error) });
      }
    }

}
