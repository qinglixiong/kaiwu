/**
 * C01 应用服务层 · 通用业务资源用例（S26 CRUD + S27 平台化能力）。
 *
 * 一份资源契约 → CRUD 六动作 + 软删除(restore/purge) + 关联校验/include + 流程状态机动作
 * + batchUpdate/batchRemove + import/export(CSV) + 字段级读写权限 + 附件引用校验 + 领域事件。
 * 固定编排：鉴权 → 字段写权限 → 校验/白名单 → 附件/关联 → 数据范围 → 业务守卫/唯一性 → 读写（版本/时间戳）→ 审计 → 事件。
 * 业务规则不写在这里：字段规则/CSV 走 D01 纯函数，数据范围走 D09，查询走 D04，存储只认 DataSource 端口。
 */
import { querySource, aggregateSource } from '#d04';
import { rowInScope } from '#d09';
import { assertVersion } from '#d06';
import {
  validateResourceInput,
  runResourceGuards,
  assertGuardMap,
  csvToObjects,
  objectsToCsv,
} from '#d01';
import {
  NotFoundError,
  UnauthorizedError,
  ForbiddenError,
  ValidationError,
  RuleViolationError,
} from './errors.mjs';

const RESOURCE_SCHEMA = 'resource-contract/1';
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function configError(message) {
  const error = new Error(`CRUD 装配配置错误：${message}`);
  error.status = 500;
  error.code = 'CRUD_CONFIG_INVALID';
  return error;
}

function permissionMapOf(contract) {
  const p = contract.permissionPrefix;
  const base = {
    list: `${p}:list`,
    add: `${p}:add`,
    update: `${p}:update`,
    remove: `${p}:remove`,
  };
  if (contract.softDelete) base.restore = `${p}:restore`;
  return Object.freeze(base);
}

function normalizeDirection(value, fallback = 'asc') {
  if (value === undefined) return fallback;
  if (value !== 'asc' && value !== 'desc') throw new ValidationError('排序方向只支持 asc/desc', { direction: '只支持 asc/desc' });
  return value;
}

function readPermOf(contract, field) {
  if (field.readPermission) return field.readPermission;
  if (field.sensitive) return `${contract.permissionPrefix}:read:${field.name}`;
  return null;
}

function writePermOf(contract, field) {
  if (field.writePermission) return field.writePermission;
  if (field.sensitive) return `${contract.permissionPrefix}:write:${field.name}`;
  return null;
}

function fileKeyOf(value) {
  if (typeof value === 'string') return value;
  if (isPlainObject(value) && typeof value.key === 'string') return value.key;
  return null;
}

/**
 * @param {object} contract B07 defineResourceContract 产物（普通冻结对象）
 * @param {object} deps
 * @param {object} deps.source DataSource 端口
 * @param {{newId: () => string}} deps.ids ID 生成端口
 * @param {{can: Function, scope: Function}} deps.policy 权限与数据范围策略
 * @param {object|Function} [deps.audit] 审计端口（contract.audit=true 时必填）
 * @param {{now: () => number}} [deps.clock] 时钟端口
 * @param {Record<string, Function>} [deps.guards] D01 纯函数守卫映射
 * @param {object|Function} [deps.logger] 可选日志端口
 * @param {Record<string, object>|Function} [deps.relatedSources] 关联资源数据源（契约含 relations 时必填）
 * @param {Function|{emit: Function}} [deps.events] 领域事件端口（可选）
 * @param {{exists: Function}} [deps.files] 文件引用校验端口（契约含 file 字段时必填）
 */
