/**
 * C01 业务用例编排 · 行级写操作与注册表构建（由 use-case-kit.mjs 装配）。
 * 行级操作经 rc = { __ctx, actor, tenant } 注入当前用例上下文；
 * 函数体与原 makeHelpersImpl 内联闭包逐行一致，仅把闭包自由变量改为 rc/__ctx 解构。
 */
import { assertVersion } from '#d06';
import { validateResourceInput, assertGuardMap } from '#d01';
import { NotFoundError, ValidationError } from './errors.mjs';

const VIRTUAL = (contract) => new Set((contract.fields ?? []).filter((f) => f.persist === false).map((f) => f.name));

async function saveRowImpl(rc, resource, action, id, entity, before, { expectVersion } = {}) {
  const { __ctx, actor, tenant } = rc;
  const { contractByName, sources, nowMs, clone, writeAudit } = __ctx;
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

export async function addRowImpl(rc, resource, values, { action = 'add', extraGuards = [], emit = true, id, beforeAudit = null } = {}) {
  const { __ctx, actor, tenant } = rc;
  const { contractByName, sources, nowMs, clone, ids, emitRaw, runGuardList, assertUnique } = __ctx;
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
  const saved = await saveRowImpl(rc, resource, action, rowId, entity, null);
  if (emit) {
    await emitRaw(`${resource}.${action}`, {
      resource, action, id: rowId, actor: actor?.id ?? null, tenant: tenant ?? null,
      at: nowMs(), before: beforeAudit, after: clone(saved),
    }, { key: `${resource}:${tenant ?? ''}:${rowId}`, subject: `${resource}/${rowId}`, source: `crud:${resource}` });
  }
  return clone(saved);
}

export async function updateRowImpl(rc, resource, id, values, { action = 'update', expectVersion, extraGuards = [], emit = true } = {}) {
  const { __ctx, actor, tenant } = rc;
  const { contractByName, sources, nowMs, clone, emitRaw, runGuardList, assertUnique } = __ctx;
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
  const saved = await saveRowImpl(rc, resource, action, id, entity, current, { expectVersion });
  if (emit) {
    await emitRaw(`${resource}.${action}`, {
      resource, action, id, actor: actor?.id ?? null, tenant: tenant ?? null,
      at: nowMs(), before: clone(current), after: clone(saved),
    }, { key: `${resource}:${tenant ?? ''}:${id}`, subject: `${resource}/${id}`, source: `crud:${resource}` });
  }
  return clone(saved);
}

export async function removeRowImpl(rc, resource, id, { action = 'remove', expectVersion, emit = true, soft = true } = {}) {
  const { __ctx, actor, tenant } = rc;
  const { contractByName, sources, nowMs, clone, writeAudit, emitRaw } = __ctx;
  const contract = contractByName.get(resource);
  const source = sources[resource];
  const current = await source.get(id);
  if (!current) throw new NotFoundError(contract.title || resource, id);
  if (expectVersion !== undefined) assertVersion(current.version, expectVersion, contract.title || resource);
  let after = null;
  if (soft && contract.softDelete) {
    const entity = { ...current, [contract.softDelete.deletedField]: true, [contract.softDelete.deletedAtField]: nowMs() };
    after = await saveRowImpl(rc, resource, action, id, entity, current, { expectVersion });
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

/** 从契约与处理器构建用例注册表，并完成守卫/处理器/数据源校验（错误语义与原工厂一致）。 */
export function buildUseCaseRegistry(contracts, sources, handlers, guards) {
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
  return { contractByName, declarationByKey, declarationByName, guardNames };
}
