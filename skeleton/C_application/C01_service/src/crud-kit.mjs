/**
 * C01 应用服务层 · 通用 CRUD 用例（S26 业务装配套）。
 *
 * 一份资源契约 → list/page/info/add/update/remove 六个动作；
 * 固定编排顺序：鉴权 → 字段校验/白名单 → 数据范围 → 业务守卫/唯一性 → 读写（版本/IP/时间戳）→ 审计。
 * 业务规则不写在这里：字段规则走 D01 纯函数，数据范围判据走 D09，查询走 D04，存储只认 DataSource 端口。
 */
import { querySource, aggregateSource } from '#d04';
import { rowInScope } from '#d09';
import { assertVersion } from '#d06';
import {
  validateResourceInput,
  runResourceGuards,
  assertGuardMap,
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
  return Object.freeze({
    list: `${p}:list`,
    add: `${p}:add`,
    update: `${p}:update`,
    remove: `${p}:remove`,
  });
}

function normalizeDirection(value, fallback = 'asc') {
  if (value === undefined) return fallback;
  if (value !== 'asc' && value !== 'desc') throw new ValidationError('排序方向只支持 asc/desc', { direction: '只支持 asc/desc' });
  return value;
}

/**
 * @param {object} contract B07 defineResourceContract 产物（普通冻结对象）
 * @param {object} deps
 * @param {object} deps.source DataSource 端口
 * @param {{newId: () => string}} deps.ids ID 生成端口
 * @param {{can: Function, scope: Function}} deps.policy 权限与数据范围策略（生产走 D09 resolvePermissionSet + resolveDataScope）
 * @param {object|Function} [deps.audit] 审计端口（contract.audit=true 时必填）
 * @param {{now: () => number}} [deps.clock] 时钟端口（有 timestamps 或审计时用）
 * @param {Record<string, Function>} [deps.guards] D01 纯函数守卫映射
 * @param {{error?: Function}} [deps.logger] 可选日志端口
 */
