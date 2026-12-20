/**
 * 仓储与多源解析（E01 仓储层）：
 *  - createSourceResolver：实现 AssemblyContext.source(collection, hint?) 形状（按路由表选 store，支持读写分离/租户隔离）；
 *  - createRepository / createRepositories：按聚合/集合绑 store 的 Repository（实现 DataSource 端口）；
 *  - SplitDataSource：读写分离（读走 readStore，写走 writeStore；事务内读写都用写源以读到自己的写）；
 *  - 租户隔离包装：tenantKey 强制盖章/过滤，跨租户访问抛 TenantIsolationError。
 * 业务只认仓储/DataSource；换 store 只改注册表与路由表，不改业务代码。
 */
import {
  aggregateSource,
  groupedQuerySource,
  queryKeysSource,
  querySource,
} from '../../E02_orm/src/query-model.mjs';

export class TenantIsolationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TenantIsolationError';
    this.status = 403;
  }
}

function sameTenant(a, b) {
  return String(a) === String(b);
}

function assertNoForeignTenantFilter(filters, tenantKey, tenantValue) {
  for (const f of filters ?? []) {
    if (f.field === tenantKey && !(f.op === 'eq' && sameTenant(f.value, tenantValue))) {
      throw new TenantIsolationError(`跨租户访问被拒绝：${tenantKey} 不匹配`);
    }
  }
}

function withTenantFilter(spec, tenantKey, tenantValue) {
  const filters = [...(spec.filters ?? [])];
  assertNoForeignTenantFilter(filters, tenantKey, tenantValue);
  filters.push({ field: tenantKey, op: 'eq', value: tenantValue });
  return { ...spec, filters };
}

/** 租户隔离包装：把 base 的所有读写约束到 tenantKey === tenantValue。 */
export function tenantSource(base, tenantKey, tenantValue) {
  if (tenantValue === undefined || tenantValue === null || tenantValue === '') {
    throw new Error(`租户路由 ${tenantKey} 缺少租户值`);
  }
  if (Array.isArray(base.fields) && !base.fields.includes(tenantKey)) {
    throw new Error(`租户路由字段 ${tenantKey} 不在集合 fields 白名单内（${base.fields.join(',')}）`);
  }
  const wrapper = {
    get fields() { return base.fields; },

    async get(id) {
      const row = await base.get(id);
      if (!row) return null;
      if (!sameTenant(row[tenantKey], tenantValue)) throw new TenantIsolationError(`跨租户访问被拒绝：${tenantKey}`);
      return row;
    },

    async list(query = {}) {
      const where = { ...(query.where ?? {}) };
      if (Object.prototype.hasOwnProperty.call(where, tenantKey)) {
        if (!sameTenant(where[tenantKey], tenantValue)) throw new TenantIsolationError(`跨租户访问被拒绝：${tenantKey}`);
      }
      where[tenantKey] = tenantValue;
      return base.list({ ...query, where });
    },

    async save(entity, options) {
      if (entity[tenantKey] !== undefined && entity[tenantKey] !== null && !sameTenant(entity[tenantKey], tenantValue)) {
        throw new TenantIsolationError(`跨租户写入被拒绝：${tenantKey}`);
      }
      const toSave = { ...entity, [tenantKey]: tenantValue };
      await base.save(toSave, options);
      if (toSave.version !== undefined) entity.version = toSave.version;
    },

    async remove(id) {
      const row = await base.get(id);
      if (!row) return;
      if (!sameTenant(row[tenantKey], tenantValue)) throw new TenantIsolationError(`跨租户删除被拒绝：${tenantKey}`);
      await base.remove(id);
    },

    async select(spec = {}) {
      return querySource(base, withTenantFilter(spec, tenantKey, tenantValue));
    },

    async selectGrouped(spec) {
      return groupedQuerySource(base, withTenantFilter(spec, tenantKey, tenantValue));
    },

    async selectKeys(spec = {}) {
      return queryKeysSource(base, withTenantFilter(spec, tenantKey, tenantValue));
    },

    async aggregate(spec) {
      return aggregateSource(base, withTenantFilter(spec, tenantKey, tenantValue));
    },
  };
  if (base.transaction) {
    wrapper.transaction = (work) => base.transaction((txBase) => work(tenantSource(txBase, tenantKey, tenantValue)));
  }
  return wrapper;
}

