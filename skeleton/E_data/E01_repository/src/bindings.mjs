/**
 * E01 仓储层 · 按聚合绑 store（StoreRegistry＋路由表单一源投影）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E01_仓储层层内结构标准.md
 * 契约：D_domain/D08_port/contracts/multi-source.md（路由表单一事实源、读写分离、allow_migrate 路由基础）
 * 互通：store 注册表与已编译路由对象按「鸭子类型」消费 C05 createStoreRegistry / defineRoutes 的产物
 *       （sourceOf/has/names；require(aggregate) → { store, readStore, writeStore, tenantKey }），不复制其规则。
 */
import { RepositoryError, createRepository, createSplitRepository, isDataSourceLike } from './repository.mjs';

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const STORE_KINDS = Object.freeze(['primary', 'cache', 'search', 'event', 'object', 'archive', 'replica']);

/** 数据侧最小 StoreRegistry：store 名唯一、source 必须符合 DataSource 形状、kind 若给出则受控。 */
export function createStoreRegistry(stores) {
  if (!Array.isArray(stores) || stores.length === 0) {
    throw new RepositoryError('NO_STORES', 'StoreRegistry 至少需要一个已启用的 store');
  }
  const byName = new Map();
  for (const raw of stores) {
    if (!raw || typeof raw !== 'object') throw new RepositoryError('STORE_INVALID', 'store 定义必须是对象');
    const { name, kind = 'primary', engine = 'unknown', capabilities = [], source } = raw;
    if (typeof name !== 'string' || !name.trim()) throw new RepositoryError('STORE_NAME_INVALID', 'store 必须有非空 name');
    if (byName.has(name)) throw new RepositoryError('STORE_DUPLICATE', `store 名重复：${name}`, { name });
    if (!STORE_KINDS.includes(kind)) {
      throw new RepositoryError('STORE_KIND_INVALID', `store ${name} 的 kind 不合法：${String(kind)}`, { kind, allowed: [...STORE_KINDS] });
    }
    if (!isDataSourceLike(source)) {
      throw new RepositoryError('STORE_SOURCE_INVALID', `store ${name} 的 source 不符合 DataSource 端口（缺 get/list/save/remove）`, { name });
    }
    const caps = [...new Set([...(Array.isArray(capabilities) ? capabilities : []), ...(typeof source.transaction === 'function' ? ['transaction'] : []), ...(typeof source.select === 'function' ? ['pushdown'] : [])])];
    const descriptor = Object.freeze({ name, kind, engine, capabilities: Object.freeze(caps) });
    byName.set(name, Object.freeze({ descriptor, source }));
  }
  const names = Object.freeze([...byName.keys()]);
  const requireEntry = (name) => {
    const entry = byName.get(name);
    if (!entry) throw new RepositoryError('STORE_NOT_FOUND', `未注册的 store：${String(name)}`, { store: name, known: [...names] });
    return entry;
  };
  return Object.freeze({
    names: () => [...names],
    has: (name) => byName.has(name),
    descriptors: () => names.map((name) => byName.get(name).descriptor),
    descriptorOf: (name) => requireEntry(name).descriptor,
    kindOf: (name) => requireEntry(name).descriptor.kind,
    engineOf: (name) => requireEntry(name).descriptor.engine,
    sourceOf: (name) => requireEntry(name).source,
  });
}

/**
 * 编译路由表为只读投影（唯一源=传入声明表；声明一次、处处只读投影）。
 * 表格式：{ aggregate: 'storeName' | { store?, readStore?, writeStore?, tenantKey? } }
 */
export function defineRepositoryRoutes(table, registry) {
  if (table === null || typeof table !== 'object' || Array.isArray(table)) {
    throw new RepositoryError('ROUTES_INVALID', '路由表必须是 { 聚合名: 规则 } 对象');
  }
  const compiled = new Map();
  for (const [aggregate, rawRule] of Object.entries(table)) {
    if (typeof aggregate !== 'string' || !IDENT.test(aggregate)) {
      throw new RepositoryError('ROUTE_KEY_INVALID', `路由表聚合名不合法：${String(aggregate)}`);
    }
    const rule = typeof rawRule === 'string' ? { store: rawRule } : rawRule;
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
      throw new RepositoryError('ROUTE_RULE_INVALID', `聚合 ${aggregate} 的路由规则必须是 store 名字符串或对象`);
    }
    const readStore = rule.readStore ?? rule.store;
    const writeStore = rule.writeStore ?? rule.store;
    if (typeof readStore !== 'string' || !readStore.trim() || typeof writeStore !== 'string' || !writeStore.trim()) {
      throw new RepositoryError('ROUTE_STORE_MISSING', `聚合 ${aggregate} 的路由必须给出 store（或同时给出 readStore 与 writeStore）`);
    }
    if (rule.tenantKey !== undefined && (typeof rule.tenantKey !== 'string' || !rule.tenantKey.trim())) {
      throw new RepositoryError('ROUTE_TENANT_KEY_INVALID', `聚合 ${aggregate} 的 tenantKey 必须是非空字符串`);
    }
    if (registry) {
      if (typeof registry.has !== 'function') throw new RepositoryError('REGISTRY_INVALID', 'registry 需要 has(name) 方法');
      for (const storeName of new Set([readStore, writeStore])) {
        if (!registry.has(storeName)) {
          throw new RepositoryError('ROUTE_STORE_UNKNOWN', `聚合 ${aggregate} 路由到未注册 store：${storeName}`, { aggregate, store: storeName });
        }
      }
    }
    compiled.set(aggregate, Object.freeze({
      aggregate,
      store: rule.store ?? undefined,
      readStore,
      writeStore,
      tenantKey: rule.tenantKey ?? undefined,
    }));
  }
  const requireRule = (aggregate) => {
    const rule = compiled.get(aggregate);
    if (!rule) {
      throw new RepositoryError('REPOSITORY_NOT_BOUND', `聚合未在路由表登记：${String(aggregate)}（路由表是唯一源，不做隐式回退）`, { aggregate, known: [...compiled.keys()] });
    }
    return rule;
  };
  const names = Object.freeze([...compiled.keys()]);
  return Object.freeze({
    names: () => [...names],
    has: (aggregate) => compiled.has(aggregate),
    ruleOf: (aggregate) => compiled.get(aggregate),
    require: requireRule,
    readStoreOf: (aggregate) => requireRule(aggregate).readStore,
    writeStoreOf: (aggregate) => requireRule(aggregate).writeStore,
    tenantKeyOf: (aggregate) => requireRule(aggregate).tenantKey,
  });
}

