/**
 * C05 装配根 · 多源 store 注册表与路由表（只接线 / 只选择，不含业务规则）
 *
 * 契约锚：contracts/D08_port/contracts/multi-source.md
 *  - StoreRegistry：命名 store 集合，项目声明启用哪些；StoreDescriptor = { name, kind, engine, capabilities }；
 *  - 路由表（单一事实源）：{ collection|aggregate → storeName; readStore?; writeStore?; tenantKey? }，
 *    本文件把声明表校验后编译为只读投影，不手写副本；
 *  - 读写可分离（readStore / writeStore）；hint 含读写意图（intent: 'read' | 'write'）与租户（tenant）；
 *  - 多租户：路由含 tenantKey 时按租户隔离，缺租户或跨租户访问一律拒绝；
 *  - 跨库约束：allow_relation 式（跨 store 关系默认禁止，显式声明才许）；allow_migrate 式（迁移按写 store 路由）。
 *  - 可选能力判空：只在源上确实存在可选查询能力时才透出，业务调用方判空（不假装下推）。
 */
import { CompositionError } from './errors.mjs';

export const STORE_KINDS = Object.freeze(['primary', 'cache', 'search', 'event', 'object', 'archive', 'replica']);

function isDataSourceLike(value) {
  return value !== null && typeof value === 'object'
    && typeof value.get === 'function'
    && typeof value.list === 'function'
    && typeof value.save === 'function'
    && typeof value.remove === 'function';
}

/** 建命名 store 注册表；store 名唯一、kind 受控、engine 必填，至少提供 DataSource 或一个专用端口。 */
export function createStoreRegistry(stores) {
  if (!Array.isArray(stores) || stores.length === 0) {
    throw new CompositionError('NO_STORES', 'StoreRegistry 至少需要一个已启用的 store');
  }
  const byName = new Map();
  for (const raw of stores) {
    if (!raw || typeof raw !== 'object') throw new CompositionError('STORE_INVALID', 'store 定义必须是对象');
    const { name, kind = 'primary', engine, capabilities = [], source, ports = {} } = raw;
    if (typeof name !== 'string' || !name.trim()) throw new CompositionError('STORE_NAME_INVALID', 'store 必须有非空 name');
    if (byName.has(name)) throw new CompositionError('STORE_DUPLICATE', `store 名重复：${name}`, { name });
    if (!STORE_KINDS.includes(kind)) throw new CompositionError('STORE_KIND_INVALID', `store ${name} 的 kind 不合法：${String(kind)}`, { kind, allowed: [...STORE_KINDS] });
    if (typeof engine !== 'string' || !engine.trim()) throw new CompositionError('STORE_ENGINE_INVALID', `store ${name} 必须有 engine 标识`);
    if (source !== undefined && !isDataSourceLike(source)) {
      throw new CompositionError('STORE_SOURCE_INVALID', `store ${name} 的 source 不符合 DataSource 端口（缺 get/list/save/remove）`);
    }
    if (ports === null || typeof ports !== 'object' || Array.isArray(ports)) {
      throw new CompositionError('STORE_PORTS_INVALID', `store ${name} 的 ports 必须是对象`);
    }
    const portKeys = Object.keys(ports).filter((k) => ports[k] !== undefined && ports[k] !== null);
    if (!source && portKeys.length === 0) {
      throw new CompositionError('STORE_EMPTY', `store ${name} 必须实现 DataSource 或至少一个专用端口`);
    }
    const caps = [...new Set([...(Array.isArray(capabilities) ? capabilities : []), ...(source ? ['dataSource'] : []), ...portKeys])];
    const descriptor = Object.freeze({ name, kind, engine, capabilities: Object.freeze(caps) });
    const frozenPorts = Object.freeze(Object.fromEntries(portKeys.map((k) => [k, ports[k]])));
    byName.set(name, Object.freeze({ descriptor, source, ports: frozenPorts }));
  }

  const names = Object.freeze([...byName.keys()]);
  const requireEntry = (name) => {
    const entry = byName.get(name);
    if (!entry) throw new CompositionError('STORE_NOT_FOUND', `未注册的 store：${String(name)}`, { store: name, known: [...names] });
    return entry;
  };

  return Object.freeze({
    names: () => [...names],
    has: (name) => byName.has(name),
    descriptors: () => names.map((n) => byName.get(n).descriptor),
    descriptorOf: (name) => requireEntry(name).descriptor,
    kindOf: (name) => requireEntry(name).descriptor.kind,
    engineOf: (name) => requireEntry(name).descriptor.engine,
    sourceOf: (name) => requireEntry(name).source,
    portOf: (name, capability) => requireEntry(name).ports[capability],
  });
}

/**
 * 编译路由表为只读投影（唯一源 = 传入声明表）。
 * 表格式：{ 集合名: { store, readStore?, writeStore?, tenantKey? } }，也接受字符串简写 'storeName'。
 */
