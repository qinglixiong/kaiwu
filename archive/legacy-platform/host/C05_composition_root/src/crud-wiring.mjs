/**
 * C05 装配根 · 业务装配套接线（S26 + S27）。
 * 契约 → 路由表/StoreRegistry 选源 → C01 defineCrudModule → B07 createCrudProtocol。
 * 只做选择与接线，不写业务规则；租户由路由表 tenantKey + resolveTenant 控制，按租户缓存模块；
 * S27：关联源按租户隔离并做字段脱敏、可选事件/文件端口、观测钩子与指标。
 */
import { defineCrudModule } from '#c01';
import { createCrudProtocol, actionsOf, allActionsOf, readPermissionOf } from '#b07';
import { createSourceResolver } from './routing.mjs';
import { CompositionError } from './errors.mjs';

function projectRelatedRow(contract, policy, user, row) {
  if (!row) return row;
  const out = { ...row };
  return (async () => {
    for (const field of contract.fields) {
      const need = readPermissionOf(contract, field);
      if (!need) continue;
      let ok = false;
      try { ok = (await Promise.resolve(policy.can(user, need))) === true; } catch { ok = false; }
      if (!ok) out[field.name] = '***';
    }
    return out;
  })();
}

/**
 * @param {object} options
 * @param {Array<object>} options.contracts 资源契约列表
 * @param {object} options.registry createStoreRegistry 产物
 * @param {object} options.routes defineRoutes 产物
 * @param {{newId: Function}} options.ids ID 生成端口
 * @param {{now: Function}} [options.clock] 时钟端口
 * @param {object} [options.logger] 日志端口
 * @param {{can: Function, scope: Function}} options.policy 权限/数据范围策略
 * @param {Record<string, Function>} [options.guards] 资源守卫实现表
 * @param {object|Function} [options.audit] 审计端口
 * @param {Function|{emit: Function}} [options.events] 领域事件端口（S27）
 * @param {{exists: Function}} [options.files] 文件引用校验端口（S27）
 * @param {Record<string, object>} [options.relatedSources] 额外/覆盖关联源条目 { source, isDeleted?, project? }
 * @param {(req: object) => (object|null|Promise<object|null>)} options.resolveActor 从请求解析操作者
 * @param {(req: object, context: {actor: object, contract: object}) => (string|undefined|Promise<string|undefined>)} [options.resolveTenant] 解析租户
 * @param {(info: object) => void} [options.observe] 观测钩子（任何异常不打断业务）
 * @param {(info: object) => void|Promise<void>} [options.afterAction] 动作完成钩子（系统域同步等；异常不打断业务）
 * @param {string} [options.basePath] action 前缀，默认 api
 */
function scopedSourceForImpl(__ctx, contract, tenant) {
  const { sourceResolver, routes } = __ctx;

    const rule = routes.ruleOf(contract.collection);
    const rawSource = sourceResolver(contract.collection, tenant === undefined ? {} : { tenant });
    if (rule && rule.tenantKey) {
      // 租户字段由装配根落章：不让端侧伪造，也不要求每个资源把 tenantKey 暴露为可写字段。
      return {
        ...rawSource,
        async save(entity, saveOptions) {
          return rawSource.save({ ...entity, [rule.tenantKey]: tenant }, saveOptions);
        },
      };
    }
    return rawSource;

}

function relatedSourcesForImpl(__ctx, contract, tenant) {
  const { byName, policy, relatedSources, scopedSourceFor } = __ctx;

    if (!Array.isArray(contract.relations) || contract.relations.length === 0) return undefined;
    const needed = new Set();
    for (const rel of contract.relations) {
      needed.add(rel.target);
      if (rel.type === 'manyToMany') needed.add(rel.through);
    }
    const out = {};
    for (const name of needed) {
      const explicit = relatedSources?.[name];
      if (explicit) { out[name] = explicit; continue; }
      const targetContract = byName.get(name);
      if (!targetContract) {
        throw new CompositionError('CRUD_RELATED_CONTRACT_MISSING', `关联资源 ${name} 未在契约列表或 relatedSources 中提供`);
      }
      const targetSource = scopedSourceFor(targetContract, tenant);
      const sd = targetContract.softDelete;
      out[name] = {
        source: targetSource,
        ...(sd ? {
          isDeleted: (row) => row?.[sd.deletedField] === true,
          project: (row, user) => projectRelatedRow(targetContract, policy, user, row),
        } : {
          project: (row, user) => projectRelatedRow(targetContract, policy, user, row),
        }),
      };
    }
    return out;

}

