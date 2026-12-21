/**
 * C01 应用服务层 · 业务用例编排（S29）
 * 跨资源原子提交：业务行 + 审计 + outbox 在同一事务中写入，失败整体回滚；
 * 版本乐观锁、声明式权限/守卫、幂等键重复提交返回同一结果；
 * 事件只经 Outbox 持久化（不在事务内直接投递外部消息），外部调用由 relay/自动化在提交后执行。
 */
import { querySource } from '#d04';
import { assertVersion } from '#d06';
import { validateResourceInput, runResourceGuards, assertGuardMap } from '#d01';
import {
  NotFoundError, UnauthorizedError, ForbiddenError, ValidationError, RuleViolationError,
} from './errors.mjs';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const VIRTUAL = (contract) => new Set((contract.fields ?? []).filter((f) => f.persist === false).map((f) => f.name));

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

function conflictError(message, code = 'CONFLICT') {
  const err = new Error(message);
  err.status = 409;
  err.code = code;
  return err;
}

function unwrapOutbox(outbox) {
  if (!outbox) return null;
  if (typeof outbox.append !== 'function') throw new TypeError('outbox 必须提供 append({event,key})');
  return outbox;
}

/**
 * @param {{
 *   contracts: object[],
 *   sources: Record<string, object>,
 *   handlers: Record<string, Function>,
 *   outbox?: object,
 *   ids: { newId: () => string },
 *   clock?: { now: () => number },
 *   policy: { can: Function },
 *   guards?: Record<string, Function>,
 *   audit?: Function | { record: Function },
 *   transaction?: Function | { run: Function },
 * }} options
 */