export function defineRoutes(table, registry) {
  if (table === null || typeof table !== 'object' || Array.isArray(table)) {
    throw new CompositionError('ROUTES_INVALID', '路由表必须是 { 集合名: 规则 } 对象');
  }
  const compiled = new Map();
  for (const [collection, rawRule] of Object.entries(table)) {
    if (!collection.trim()) throw new CompositionError('ROUTE_KEY_INVALID', '路由表集合名不能为空');
    const rule = typeof rawRule === 'string' ? { store: rawRule } : rawRule;
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
      throw new CompositionError('ROUTE_RULE_INVALID', `集合 ${collection} 的路由规则必须是对象或 store 名字符串`);
    }
    const readStore = rule.readStore ?? rule.store;
    const writeStore = rule.writeStore ?? rule.store;
    if (typeof readStore !== 'string' || !readStore || typeof writeStore !== 'string' || !writeStore) {
      throw new CompositionError('ROUTE_STORE_MISSING', `集合 ${collection} 的路由必须给出 store（或同时给出 readStore 与 writeStore）`);
    }
    if (rule.tenantKey !== undefined && (typeof rule.tenantKey !== 'string' || !rule.tenantKey.trim())) {
      throw new CompositionError('ROUTE_TENANT_KEY_INVALID', `集合 ${collection} 的 tenantKey 必须是非空字符串`);
    }
    if (registry) {
      for (const storeName of new Set([readStore, writeStore])) {
        if (!registry.has(storeName)) {
          throw new CompositionError('ROUTE_STORE_UNKNOWN', `集合 ${collection} 路由到未注册 store：${storeName}`, { collection, store: storeName });
        }
      }
    }
    compiled.set(collection, Object.freeze({
      collection,
      store: rule.store ?? undefined,
      readStore,
      writeStore,
      tenantKey: rule.tenantKey ?? undefined,
    }));
  }
  const requireRule = (collection) => {
    const rule = compiled.get(collection);
    if (!rule) throw new CompositionError('ROUTE_NOT_FOUND', `集合未在路由表登记：${String(collection)}（路由表是唯一源，不做隐式回退）`, { collection, known: [...compiled.keys()] });
    return rule;
  };
  const names = Object.freeze([...compiled.keys()]);
  return Object.freeze({
    names: () => [...names],
    has: (collection) => compiled.has(collection),
    ruleOf: (collection) => compiled.get(collection),
    require: requireRule,
    readStoreOf: (collection) => requireRule(collection).readStore,
    writeStoreOf: (collection) => requireRule(collection).writeStore,
    tenantKeyOf: (collection) => requireRule(collection).tenantKey,
  });
}

/** 多租户隔离包装：缺租户已在外层拒绝；此处保证读/写/查询都带租户边界，跨租户显式拒绝。 */
function scopeToTenant(source, tenantKey, tenant) {
  if (Array.isArray(source.fields) && !source.fields.includes(tenantKey)) {
    throw new CompositionError('TENANT_KEY_NOT_QUERYABLE', `数据源的 fields 白名单未声明租户字段 ${tenantKey}`);
  }
  const forbidden = (id) => new CompositionError('TENANT_FORBIDDEN', `跨租户访问被拒绝（${tenantKey}=${String(tenant)}）`, { tenantKey, tenant, id });
  const withTenantQuery = (query) => ({
    ...(query ?? {}),
    where: { ...((query && query.where) || {}), [tenantKey]: tenant },
  });
  const withTenantSpec = (spec) => ({
    ...(spec ?? {}),
    filters: [{ field: tenantKey, op: 'eq', value: tenant }, ...((spec && spec.filters) || [])],
  });
  const scoped = {
    fields: source.fields,
    async get(id) {
      const row = await source.get(id);
      if (row == null) return null;
      if (row[tenantKey] !== tenant) throw forbidden(id);
      return row;
    },
    async list(query) {
      return source.list(withTenantQuery(query));
    },
    async save(entity, options) {
      if (entity == null || entity[tenantKey] !== tenant) throw forbidden(entity && entity.id);
      return source.save(entity, options);
    },
    async remove(id) {
      const row = await source.get(id);
      if (row != null && row[tenantKey] !== tenant) throw forbidden(id);
      return source.remove(id);
    },
  };
  if (typeof source.select === 'function') scoped.select = (spec) => source.select(withTenantSpec(spec));
  if (typeof source.selectGrouped === 'function') scoped.selectGrouped = (spec) => source.selectGrouped(withTenantSpec(spec));
  if (typeof source.selectKeys === 'function') scoped.selectKeys = (spec) => source.selectKeys(withTenantSpec(spec));
  if (typeof source.aggregate === 'function') scoped.aggregate = (spec) => source.aggregate(withTenantSpec(spec));
  if (typeof source.transaction === 'function') {
    scoped.transaction = (work) => source.transaction((tx) => work(scopeToTenant(tx, tenantKey, tenant)));
  }
  return scoped;
}