export function defineCrudModule(contract, deps = {}) {
  if (!contract || typeof contract !== 'object' || contract.schema !== RESOURCE_SCHEMA) throw configError('需要 B07 资源契约');
  if (!Array.isArray(contract.fields) || !contract.fields.length) throw configError('契约缺少 fields');
  if (!isPlainObject(deps)) throw configError('deps 必须是对象');
  const { source, ids, policy, audit, clock, logger, guards = {} } = deps;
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
  assertGuardMap(guards, contract.guards ?? []);

  const perms = permissionMapOf(contract);
  const fieldNames = new Set(contract.fields.map((f) => f.name));
  const sourceFields = Array.isArray(source.fields) ? new Set(source.fields) : null;
  const uniqueFields = contract.fields.filter((f) => f.unique);
  const scopeFields = contract.dataScope ?? { ownerField: 'id', deptField: 'deptId' };
  const title = contract.title || contract.name;

  const canFilterField = (name) => name === 'id' || fieldNames.has(name) || (sourceFields ? sourceFields.has(name) : false);

  function nowMs() {
    if (clock && typeof clock.now === 'function') {
      const v = clock.now();
      if (Number.isFinite(v)) return v;
      if (v instanceof Date && Number.isFinite(v.getTime())) return v.getTime();
      throw configError('clock.now() 必须返回毫秒时间戳或 Date');
    }
    return Date.now();
  }

  async function assertPermission(user, permission) {
    if (!user || user.id === undefined || user.id === null || user.id === '') throw new UnauthorizedError();
    let ok = false;
    try { ok = await Promise.resolve(policy.can(user, permission)); } catch (error) {
      if (logger && typeof logger.error === 'function') logger.error('权限策略执行失败', { error: String(error?.message ?? error) });
      ok = false;
    }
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
    const fields = contract.fields.filter((f) => f.searchable || f.query === 'like').map((f) => f.name);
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

  async function loadExisting(user, id) {
    if (typeof id !== 'string' || !id.trim()) throw new ValidationError('缺少记录 id', { id: '缺少记录 id' });
    const row = await source.get(id);
    if (!row) throw new NotFoundError(title, id);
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
        filters: [{ field: field.name, op: 'eq', value }],
        limit: 2,
      });
      const conflict = (result.rows || []).some((r) => r.id !== excludeId);
      if (conflict) {
        const message = `${field.label || field.name}已存在`;
        throw new ValidationError(message, { [field.name]: message });
      }
    }
  }

  function runGuards(action, user, input, current) {
    const result = runResourceGuards(guards, contract.guards ?? [], {
      action,
      contract,
      input,
      current,
      user,
    });
    if (!result.ok) throw new RuleViolationError(result.message, result.guard);
  }

  async function writeAudit(action, user, id, before, after) {
    if (!contract.audit) return;
    const entry = {
      resource: contract.name,
      action,
      id,
      user: user?.id ?? null,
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

  async function info(ctx, payload = {}) {
    const user = ctx?.user;
    await assertPermission(user, perms.list);
    const { row } = await loadExisting(user, payload.id);
    return row;
  }

  async function list(ctx, query = {}) {
    const user = ctx?.user;
    await assertPermission(user, perms.list);
    if (!isPlainObject(query)) throw new ValidationError('查询参数必须是对象');
    const criteria = await scopeOf(user);
    const branches = scopeFilterBranches(criteria);
    if (!criteria.allScope && branches.length === 0) return { rows: [], nextCursor: undefined, engine: 'empty' };
    const filters = filtersFromObject(query.where, { forPage: false });
    const sort = sortOf(query.orderBy);
    const limit = query.limit === undefined ? 100 : query.limit;
    if (!Number.isInteger(limit) || limit <= 0) throw new ValidationError('limit 必须是正整数');
    const offset = query.offset === undefined ? 0 : query.offset;
    if (!Number.isInteger(offset) || offset < 0) throw new ValidationError('offset 必须是非负整数');
    const spec = {
      filters,
      sort: [sort],
      limit: Math.min(limit, contract.maxPageSize ?? 200),
      offset,
    };
    if (branches.length) spec.orFilters = branches;
    return querySource(source, spec);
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
    const filters = filtersFromObject(query.filters, { forPage: true });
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
    return {
      rows: queried.rows,
      total,
      page: pageNo,
      pageSize,
      nextCursor: queried.nextCursor,
      engine: queried.engine,
    };
  }

  async function add(ctx, payload = {}) {
    const user = ctx?.user;
    await assertPermission(user, perms.add);
    if (!isPlainObject(payload)) throw new ValidationError('新增输入必须是字段对象');
    const { values, errors } = validateResourceInput(contract.fields, payload, { partial: false });
    if (Object.keys(errors).length) throw new ValidationError('字段校验失败', errors);
    runGuards('add', user, values, null);
    await assertUnique(values, null);
    const id = ids.newId();
    if (typeof id !== 'string' || !id.trim()) throw configError('ids.newId() 必须返回非空字符串');
    const entity = { ...values, id };
    if (contract.timestamps) {
      const now = nowMs();
      entity[contract.timestamps.createdAt] = now;
      entity[contract.timestamps.updatedAt] = now;
    }
    await source.save(entity);
    const saved = (await source.get(id)) ?? entity;
    await writeAudit('add', user, id, null, saved);
    return saved;
  }

  async function update(ctx, payload = {}) {
    const user = ctx?.user;
    await assertPermission(user, perms.update);
    if (!isPlainObject(payload)) throw new ValidationError('更新输入必须是对象');
    const { id, values, version } = payload;
    if (!isPlainObject(values)) throw new ValidationError('values 必须是字段对象', { values: '必须是字段对象' });
    if (Object.keys(values).length === 0) throw new ValidationError('没有需要更新的字段');
    if (version !== undefined && (!Number.isInteger(version) || version < 1)) throw new ValidationError('version 必须是正整数');
    const { row: current } = await loadExisting(user, id);
    const validated = validateResourceInput(contract.fields, values, { partial: true });
    if (Object.keys(validated.errors).length) throw new ValidationError('字段校验失败', validated.errors);
    if (Object.keys(validated.values).length === 0) throw new ValidationError('没有可写入的字段');
    runGuards('update', user, validated.values, current);
    await assertUnique(validated.values, id);
    if (version !== undefined && current.version !== undefined) assertVersion(current.version, version, title);
    const entity = { ...current, ...validated.values };
    if (contract.timestamps) entity[contract.timestamps.updatedAt] = nowMs();
    const saveOptions = current.version !== undefined ? { expectVersion: current.version } : {};
    await source.save(entity, saveOptions);
    const saved = (await source.get(id)) ?? entity;
    await writeAudit('update', user, id, current, saved);
    return saved;
  }

  async function remove(ctx, payload = {}) {
    const user = ctx?.user;
    await assertPermission(user, perms.remove);
    if (!isPlainObject(payload)) throw new ValidationError('删除输入必须是对象');
    const { id, version } = payload;
    if (version !== undefined && (!Number.isInteger(version) || version < 1)) throw new ValidationError('version 必须是正整数');
    const { row: current } = await loadExisting(user, id);
    if (version !== undefined && current.version !== undefined) assertVersion(current.version, version, title);
    runGuards('remove', user, {}, current);
    await source.remove(id);
    await writeAudit('remove', user, id, current, null);
    return { ok: true, id };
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
      default: {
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
    dispatch,
  });
}