function moduleForImpl(__ctx, contract, tenant) {
  const { cache, ids, clock, logger, policy, guards, audit, events, files, relatedSources, resolveActor, basePath, scopedSourceFor, relatedSourcesFor } = __ctx;

    const key = `${contract.name}\u0000${tenant ?? ''}`;
    if (cache.has(key)) return cache.get(key);
    const source = scopedSourceFor(contract, tenant);
    const module = defineCrudModule(contract, {
      source,
      ids,
      clock,
      logger,
      policy,
      guards,
      audit,
      events,
      files,
      relatedSources: relatedSourcesFor(contract, tenant),
    });
    const protocol = createCrudProtocol({ contract, module, resolveActor, basePath: `${basePath.replace(/^\/+|\/+$/g, '')}/${contract.name}` });
    cache.set(key, { module, protocol });
    return cache.get(key);

}

function matchContractImpl(__ctx, action) {
  const { byName, basePath } = __ctx;

    if (typeof action !== 'string') return null;
    const clean = action.trim().replace(/^\/+/, '');
    const prefix = `${basePath.replace(/^\/+|\/+$/g, '')}/`;
    if (!clean.startsWith(prefix)) return null;
    const rest = clean.slice(prefix.length);
    const slash = rest.indexOf('/');
    if (slash <= 0) return null;
    const name = rest.slice(0, slash);
    const contract = byName.get(name);
    return contract ? { contract, verb: rest.slice(slash + 1) } : null;

}

function recordMetricImpl(__ctx, action, resource, status, durationMs, actor, tenant) {
  const { metrics, logger, observe } = __ctx;

    metrics.total += 1;
    const s = String(status);
    metrics.byStatus[s] = (metrics.byStatus[s] ?? 0) + 1;
    const key = `${resource ?? 'unknown'}:${action ?? 'unknown'}`;
    metrics.byAction[key] = metrics.byAction[key] ?? { count: 0, errorCount: 0, totalMs: 0 };
    metrics.byAction[key].count += 1;
    metrics.byAction[key].totalMs += durationMs;
    if (status >= 400) metrics.byAction[key].errorCount += 1;
    if (observe) {
      try {
        observe({
          action: action ?? null,
          resource: resource ?? null,
          status,
          durationMs,
          actor: actor?.id ?? null,
          tenant: tenant ?? null,
        });
      } catch (error) {
        if (logger && typeof logger.error === 'function') logger.error('观测钩子执行失败', { error: String(error?.message ?? error) });
      }
    }

}

async function runAfterActionImpl(__ctx, info) {
  const { logger, afterAction } = __ctx;

    if (typeof afterAction !== 'function') return;
    try { await afterAction(info); } catch (error) {
      if (logger && typeof logger.error === 'function') logger.error('动作后钩子执行失败', { error: String(error?.message ?? error) });
    }

}