/**
 * 按路由表为集合选 store，返回 AssemblyContext.source(collection, hint) 的实现。
 * hint = { intent?: 'read' | 'write', tenant?: string }
 *  - 未给 intent 且读写同 store：直返该 store 数据源；
 *  - 未给 intent 且读写分离：返回分流门面（读方法走 readStore，写方法走 writeStore）；
 *  - 给了 intent：只取对应一侧。
 */
export function createSourceResolver({ registry, routes }) {
  if (!registry || typeof registry.sourceOf !== 'function') throw new CompositionError('REGISTRY_REQUIRED', 'createSourceResolver 需要 StoreRegistry');
  if (!routes || typeof routes.require !== 'function') throw new CompositionError('ROUTES_REQUIRED', 'createSourceResolver 需要编译后的路由表');

  const sourceFor = (storeName, tenantKey, tenant) => {
    const raw = registry.sourceOf(storeName);
    if (!isDataSourceLike(raw)) {
      throw new CompositionError('STORE_SOURCE_MISSING', `store ${storeName} 未实现 DataSource，不能按集合取数据源`);
    }
    return tenantKey ? scopeToTenant(raw, tenantKey, tenant) : raw;
  };

  const resolve = (collection, hint = {}) => {
    if (typeof collection !== 'string' || !collection.trim()) {
      throw new CompositionError('COLLECTION_INVALID', 'source(collection) 的集合名必须是非空字符串');
    }
    if (hint !== null && typeof hint !== 'object') throw new CompositionError('ROUTE_HINT_INVALID', '路由 hint 必须是对象');
    const intent = hint?.intent;
    if (intent !== undefined && intent !== 'read' && intent !== 'write') {
      throw new CompositionError('ROUTE_HINT_INVALID', `路由 hint.intent 只能是 read 或 write：${String(intent)}`);
    }
    const rule = routes.require(collection);
    let tenant;
    if (rule.tenantKey) {
      const raw = hint?.tenant;
      if (typeof raw !== 'string' || !raw.trim()) {
        throw new CompositionError('TENANT_REQUIRED', `集合 ${collection} 按租户隔离，必须通过 hint.tenant 指定租户`, { collection, tenantKey: rule.tenantKey });
      }
      tenant = raw;
    }
    const readName = rule.readStore ?? rule.store;
    const writeName = rule.writeStore ?? rule.store;

    if (intent === 'read') return sourceFor(readName, rule.tenantKey, tenant);
    if (intent === 'write') return sourceFor(writeName, rule.tenantKey, tenant);
    if (readName === writeName) return sourceFor(readName, rule.tenantKey, tenant);

    const readSrc = sourceFor(readName, rule.tenantKey, tenant);
    const writeSrc = sourceFor(writeName, rule.tenantKey, tenant);
    const split = {
      fields: readSrc.fields,
      get: (id) => readSrc.get(id),
      list: (query) => readSrc.list(query),
      save: (entity, options) => writeSrc.save(entity, options),
      remove: (id) => writeSrc.remove(id),
    };
    if (typeof readSrc.select === 'function') split.select = (spec) => readSrc.select(spec);
    if (typeof readSrc.selectGrouped === 'function') split.selectGrouped = (spec) => readSrc.selectGrouped(spec);
    if (typeof readSrc.selectKeys === 'function') split.selectKeys = (spec) => readSrc.selectKeys(spec);
    if (typeof readSrc.aggregate === 'function') split.aggregate = (spec) => readSrc.aggregate(spec);
    if (typeof writeSrc.transaction === 'function') split.transaction = (work) => writeSrc.transaction((tx) => work(tx));
    return split;
  };

  return Object.freeze(resolve);
}

/**
 * 跨库约束（allow_relation / allow_migrate 式）：
 *  - 跨 store 关系默认禁止，allowedRelations 里显式声明（成对，双向生效）才允许；
 *  - 迁移按路由表的写 store 路由（表结构归项目 schema 注册表，这里只给路由选择）。
 */
export function createCrossStorePolicy({ routes, allowedRelations = [] }) {
  if (!routes || typeof routes.require !== 'function') throw new CompositionError('ROUTES_REQUIRED', 'createCrossStorePolicy 需要编译后的路由表');
  const allowed = new Set();
  for (const pair of allowedRelations) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair[0] || !pair[1]) {
      throw new CompositionError('RELATION_PAIR_INVALID', 'allowedRelations 每项必须是 [storeA, storeB]');
    }
    allowed.add(`${pair[0]}→${pair[1]}`);
    allowed.add(`${pair[1]}→${pair[0]}`);
  }
  return Object.freeze({
    allowRelation: (fromStore, toStore) => fromStore === toStore || allowed.has(`${fromStore}→${toStore}`),
    migrateStoreOf: (collection) => {
      const rule = routes.require(collection);
      return rule.writeStore ?? rule.store;
    },
  });
}