function fieldsFromTable(table) {
  if (!table || !table.schema) return undefined;
  return ['id', ...table.schema.columns.map((c) => c.field)];
}

/**
 * 按聚合绑定 store，返回仓储集合。
 * @param {{
 *   stores: Array<object> | { sourceOf: Function, has?: Function, names?: Function },
 *   routes: object | { require: Function, names?: Function },
 *   tables?: Record<string, object>,
 * }} params
 */
export function bindRepositories({ stores, routes, tables } = {}) {
  if (!stores) throw new RepositoryError('STORES_REQUIRED', 'bindRepositories 需要 stores（数组或注册表对象）');
  let registry;
  if (Array.isArray(stores)) registry = createStoreRegistry(stores);
  else if (typeof stores.sourceOf === 'function' && typeof stores.has === 'function') registry = stores;
  else throw new RepositoryError('REGISTRY_INVALID', 'stores 必须是 store 定义数组，或具备 sourceOf/has 的注册表对象');

  if (!routes || typeof routes !== 'object') throw new RepositoryError('ROUTES_REQUIRED', 'bindRepositories 需要 routes（声明表或已编译路由投影）');
  const compiled = typeof routes.require === 'function' && typeof routes.names === 'function'
    ? routes
    : defineRepositoryRoutes(routes, registry);

  const repos = new Map();
  for (const aggregate of compiled.names()) {
    const rule = compiled.require(aggregate);
    if (rule.tenantKey !== undefined && rule.tenantKey !== null) {
      throw new RepositoryError(
        'TENANT_ROUTE_REQUIRES_RESOLVER',
        `聚合 ${aggregate} 按租户（${rule.tenantKey}）隔离，须经 C05 createSourceResolver 带 hint.tenant 解析，E01 不直接绑定以免旁路租户隔离`,
        { aggregate, tenantKey: rule.tenantKey },
      );
    }
    const readName = rule.readStore ?? rule.store;
    const writeName = rule.writeStore ?? rule.store;
    for (const storeName of new Set([readName, writeName])) {
      if (!registry.has(storeName)) {
        throw new RepositoryError('STORE_NOT_FOUND', `聚合 ${aggregate} 路由到未注册 store：${String(storeName)}`, { aggregate, store: storeName });
      }
    }
    const readSource = registry.sourceOf(readName);
    const writeSource = readName === writeName ? readSource : registry.sourceOf(writeName);
    if (!isDataSourceLike(readSource) || !isDataSourceLike(writeSource)) {
      throw new RepositoryError('STORE_SOURCE_INVALID', `聚合 ${aggregate} 绑定的 store 未提供 DataSource 端口`, { aggregate, readName, writeName });
    }
    const tableFields = tables && tables[aggregate] ? fieldsFromTable(tables[aggregate]) : undefined;
    const fields = readSource.fields ?? writeSource.fields ?? tableFields;
    const repository = readName === writeName
      ? createRepository({ aggregate, source: readSource, fields })
      : createSplitRepository({ aggregate, readSource, writeSource, fields });
    repos.set(aggregate, repository);
  }

  const names = Object.freeze([...repos.keys()]);
  return Object.freeze({
    repositoryOf(aggregate) {
      const repository = repos.get(aggregate);
      if (!repository) {
        throw new RepositoryError('REPOSITORY_NOT_BOUND', `聚合未在路由表登记：${String(aggregate)}（不隐式回退默认 store）`, { aggregate, known: [...names] });
      }
      return repository;
    },
    aggregates: () => [...names],
    registry,
    routes: compiled,
  });
}