async function handleImpl(__ctx, request = {}) {
  const { resolveActor, resolveTenant, moduleFor, matchContract, recordMetric, runAfterAction, handle } = __ctx;

    const startedAt = Date.now();
    const matched = matchContract(request.action);
    if (!matched) {
      recordMetric(null, null, 404, Date.now() - startedAt, null, null);
      return { status: 404, body: { error: '未知的资源动作', code: 'ACTION_UNKNOWN' } };
    }
    let actor;
    try { actor = await resolveActor(request); } catch { actor = null; }
    if (actor === null || actor === undefined) {
      recordMetric(matched.verb, matched.contract.name, 401, Date.now() - startedAt, null, null);
      return { status: 401, body: { error: '未登录或会话已失效', code: 'UNAUTHORIZED' } };
    }
    let tenant;
    if (typeof resolveTenant === 'function') {
      try { tenant = await resolveTenant(request, { actor, contract: matched.contract }); } catch {
        recordMetric(matched.verb, matched.contract.name, 403, Date.now() - startedAt, actor, null);
        return { status: 403, body: { error: '无法确定租户上下文', code: 'TENANT_FORBIDDEN' } };
      }
      if (tenant !== undefined && tenant !== null && (typeof tenant !== 'string' || !tenant.trim())) {
        recordMetric(matched.verb, matched.contract.name, 400, Date.now() - startedAt, actor, null);
        return { status: 400, body: { error: '租户标识不合法', code: 'TENANT_INVALID' } };
      }
    }
    let result;
    try {
      const { protocol } = moduleFor(matched.contract, tenant);
      result = await protocol.handle(request, { tenant });
    } catch (error) {
      const code = error?.code;
      if (code === 'TENANT_FORBIDDEN' || code === 'TENANT_REQUIRED') {
        result = { status: 403, body: { error: '租户隔离拒绝访问', code } };
      } else if (code === 'TENANT_KEY_NOT_QUERYABLE' || code === 'COLLECTION_INVALID') {
        result = { status: 400, body: { error: '租户上下文与数据源不匹配', code } };
      } else {
        const status = Number.isInteger(error?.status) ? error.status : 500;
        result = {
          status,
          body: { error: status >= 500 ? '服务器内部错误' : (error?.message || '请求失败'), code: error?.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED') },
        };
      }
    }
    recordMetric(matched.verb, matched.contract.name, result.status, Date.now() - startedAt, actor, tenant);
    await runAfterAction({ action: request.action, resource: matched.contract.name, verb: matched.verb, request, actor, tenant, result });
    return result;

}

async function dispatchAsImpl(__ctx, { resource, action, actor, payload = {}, tenant } = {}) {
  const { byName, resolveActor, basePath, moduleFor, recordMetric, runAfterAction, handle } = __ctx;

    const startedAt = Date.now();
    const contract = byName.get(resource);
    if (!contract) return { status: 404, body: { error: '未知的资源动作', code: 'ACTION_UNKNOWN' } };
    if (actor === null || actor === undefined || actor.id === undefined || actor.id === null || actor.id === '') {
      return { status: 401, body: { error: '未登录或会话已失效', code: 'UNAUTHORIZED' } };
    }
    if (tenant !== undefined && tenant !== null && (typeof tenant !== 'string' || !tenant.trim())) {
      return { status: 400, body: { error: '租户标识不合法', code: 'TENANT_INVALID' } };
    }
    let result;
    try {
      const { module } = moduleFor(contract, tenant);
      const protocol = createCrudProtocol({ contract, module, resolveActor: () => actor, basePath: `${basePath.replace(/^\/+|\/+$/g, '')}/${contract.name}` });
      result = await protocol.handle({
        action: `${basePath.replace(/^\/+|\/+$/g, '')}/${contract.name}/${action}`,
        body: payload,
      }, { tenant });
    } catch (error) {
      const code = error?.code;
      if (code === 'TENANT_FORBIDDEN' || code === 'TENANT_REQUIRED') {
        result = { status: 403, body: { error: '租户隔离拒绝访问', code } };
      } else {
        const status = Number.isInteger(error?.status) ? error.status : 500;
        result = {
          status,
          body: { error: status >= 500 ? '服务器内部错误' : (error?.message || '请求失败'), code: error?.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED') },
        };
      }
    }
    recordMetric(action, contract.name, result.status, Date.now() - startedAt, actor, tenant);
    await runAfterAction({ action: `${basePath.replace(/^\/+|\/+$/g, '')}/${contract.name}/${action}`, resource: contract.name, verb: action, request: { action, body: payload, headers: {} }, actor, tenant, result });
    return result;

}

function actionsImpl(__ctx) {
  const { byName } = __ctx;

    return Object.freeze(Object.fromEntries([...byName.values()].map((contract) => [contract.name, actionsOf(contract)])));

}

function allActionsImpl(__ctx) {
  const { byName } = __ctx;

    return Object.freeze(Object.fromEntries([...byName.values()].map((contract) => [contract.name, allActionsOf(contract)])));

}

export function createCrudApplication(options = {}) {
  const __ctx = {};
  Object.defineProperties(__ctx, { 'options': { get: () => options, enumerable: true }, 'sourceResolver': { get: () => sourceResolver, enumerable: true }, 'byName': { get: () => byName, enumerable: true }, 'cache': { get: () => cache, enumerable: true }, 'metrics': { get: () => metrics, enumerable: true }, 'contracts': { get: () => contracts, enumerable: true }, 'registry': { get: () => registry, enumerable: true }, 'routes': { get: () => routes, enumerable: true }, 'ids': { get: () => ids, enumerable: true }, 'clock': { get: () => clock, enumerable: true }, 'logger': { get: () => logger, enumerable: true }, 'policy': { get: () => policy, enumerable: true }, 'guards': { get: () => guards, enumerable: true }, 'audit': { get: () => audit, enumerable: true }, 'events': { get: () => events, enumerable: true }, 'files': { get: () => files, enumerable: true }, 'relatedSources': { get: () => relatedSources, enumerable: true }, 'resolveActor': { get: () => resolveActor, enumerable: true }, 'resolveTenant': { get: () => resolveTenant, enumerable: true }, 'observe': { get: () => observe, enumerable: true }, 'afterAction': { get: () => afterAction, enumerable: true }, 'basePath': { get: () => basePath, enumerable: true }, 'scopedSourceFor': { get: () => scopedSourceFor, enumerable: true }, 'relatedSourcesFor': { get: () => relatedSourcesFor, enumerable: true }, 'moduleFor': { get: () => moduleFor, enumerable: true }, 'matchContract': { get: () => matchContract, enumerable: true }, 'recordMetric': { get: () => recordMetric, enumerable: true }, 'runAfterAction': { get: () => runAfterAction, enumerable: true }, 'handle': { get: () => handle, enumerable: true }, 'dispatchAs': { get: () => dispatchAs, enumerable: true }, 'actions': { get: () => actions, enumerable: true }, 'allActions': { get: () => allActions, enumerable: true } });
  const {
    contracts, registry, routes, ids, clock, logger,
    policy, guards = {}, audit, events, files, relatedSources,
    resolveActor, resolveTenant, observe, afterAction,
    basePath = 'api',
  } = options;
  if (!Array.isArray(contracts) || contracts.length === 0) throw new CompositionError('CRUD_CONTRACTS_REQUIRED', '至少提供一个资源契约');
  if (!registry || typeof registry.sourceOf !== 'function') throw new CompositionError('CRUD_REGISTRY_REQUIRED', '需要 StoreRegistry');
  if (!routes || typeof routes.require !== 'function') throw new CompositionError('CRUD_ROUTES_REQUIRED', '需要 defineRoutes 产物');
  if (!ids || typeof ids.newId !== 'function') throw new CompositionError('CRUD_IDS_REQUIRED', '需要 ids 端口');
  if (!policy || typeof policy.can !== 'function' || typeof policy.scope !== 'function') {
    throw new CompositionError('CRUD_POLICY_REQUIRED', '需要 policy {can, scope}');
  }
  if (typeof resolveActor !== 'function') throw new CompositionError('CRUD_ACTOR_REQUIRED', '需要 resolveActor(req)');
  if (events !== undefined && events !== null && typeof events !== 'function' && typeof events.emit !== 'function') {
    throw new CompositionError('CRUD_EVENTS_INVALID', 'events 必须是函数或带 emit 方法的对象');
  }
  if (files !== undefined && files !== null && (typeof files !== 'object' || typeof files.exists !== 'function')) {
    throw new CompositionError('CRUD_FILES_INVALID', 'files 必须是带 exists(key) 方法的对象');
  }
  if (observe !== undefined && typeof observe !== 'function') throw new CompositionError('CRUD_OBSERVE_INVALID', 'observe 必须是函数');
  if (afterAction !== undefined && typeof afterAction !== 'function') throw new CompositionError('CRUD_AFTER_ACTION_INVALID', 'afterAction 必须是函数');
  if (relatedSources !== undefined && relatedSources !== null && typeof relatedSources !== 'object') {
    throw new CompositionError('CRUD_RELATED_SOURCES_INVALID', 'relatedSources 必须是 {资源名: 源条目} 对象');
  }

  const sourceResolver = createSourceResolver({ registry, routes });
  const byName = new Map();
  for (const contract of contracts) {
    if (!contract || typeof contract.name !== 'string' || !contract.name) throw new CompositionError('CRUD_CONTRACT_INVALID', '契约缺少 name');
    if (byName.has(contract.name)) throw new CompositionError('CRUD_CONTRACT_DUPLICATE', `资源契约重复：${contract.name}`);
    byName.set(contract.name, contract);
  }

  function scopedSourceFor(...args) { return scopedSourceForImpl(__ctx, ...args); }

  function relatedSourcesFor(...args) { return relatedSourcesForImpl(__ctx, ...args); }

  const cache = new Map();
  function moduleFor(...args) { return moduleForImpl(__ctx, ...args); }

  function matchContract(...args) { return matchContractImpl(__ctx, ...args); }

  const metrics = { total: 0, byStatus: {}, byAction: {} };
  function recordMetric(...args) { return recordMetricImpl(__ctx, ...args); }

  function runAfterAction(...args) { return runAfterActionImpl(__ctx, ...args); }

  function handle(...args) { return handleImpl(__ctx, ...args); }

  /**
   * 受控内部动作入口（AI 工具/事件消费者等）：不经过 HTTP 头，但仍走同一协议、权限、数据范围与租户边界。
   * @returns {Promise<{status:number, body:any}>} ApiResult
   */
  function dispatchAs(...args) { return dispatchAsImpl(__ctx, ...args); }

  function actions(...args) { return actionsImpl(__ctx, ...args); }

  function allActions(...args) { return allActionsImpl(__ctx, ...args); }

  return Object.freeze({
    handle,
    dispatchAs,
    actions,
    allActions,
    contracts: () => [...byName.keys()],
    clearCache: () => cache.clear(),
    metrics: () => structuredClone(metrics),
  });
}
