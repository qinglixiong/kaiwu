/**
 * C01 应用服务层 · 业务用例编排（S29）
 * 跨资源原子提交：业务行 + 审计 + outbox 在同一事务中写入，失败整体回滚；
 * 版本乐观锁、声明式权限/守卫、幂等键重复提交返回同一结果；
 * 事件只经 Outbox 持久化（不在事务内直接投递外部消息），外部调用由 relay/自动化在提交后执行。
 */
import { querySource } from '#d04';
import { runResourceGuards } from '#d01';
import {
  UnauthorizedError, ForbiddenError, ValidationError, RuleViolationError,
} from './errors.mjs';
import { addRowImpl, updateRowImpl, removeRowImpl, buildUseCaseRegistry } from './use-case-kit-helpers.mjs';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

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
async function checkPermissionImpl(__ctx, actor, permission) {
  const { policy } = __ctx;

    if (!actor || !actor.id) throw new UnauthorizedError();
    let ok = false;
    try { ok = (await policy.can(actor, permission)) === true; } catch { ok = false; }
    if (!ok) throw new ForbiddenError(`没有用例权限：${permission}`);

}

async function writeAuditImpl(__ctx, entry) {
  const { audit } = __ctx;

    if (!audit) return;
    if (typeof audit === 'function') await audit(entry);
    else await audit.record(entry);

}

async function emitRawImpl(__ctx, type, data, { key, eventId, subject, source = 'crud:usecase' } = {}) {
  const { outboxPort, clone, ids } = __ctx;

    if (!outboxPort) return null;
    const id = eventId ?? ids.newId();
    const event = {
      id, specversion: '1.0', source, type,
      ...(subject !== undefined ? { subject } : {}),
      data: clone(data ?? null),
    };
    return outboxPort.append({ event, key });

}

function runGuardListImpl(__ctx, names, context) {
  const { guards } = __ctx;

    if (!names || names.length === 0) return;
    const result = runResourceGuards(guards, names, context);
    if (!result.ok) throw new RuleViolationError(result.message, result.guard);

}

async function assertUniqueImpl(__ctx, contract, source, values, excludeId = null) {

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

function makeHelpersImpl(__ctx, actor, tenant) {
  const { contractByName, nowMs, clone, sources, ids, writeAudit, emitRaw, runGuardList } = __ctx;
  const rc = { __ctx, actor, tenant };
  const addRow = (...args) => addRowImpl(rc, ...args);
  const updateRow = (...args) => updateRowImpl(rc, ...args);
  const removeRow = (...args) => removeRowImpl(rc, ...args);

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

async function runInTransactionImpl(__ctx, work) {
  const { outboxPort, sources, transaction, run } = __ctx;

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

async function runImpl(__ctx, { useCase, actor, tenant, payload = {}, idempotencyKey } = {}) {
  const { declarationByName, idempotency, inflight, clone, handlers, guards, checkPermission, runGuardList, makeHelpers, runInTransaction } = __ctx;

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

function listDeclarationsImpl(__ctx) {
  const { declarationByName, guards } = __ctx;

    return [...declarationByName.values()].map(({ contract, decl }) => Object.freeze({
      resource: contract.name, name: decl.name, title: decl.title, permission: decl.permission, idempotent: decl.idempotent, guards: decl.guards,
    }));

}

export function createUseCaseRuntime(options = {}) {
  const __ctx = {};
  Object.defineProperties(__ctx, { 'options': { get: () => options, enumerable: true }, 'outboxPort': { get: () => outboxPort, enumerable: true }, 'contractByName': { get: () => contractByName, enumerable: true }, 'declarationByKey': { get: () => declarationByKey, enumerable: true }, 'declarationByName': { get: () => declarationByName, enumerable: true }, 'guardNames': { get: () => guardNames, enumerable: true }, 'idempotency': { get: () => idempotency, enumerable: true }, 'inflight': { get: () => inflight, enumerable: true }, 'nowMs': { get: () => nowMs, enumerable: true }, 'clone': { get: () => clone, enumerable: true }, 'contracts': { get: () => contracts, enumerable: true }, 'sources': { get: () => sources, enumerable: true }, 'handlers': { get: () => handlers, enumerable: true }, 'outbox': { get: () => outbox, enumerable: true }, 'ids': { get: () => ids, enumerable: true }, 'clock': { get: () => clock, enumerable: true }, 'policy': { get: () => policy, enumerable: true }, 'guards': { get: () => guards, enumerable: true }, 'audit': { get: () => audit, enumerable: true }, 'transaction': { get: () => transaction, enumerable: true }, 'checkPermission': { get: () => checkPermission, enumerable: true }, 'writeAudit': { get: () => writeAudit, enumerable: true }, 'emitRaw': { get: () => emitRaw, enumerable: true }, 'runGuardList': { get: () => runGuardList, enumerable: true }, 'assertUnique': { get: () => assertUnique, enumerable: true }, 'makeHelpers': { get: () => makeHelpers, enumerable: true }, 'runInTransaction': { get: () => runInTransaction, enumerable: true }, 'run': { get: () => run, enumerable: true }, 'listDeclarations': { get: () => listDeclarations, enumerable: true } });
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

  const { contractByName, declarationByKey, declarationByName, guardNames } = buildUseCaseRegistry(contracts, sources, handlers, guards);

  const idempotency = new Map();
  const inflight = new Map();
  const nowMs = () => clock.now();
  const clone = (v) => (v === undefined ? undefined : structuredClone(v));

  const checkPermission = (...args) => checkPermissionImpl(__ctx, ...args);

  const writeAudit = (...args) => writeAuditImpl(__ctx, ...args);

  const emitRaw = (...args) => emitRawImpl(__ctx, ...args);

  const runGuardList = (...args) => runGuardListImpl(__ctx, ...args);

  const assertUnique = (...args) => assertUniqueImpl(__ctx, ...args);

  const makeHelpers = (...args) => makeHelpersImpl(__ctx, ...args);

  const runInTransaction = (...args) => runInTransactionImpl(__ctx, ...args);

  /**
   * 执行声明式用例。返回 { ok:true, data: handlerResult, idempotentReplay:boolean }? 为满足“重复提交返回同一结果”，
   * 幂等重放直接返回首次 handlerResult 的深拷贝。
   */
  const run = (...args) => runImpl(__ctx, ...args);

  const listDeclarations = (...args) => listDeclarationsImpl(__ctx, ...args);

  return Object.freeze({
    run,
    execute: run,
    listDeclarations,
    handlers: () => Object.keys(handlers),
    isIdempotentKey: (key) => idempotency.has(key),
  });
}