export function defineCrudModule(contract, deps = {}) {
  if (!contract || typeof contract !== 'object' || contract.schema !== RESOURCE_SCHEMA) throw configError('需要 B07 资源契约');
  if (!Array.isArray(contract.fields) || !contract.fields.length) throw configError('契约缺少 fields');
  if (!isPlainObject(deps)) throw configError('deps 必须是对象');
  const {
    source, ids, policy, audit, clock, logger, guards = {},
    relatedSources, events, files,
  } = deps;
  if (!source || typeof source.get !== 'function' || typeof source.list !== 'function' || typeof source.save !== 'function' || typeof source.remove !== 'function') {
    throw configError('source 必须实现 DataSource 端口（get/list/save/remove）');
  }
  if (!ids || typeof ids.newId !== 'function') throw configError('ids.newId 必填');
  if (!policy || typeof policy.can !== 'function') throw configError('policy.can(user, permission) 必填');
  if (typeof policy.scope !== 'function') throw configError('policy.scope(user) 必填（数据范围不能缺省放行）');
  if (contract.timestamps && (!clock || typeof clock.now !== 'function')) throw configError('契约启用了 timestamps，必须注入 clock.now()');
  if (contract.audit && !(typeof audit === 'function' || (audit && typeof audit.record === 'function'))) {
    throw configError('契约启用了 audit，必须注入审计端口（audit.record 或函数）');
  }
  if (events !== undefined && events !== null && typeof events !== 'function' && typeof events.emit !== 'function') {
    throw configError('events 必须是函数或带 emit 方法的对象');
  }
  if (files !== undefined && files !== null && (typeof files !== 'object' || typeof files.exists !== 'function')) {
    throw configError('files 必须是带 exists(key) 方法的对象');
  }

  const relations = Array.isArray(contract.relations) ? contract.relations : [];
  const softDelete = contract.softDelete && typeof contract.softDelete === 'object'
    ? contract.softDelete
    : contract.softDelete === true ? { deletedField: 'deleted', deletedAtField: 'deletedAt' } : null;
  const workflow = contract.workflow && typeof contract.workflow === 'object' ? contract.workflow : null;
  const fileFields = contract.fields.filter((f) => f.type === 'file');
  if (fileFields.length && !files) throw configError('契约含 file 字段，必须注入 files.exists(key) 校验文件引用');
  if (relations.length && !relatedSources) throw configError('契约声明了 relations，必须注入 relatedSources');
  const workflowGuardNames = workflow ? Object.values(workflow.actions ?? {}).flatMap((a) => a.guards ?? []) : [];
  const allGuardNames = [...new Set([...(contract.guards ?? []), ...workflowGuardNames])];
  assertGuardMap(guards, allGuardNames);

  const perms = permissionMapOf(contract);
  const fieldNames = new Set(contract.fields.map((f) => f.name));
  const sourceFields = Array.isArray(source.fields) ? new Set(source.fields) : null;
  const uniqueFields = contract.fields.filter((f) => f.unique);
  const scopeFields = contract.dataScope ?? { ownerField: 'id', deptField: 'deptId' };
  const title = contract.title || contract.name;
  const sensitiveFields = contract.fields.filter((f) => readPermOf(contract, f));
  const writeGuardedFields = contract.fields.filter((f) => writePermOf(contract, f));
  const virtualFields = contract.fields.filter((f) => f.persist === false);
  const virtualFieldNames = new Set(virtualFields.map((f) => f.name));
  function stripVirtual(values) {
    if (virtualFieldNames.size === 0 || !isPlainObject(values)) return values;
    const out = { ...values };
    for (const name of virtualFieldNames) delete out[name];
    return out;
  }
  function assertWritable() {
    if (contract.readOnly === true) throw new ForbiddenError('只读资源不允许写入');
  }
  const stateField = workflow?.stateField ?? null;

  const canFilterField = (name) => name === 'id' || fieldNames.has(name) || (sourceFields ? sourceFields.has(name) : false);

  function requireRelated(name) {
    const raw = typeof relatedSources === 'function' ? relatedSources(name) : relatedSources?.[name];
    if (!raw) throw configError(`缺少关联资源数据源：${name}`);
    const entry = typeof raw.get === 'function' && typeof raw.list === 'function' && typeof raw.save === 'function'
      ? { source: raw }
      : raw;
    if (!entry || !entry.source || typeof entry.source.get !== 'function') throw configError(`关联资源 ${name} 的 source 不符合 DataSource 端口`);
    return entry;
  }
  if (relations.length) {
    for (const rel of relations) {
      requireRelated(rel.target);
      if (rel.type === 'manyToMany') requireRelated(rel.through);
    }
  }

  function nowMs() {
    if (clock && typeof clock.now === 'function') {
      const v = clock.now();
      if (Number.isFinite(v)) return v;
      if (v instanceof Date && Number.isFinite(v.getTime())) return v.getTime();
      throw configError('clock.now() 必须返回毫秒时间戳或 Date');
    }
    return Date.now();
  }

  async function hasPermission(user, permission) {
    try { return (await Promise.resolve(policy.can(user, permission))) === true; } catch (error) {
      if (logger && typeof logger.error === 'function') logger.error('权限策略执行失败', { error: String(error?.message ?? error) });
      return false;
    }
  }

  async function assertPermission(user, permission) {
    if (!user || user.id === undefined || user.id === null || user.id === '') throw new UnauthorizedError();
    const ok = await hasPermission(user, permission);
    if (!ok) throw new ForbiddenError();
  }

  async function scopeOf(user) {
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

  function rowInDataScope(row, criteria) {
    const view = {
      id: row?.[scopeFields.ownerField],
      deptId: row?.[scopeFields.deptField],
    };
    return rowInScope(view, criteria);
  }

  function scopeFilterBranches(criteria) {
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

  function deletedModeOf(query) {
    if (!softDelete) return 'active';
    if (query && query.includeDeleted === true) return 'all';
    if (query && query.deleted === true) return 'deleted';
    return 'active';
  }

  function softDeleteFilters(mode = 'active') {
    if (!softDelete || mode === 'all') return [];
    return [{ field: softDelete.deletedField, op: 'eq', value: mode === 'deleted' }];
  }

  function filtersFromObject(obj, { forPage = true } = {}) {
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

  function matchFromKeyword(keyword) {
    if (keyword === undefined || keyword === null || String(keyword).trim() === '') return null;
    // 敏感/受读权限保护的字段不参与关键字检索，避免通过命中数侧信道泄露。
    const fields = contract.fields
      .filter((f) => (f.searchable || f.query === 'like') && !f.sensitive && !f.readPermission)
      .map((f) => f.name);
    if (!fields.length) throw new ValidationError('该资源没有声明可搜索字段');
    return { term: String(keyword).trim(), fields };
  }

  function sortOf(sort, fallback = contract.defaultSort) {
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

  function parseInclude(raw) {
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

  async function projectRow(user, row) {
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

  async function assertFieldWritePermissions(user, input) {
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

  async function assertFileReferences(values) {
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

  async function assertRelationTargets(values) {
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

  async function expandIncludes(user, rows, includeNames) {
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

  async function loadExisting(user, id, { includeDeleted = false } = {}) {
    if (typeof id !== 'string' || !id.trim()) throw new ValidationError('缺少记录 id', { id: '缺少记录 id' });
    const row = await source.get(id);
    if (!row) throw new NotFoundError(title, id);
    if (softDelete && row[softDelete.deletedField] === true && !includeDeleted) throw new NotFoundError(title, id);
    const criteria = await scopeOf(user);
    if (!rowInDataScope(row, criteria)) throw new ForbiddenError('无权访问该记录');
    return { row, criteria };
  }

  async function assertUnique(values, excludeId) {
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

  function runGuards(action, user, input, current, extraNames = [], extra = {}) {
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

  async function writeAudit(action, user, id, before, after, tenant = null) {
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

  async function emitEvent(action, user, id, before, after, tenant = null, extra = {}) {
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

  async function info(ctx, payload = {}) {
    const user = ctx?.user;
    await assertPermission(user, perms.list);
    if (!isPlainObject(payload)) throw new ValidationError('查询参数必须是对象');
    const { row } = await loadExisting(user, payload.id);
    const projected = await projectRow(user, row);
    const include = parseInclude(payload.include);
    if (include.length) await expandIncludes(user, [projected], include);
    return projected;
  }

  async function list(ctx, query = {}) {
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

  async function page(ctx, query = {}) {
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

  async function add(ctx, payload = {}) {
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

  async function update(ctx, payload = {}) {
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

  async function remove(ctx, payload = {}) {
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

  async function restore(ctx, payload = {}) {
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

  async function purge(ctx, payload = {}) {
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

  async function runWorkflowAction(ctx, actionName, payload = {}) {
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

  function normalizeIds(raw) {
    if (!Array.isArray(raw) || raw.length === 0) throw new ValidationError('ids 必须是非空数组', { ids: '必须是非空数组' });
    if (raw.length > 500) throw new ValidationError('单次批量最多 500 条', { ids: '超过 500 条上限' });
    const ids = raw.map((v) => (typeof v === 'string' ? v.trim() : v));
    if (ids.some((v) => !v)) throw new ValidationError('ids 每项必须是非空字符串', { ids: '存在非法 id' });
    return [...new Set(ids)];
  }

  async function batchUpdate(ctx, payload = {}) {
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

  async function batchRemove(ctx, payload = {}) {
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

  async function importRows(ctx, payload = {}) {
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

  async function exportRows(ctx, query = {}) {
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

  async function dispatch(ctx, action, payload = {}) {
    switch (action) {
      case 'list': return list(ctx, payload);
      case 'page': return page(ctx, payload);
      case 'info': return info(ctx, payload);
      case 'add': return add(ctx, payload);
      case 'update': return update(ctx, payload);
      case 'remove':
      case 'delete': return remove(ctx, payload);
      case 'restore': return restore(ctx, payload);
      case 'purge': return purge(ctx, payload);
      case 'batchUpdate': return batchUpdate(ctx, payload);
      case 'batchRemove': return batchRemove(ctx, payload);
      case 'import': return importRows(ctx, payload);
      case 'export': return exportRows(ctx, payload);
      default: {
        if (workflow?.actions?.[action]) return runWorkflowAction(ctx, action, payload);
        const error = new Error(`不支持的 CRUD 动作：${String(action)}`);
        error.status = 404;
        error.code = 'ACTION_UNKNOWN';
        throw error;
      }
    }
  }

  return Object.freeze({
    resource: contract.name,
    contract,
    permissions: perms,
    list,
    page,
    info,
    add,
    update,
    remove,
    restore,
    purge,
    batchUpdate,
    batchRemove,
    importRows,
    exportRows,
    projectRow,
    dispatch,
  });
}