/** 读写分离 DataSource：读走 readSource，写走 writeSource。 */
export function createSplitDataSource(readSource, writeSource) {
  if (readSource === writeSource) return readSource;
  const split = {
    get fields() { return readSource.fields; },
    get: (id) => readSource.get(id),
    list: (query) => readSource.list(query),
    save: (entity, options) => writeSource.save(entity, options),
    remove: (id) => writeSource.remove(id),
    select: (spec) => querySource(readSource, spec),
    selectGrouped: (spec) => groupedQuerySource(readSource, spec),
    selectKeys: (spec) => queryKeysSource(readSource, spec),
    aggregate: (spec) => aggregateSource(readSource, spec),
  };
  if (writeSource.transaction) {
    split.transaction = (work) => writeSource.transaction((txWrite) => work(createSplitDataSource(txWrite, txWrite)));
  }
  return split;
}

class AggregateRepository {
  constructor(source, names) {
    this.source = source;
    this.collectionName = names.collection ?? null;
    this.aggregateName = names.aggregate ?? null;
  }

  get fields() { return this.source.fields; }
  get(id) { return this.source.get(id); }
  list(query) { return this.source.list(query); }
  save(entity, options) { return this.source.save(entity, options); }
  remove(id) { return this.source.remove(id); }
  select(spec) { return querySource(this.source, spec); }
  selectGrouped(spec) { return groupedQuerySource(this.source, spec); }
  selectKeys(spec) { return queryKeysSource(this.source, spec); }
  aggregate(spec) { return aggregateSource(this.source, spec); }
}

function wrapRepository(source, names) {
  const repo = new AggregateRepository(source, names);
  if (source.transaction) {
    repo.transaction = (work) => source.transaction((txSource) => work(wrapRepository(txSource, names)));
  }
  return repo;
}

/** 按路由表为集合/聚合选 store；hint = { aggregate?, intent?: 'read'|'write', tenantKey? }。 */
export function createSourceResolver({ registry, routes }) {
  if (!registry || !routes) throw new Error('createSourceResolver 需要 registry 与 routes');
  return {
    source(collection, hint = {}) {
      const lookup = hint.aggregate != null ? { aggregate: hint.aggregate } : collection;
      const entry = routes.find(lookup);
      if (!entry) throw new Error(`未登记路由：${hint.aggregate ?? collection}`);
      const storeCollection = entry.collection ?? (hint.aggregate != null ? entry.aggregate : collection);
      const { readStore, writeStore } = routes.targets(entry);
      let base;
      if (hint.intent === 'read') {
        base = registry.source(readStore, storeCollection);
      } else if (hint.intent === 'write') {
        base = registry.source(writeStore, storeCollection);
      } else if (hint.intent === undefined || hint.intent === null || hint.intent === 'any') {
        if (readStore === writeStore) base = registry.source(readStore, storeCollection);
        else base = createSplitDataSource(registry.source(readStore, storeCollection), registry.source(writeStore, storeCollection));
      } else {
        throw new Error(`未知读写意图：${String(hint.intent)}（只允许 read/write）`);
      }
      if (entry.tenantKey) {
        if (hint.tenantKey === undefined || hint.tenantKey === null || hint.tenantKey === '') {
          throw new TenantIsolationError(`路由 ${entry.aggregate ?? entry.collection} 要求租户键 ${entry.tenantKey}`);
        }
        return tenantSource(base, entry.tenantKey, hint.tenantKey);
      }
      return base;
    },

    /** 取某 store 的专用端口（cache/object/...）；路由键必须存在且指向该 store 才允许，防止绕表直连。 */
    port(storeName, routeKey) {
      if (routeKey != null && !routes.find(routeKey)) throw new Error(`未登记路由：${routeKey}`);
      return registry.port(storeName);
    },
  };
}

/**
 * 按聚合/集合绑 store 的仓储工厂：返回实现 DataSource 端口的仓储对象。
 * @param {{ collection?: string, aggregate?: string, resolver: object, hint?: object }} options
 */
export function createRepository({ collection, aggregate, resolver, hint = {} }) {
  if (collection == null && aggregate == null) throw new Error('createRepository 需要 collection 或 aggregate');
  const key = collection ?? aggregate;
  const lookupHint = { ...hint };
  if (aggregate != null) lookupHint.aggregate = aggregate;
  const source = resolver.source(collection ?? aggregate, lookupHint);
  return wrapRepository(source, { collection: collection ?? null, aggregate: aggregate ?? null });
}

/** 按路由表批量提供仓储：repository(集合名或聚合名, hint?)。 */
export function createRepositories({ registry, routes }) {
  const resolver = createSourceResolver({ registry, routes });
  return {
    resolver,
    repository(name, hint = {}) {
      const entry = routes.find(name);
      if (!entry) throw new Error(`未登记路由：${name}`);
      const names = {
        collection: entry.collection ?? (entry.aggregate == null ? name : null),
        aggregate: entry.aggregate ?? null,
      };
      return wrapRepository(resolver.source(name, hint), names);
    },
  };
}