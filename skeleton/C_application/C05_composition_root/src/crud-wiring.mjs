/**
 * C05 装配根 · 业务装配套接线（S26）。
 * 契约 → 路由表/StoreRegistry 选源 → C01 defineCrudModule → B07 createCrudProtocol。
 * 只做选择与接线，不写业务规则；租户由路由表 tenantKey + resolveTenant 控制，按租户缓存模块。
 */
import { defineCrudModule } from '#c01';
import { createCrudProtocol, actionsOf } from '#b07';
import { createSourceResolver } from './routing.mjs';
import { CompositionError } from './errors.mjs';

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
 * @param {(req: object) => (object|null|Promise<object|null>)} options.resolveActor 从请求解析操作者
 * @param {(req: object, context: {actor: object, contract: object}) => (string|undefined|Promise<string|undefined>)} [options.resolveTenant] 解析租户
 * @param {string} [options.basePath] action 前缀，默认 api
 */
export function createCrudApplication(options = {}) {
  const {
    contracts, registry, routes, ids, clock, logger,
    policy, guards = {}, audit, resolveActor, resolveTenant,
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

  const sourceResolver = createSourceResolver({ registry, routes });
  const byName = new Map();
  for (const contract of contracts) {
    if (!contract || typeof contract.name !== 'string' || !contract.name) throw new CompositionError('CRUD_CONTRACT_INVALID', '契约缺少 name');
    if (byName.has(contract.name)) throw new CompositionError('CRUD_CONTRACT_DUPLICATE', `资源契约重复：${contract.name}`);
    byName.set(contract.name, contract);
  }

  const cache = new Map();
  function moduleFor(contract, tenant) {
    const key = `${contract.name}\u0000${tenant ?? ''}`;
    if (cache.has(key)) return cache.get(key);
    const rule = routes.ruleOf(contract.collection);
    const rawSource = sourceResolver(contract.collection, tenant === undefined ? {} : { tenant });
    let source = rawSource;
    if (rule && rule.tenantKey) {
      // 租户字段由装配根落章：不让端侧伪造，也不要求每个资源把 tenantKey 暴露为可写字段。
      source = {
        ...rawSource,
        async save(entity, options) {
          return rawSource.save({ ...entity, [rule.tenantKey]: tenant }, options);
        },
      };
    }
    const module = defineCrudModule(contract, {
      source,
      ids,
      clock,
      logger,
      policy,
      guards,
      audit,
    });
    const protocol = createCrudProtocol({ contract, module, resolveActor, basePath: `${basePath.replace(/^\/+|\/+$/g, '')}/${contract.name}` });
    cache.set(key, { module, protocol });
    return cache.get(key);
  }

  function matchContract(action) {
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

  async function handle(request = {}) {
    const matched = matchContract(request.action);
    if (!matched) {
      return { status: 404, body: { error: '未知的资源动作', code: 'ACTION_UNKNOWN' } };
    }
    let actor;
    try { actor = await resolveActor(request); } catch { actor = null; }
    if (actor === null || actor === undefined) {
      return { status: 401, body: { error: '未登录或会话已失效', code: 'UNAUTHORIZED' } };
    }
    let tenant;
    if (typeof resolveTenant === 'function') {
      try { tenant = await resolveTenant(request, { actor, contract: matched.contract }); } catch {
        return { status: 403, body: { error: '无法确定租户上下文', code: 'TENANT_FORBIDDEN' } };
      }
      if (tenant !== undefined && tenant !== null && (typeof tenant !== 'string' || !tenant.trim())) {
        return { status: 400, body: { error: '租户标识不合法', code: 'TENANT_INVALID' } };
      }
    }
    try {
      const { protocol } = moduleFor(matched.contract, tenant);
      return await protocol.handle(request);
    } catch (error) {
      const code = error?.code;
      if (code === 'TENANT_FORBIDDEN' || code === 'TENANT_REQUIRED') {
        return { status: 403, body: { error: '租户隔离拒绝访问', code } };
      }
      if (code === 'TENANT_KEY_NOT_QUERYABLE' || code === 'COLLECTION_INVALID') {
        return { status: 400, body: { error: '租户上下文与数据源不匹配', code } };
      }
      const status = Number.isInteger(error?.status) ? error.status : 500;
      return {
        status,
        body: { error: status >= 500 ? '服务器内部错误' : (error?.message || '请求失败'), code: error?.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED') },
      };
    }
  }

  function actions() {
    return Object.freeze(Object.fromEntries([...byName.values()].map((contract) => [contract.name, actionsOf(contract)])));
  }

  return Object.freeze({
    handle,
    actions,
    contracts: () => [...byName.keys()],
    clearCache: () => cache.clear(),
  });
}