export function createUseCaseRuntime(options = {}) {
  const { contracts, sources, handlers = {}, outbox, ids, clock = { now: Date.now }, policy, guards = {}, audit, transaction } = options;
  if (!Array.isArray(contracts) || contracts.length === 0) throw new TypeError('createUseCaseRuntime 需要 contracts');
  if (!isPlainObject(sources)) throw new TypeError('createUseCaseRuntime 需要 sources 映射');
  if (!ids || typeof ids.newId !== 'function') throw new TypeError('需要 ids.newId');
  if (!clock || typeof clock.now !== 'function') throw new TypeError('需要 clock.now');
  if (!policy || typeof policy.can !== 'function') throw new TypeError('需要 policy.can');
  if (!isPlainObject(handlers)) throw new TypeError('handlers 必须是 {用例名: 函数} 映射');
  if (audit !== undefined && audit !== null && typeof audit !== 'function' && typeof audit.record !== 'function') {
    throw new TypeError('audit 必须是函数或 {record} 对象');
  }
  if (transaction !== undefined && typeof transaction !== 'function' && typeof transaction?.run !== 'function') {
    throw new TypeError('transaction 必须是函数或 {run}');
  }
  const outboxPort = unwrapOutbox(outbox);

  const contractByName = new Map();
  const declarationByKey = new Map();
  const declarationByName = new Map();
  const guardNames = new Set();
  for (const contract of contracts) {
    if (!contract || typeof contract.name !== 'string') throw new TypeError('契约缺少 name');
    if (contractByName.has(contract.name)) throw new TypeError(`契约重复：${contract.name}`);
    contractByName.set(contract.name, contract);
    for (const g of contract.guards ?? []) guardNames.add(g);
    for (const uc of contract.useCases ?? []) {
      const key = `${contract.name}.${uc.name}`;
      if (declarationByKey.has(key)) throw new TypeError(`用例重复：${key}`);
      if (declarationByName.has(uc.name)) throw new TypeError(`用例名需全局唯一：${uc.name}`);
      declarationByKey.set(key, { contract, decl: uc });
      declarationByName.set(uc.name, { contract, decl: uc });
      for (const g of uc.guards ?? []) guardNames.add(g);
    }
    for (const ap of contract.approvals ?? []) for (const g of ap.guards ?? []) guardNames.add(g);
  }
  assertGuardMap(guards, [...guardNames]);
  for (const [name, fn] of Object.entries(handlers)) {
    if (typeof fn !== 'function') throw new TypeError(`用例处理器必须是函数：${name}`);
    if (!declarationByName.has(name)) throw new TypeError(`用例处理器未在契约 useCases 中声明：${name}`);
  }
  for (const name of declarationByName.keys()) {
    if (typeof handlers[name] !== 'function') throw new TypeError(`用例 ${name} 缺少处理器实现`);
  }
  for (const contract of contracts) {
    const src = sources[contract.name];
    if (!src || typeof src.get !== 'function' || typeof src.list !== 'function' || typeof src.save !== 'function') {
      throw new TypeError(`缺少资源数据源：${contract.name}`);
    }
  }

  const idempotency = new Map();
  const inflight = new Map();
  const nowMs = () => clock.now();
  const clone = (v) => (v === undefined ? undefined : structuredClone(v));

  async function checkPermission(actor, permission) {
    if (!actor || !actor.id) throw new UnauthorizedError();
    let ok = false;
    try { ok = (await policy.can(actor, permission)) === true; } catch { ok = false; }
    if (!ok) throw new ForbiddenError(`没有用例权限：${permission}`);
  }

  async function writeAudit(entry) {
    if (!audit) return;
    if (typeof audit === 'function') await audit(entry);
    else await audit.record(entry);
  }

  async function emitRaw(type, data, { key, eventId, subject, source = 'crud:usecase' } = {}) {
    if (!outboxPort) return null;
    const id = eventId ?? ids.newId();
    const event = {
      id, specversion: '1.0', source, type,
      ...(subject !== undefined ? { subject } : {}),
      data: clone(data ?? null),
    };
    return outboxPort.append({ event, key });
  }

  function runGuardList(names, context) {
    if (!names || names.length === 0) return;
    const result = runResourceGuards(guards, names, context);
    if (!result.ok) throw new RuleViolationError(result.message, result.guard);
  }

  async function assertUnique(contract, source, values, excludeId = null) {
    for (const field of contract.fields) {
      if (!field.unique) continue;
      if (!Object.prototype.hasOwnProperty.call(values, field.name)) continue;
      const v = values[field.name];
      if (v === null || v === undefined || v === '') continue;
      const result = await querySource(source, { filters: [{ field: field.name, op: 'eq', value: v }], limit: 2 });
      if ((result.rows ?? []).some((r) => r.id !== excludeId)) {
        throw new ValidationError(`${field.label || field.name}已存在`, { [field.name]: '已存在' });
      }
    }
  }

  function makeHelpers(actor, tenant) {
    async function saveRow(resource, action, id, entity, before, { expectVersion } = {}) {
      const contract = contractByName.get(resource);
      const source = sources[resource];
      if (before) {
        if (expectVersion !== undefined) assertVersion(before.version, expectVersion, contract.title || resource);
        if (contract.timestamps) entity[contract.timestamps.updatedAt] = nowMs();
      } else if (contract.timestamps) {
        const at = nowMs();
        entity[contract.timestamps.createdAt] = at;
        entity[contract.timestamps.updatedAt] = at;
      }
      const saveOptions = before && before.version !== undefined ? { expectVersion: before.version } : {};
      await source.save(entity, saveOptions);
      const saved = (await source.get(id)) ?? entity;
      await writeAudit({
        resource, action, id, user: actor?.id ?? null, tenant: tenant ?? actor?.tenantId ?? null,
        at: nowMs(), before: clone(before ?? null), after: clone(saved),
      });
      return saved;
    }

    async function addRow(resource, values, { action = 'add', extraGuards = [], emit = true, id, beforeAudit = null } = {}) {
      const contract = contractByName.get(resource);
      const source = sources[resource];
      const { values: valid, errors } = validateResourceInput(contract.fields, values ?? {}, { partial: false });
      if (Object.keys(errors).length) throw new ValidationError('字段校验失败', errors);
      const virtual = VIRTUAL(contract);
      const persisted = Object.fromEntries(Object.entries(valid).filter(([k]) => !virtual.has(k)));
      runGuardList([...(contract.guards ?? []), ...extraGuards], { action, contract, input: persisted, current: null, user: actor, tenant });
      await assertUnique(contract, source, persisted, null);
      const rowId = id ?? ids.newId();
      const entity = { ...persisted, id: rowId };
      if (tenant !== undefined) entity.tenantId = tenant;
      if (contract.softDelete) {
        entity[contract.softDelete.deletedField] = false;
        entity[contract.softDelete.deletedAtField] = null;
      }
      const saved = await saveRow(resource, action, rowId, entity, null);
      if (emit) {
        await emitRaw(`${resource}.${action}`, {
          resource, action, id: rowId, actor: actor?.id ?? null, tenant: tenant ?? null,
          at: nowMs(), before: beforeAudit, after: clone(saved),
        }, { key: `${resource}:${tenant ?? ''}:${rowId}`, subject: `${resource}/${rowId}`, source: `crud:${resource}` });
      }
      return clone(saved);
    }

    async function updateRow(resource, id, values, { action = 'update', expectVersion, extraGuards = [], emit = true } = {}) {
      const contract = contractByName.get(resource);
      const source = sources[resource];
      const current = await source.get(id);
      if (!current) throw new NotFoundError(contract.title || resource, id);
      if (expectVersion !== undefined) assertVersion(current.version, expectVersion, contract.title || resource);
      const { values: valid, errors } = validateResourceInput(contract.fields, values ?? {}, { partial: true });
      if (Object.keys(errors).length) throw new ValidationError('字段校验失败', errors);
      const virtual = VIRTUAL(contract);
      const persisted = Object.fromEntries(Object.entries(valid).filter(([k]) => !virtual.has(k)));
      runGuardList([...(contract.guards ?? []), ...extraGuards], { action, contract, input: persisted, current, user: actor, tenant });
      await assertUnique(contract, source, persisted, id);
      const entity = { ...current, ...persisted };
      const saved = await saveRow(resource, action, id, entity, current, { expectVersion });
      if (emit) {
        await emitRaw(`${resource}.${action}`, {
          resource, action, id, actor: actor?.id ?? null, tenant: tenant ?? null,
          at: nowMs(), before: clone(current), after: clone(saved),
        }, { key: `${resource}:${tenant ?? ''}:${id}`, subject: `${resource}/${id}`, source: `crud:${resource}` });
      }
      return clone(saved);
    }

    async function removeRow(resource, id, { action = 'remove', expectVersion, emit = true, soft = true } = {}) {
      const contract = contractByName.get(resource);
      const source = sources[resource];
      const current = await source.get(id);
      if (!current) throw new NotFoundError(contract.title || resource, id);
      if (expectVersion !== undefined) assertVersion(current.version, expectVersion, contract.title || resource);
      let after = null;
      if (soft && contract.softDelete) {
        const entity = { ...current, [contract.softDelete.deletedField]: true, [contract.softDelete.deletedAtField]: nowMs() };
        after = await saveRow(resource, action, id, entity, current, { expectVersion });
      } else {
        await source.remove(id);
        await writeAudit({ resource, action, id, user: actor?.id ?? null, tenant: tenant ?? actor?.tenantId ?? null, at: nowMs(), before: clone(current), after: null });
      }
      if (emit) {
        await emitRaw(`${resource}.${action}`, {
          resource, action, id, actor: actor?.id ?? null, tenant: tenant ?? null,
          at: nowMs(), before: clone(current), after: clone(after),
        }, { key: `${resource}:${tenant ?? ''}:${id}`, subject: `${resource}/${id}`, source: `crud:${resource}` });
      }
      return after ? clone(after) : { ok: true, id };
    }

    return {
      actor, tenant, payload: null,
      contracts: contractByName,
      sources,
      get: (resource, id) => sources[resource]?.get(id),
      list: (resource, query = {}) => querySource(sources[resource], query),
      addRow, updateRow, removeRow,
      emit: emitRaw,
      audit: writeAudit,
      guard: runGuardList,
      now: nowMs,
      newId: () => ids.newId(),
    };
  }

  async function runInTransaction(work) {
    if (transaction) {
      const fn = typeof transaction === 'function' ? transaction : transaction.run;
      return fn(work);
    }
    const unique = new Set();
    for (const src of [outboxPort?.source, ...Object.values(sources)]) {
      if (src && typeof src.transaction === 'function') unique.add(src);
    }
    let chain = work;
    for (const src of unique) {
      const next = chain;
      chain = () => src.transaction(next);
    }
    return chain();
  }

  /**
   * 执行声明式用例。返回 { ok:true, data: handlerResult, idempotentReplay:boolean }? 为满足“重复提交返回同一结果”，
   * 幂等重放直接返回首次 handlerResult 的深拷贝。
   */
  async function run({ useCase, actor, tenant, payload = {}, idempotencyKey } = {}) {
    const found = declarationByName.get(useCase);
    if (!found) {
      const err = new Error(`未声明的用例：${String(useCase)}`);
      err.status = 404; err.code = 'USE_CASE_UNKNOWN';
      throw err;
    }
    const { contract, decl } = found;
    await checkPermission(actor, decl.permission);
    if (!isPlainObject(payload)) throw new ValidationError('用例输入必须是对象');
    const idemKey = decl.idempotent && idempotencyKey !== undefined
      ? `${tenant ?? ''}\u0000${useCase}\u0000${idempotencyKey}`
      : null;
    const fingerprint = stableStringify({ actor: actor.id, payload });
    if (idemKey) {
      const existing = idempotency.get(idemKey);
      if (existing) {
        if (existing.fingerprint !== fingerprint) throw conflictError('幂等键已用于不同请求', 'IDEMPOTENCY_CONFLICT');
        return clone(existing.result);
      }
      const pending = inflight.get(idemKey);
      if (pending) {
        if (pending.fingerprint !== fingerprint) throw conflictError('幂等键已用于不同请求', 'IDEMPOTENCY_CONFLICT');
        return clone(await pending.promise);
      }
    }
    runGuardList(decl.guards ?? [], { action: useCase, contract, input: payload, current: null, user: actor, tenant, useCase: decl });
    const handler = handlers[useCase];
    const helpers = makeHelpers(actor, tenant);
    helpers.payload = clone(payload);

    const exec = async () => {
      return runInTransaction(async () => handler(helpers));
    };
    const promise = exec();
    if (idemKey) inflight.set(idemKey, { fingerprint, promise });
    try {
      const result = await promise;
      if (idemKey) idempotency.set(idemKey, { fingerprint, result: clone(result) });
      return result;
    } finally {
      if (idemKey) inflight.delete(idemKey);
    }
  }

  function listDeclarations() {
    return [...declarationByName.values()].map(({ contract, decl }) => Object.freeze({
      resource: contract.name, name: decl.name, title: decl.title, permission: decl.permission, idempotent: decl.idempotent, guards: decl.guards,
    }));
  }

  return Object.freeze({
    run,
    execute: run,
    listDeclarations,
    handlers: () => Object.keys(handlers),
    isIdempotentKey: (key) => idempotency.has(key),
  });
}
