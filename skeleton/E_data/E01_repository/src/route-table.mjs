/**
 * 路由表（E01 仓储层 · 多源契约唯一路由源）：
 * 行形状 { collection|aggregate → storeName; readStore?; writeStore?; tenantKey? }。
 * byCollection / byAggregate / forStore / usedStores 全部由这一份行投影生成，禁止手写第二份映射。
 * 构建时校验：重复键、悬空 store、非法形参名、未知字段，一次报错；产物冻结不可就地篡改。
 */
const ROW_KEYS = new Set(['collection', 'aggregate', 'storeName', 'readStore', 'writeStore', 'tenantKey']);
const STORE_COLLECTION_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const AGGREGATE_RE = /^[a-zA-Z_][a-zA-Z0-9_.-]*$/;
const TENANT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function requireStore(registry, name, context) {
  if (typeof name !== 'string' || !name) throw new Error(`${context} 缺 store 名`);
  if (registry && !registry.has(name)) throw new Error(`${context} 指向未注册 store：${name}`);
  return name;
}

/**
 * @param {Array<object>} rows
 * @param {{ registry?: object, relations?: Array<{from: string, to: string, name?: string, directed?: boolean}> }} [options]
 */
export function createRouteTable(rows, options = {}) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('路由表至少需要一行');
  const { registry, relations: relationRows = [] } = options;

  const entries = [];
  const byCollection = new Map();
  const byAggregate = new Map();
  const used = new Set();

  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') throw new Error('路由行必须是对象');
    for (const key of Object.keys(raw)) {
      if (!ROW_KEYS.has(key)) throw new Error(`路由行含未知字段：${key}`);
    }
    const { collection, aggregate, storeName, readStore, writeStore, tenantKey } = raw;
    if (collection == null && aggregate == null) throw new Error('路由行必须声明 collection 或 aggregate 之一');
    if (collection != null && (typeof collection !== 'string' || !STORE_COLLECTION_RE.test(collection))) {
      throw new Error(`路由集合名不合法：${String(collection)}`);
    }
    if (aggregate != null && (typeof aggregate !== 'string' || !AGGREGATE_RE.test(aggregate))) {
      throw new Error(`路由聚合名不合法：${String(aggregate)}`);
    }
    const keyLabel = aggregate != null ? `aggregate:${aggregate}` : `collection:${collection}`;
    requireStore(registry, storeName, `路由 ${keyLabel}`);
    if (readStore != null) requireStore(registry, readStore, `路由 ${keyLabel} readStore`);
    if (writeStore != null) requireStore(registry, writeStore, `路由 ${keyLabel} writeStore`);
    if (tenantKey != null && (typeof tenantKey !== 'string' || !TENANT_RE.test(tenantKey))) {
      throw new Error(`路由 ${keyLabel} 的 tenantKey 不合法：${String(tenantKey)}`);
    }
    const entry = Object.freeze({
      collection: collection ?? null,
      aggregate: aggregate ?? null,
      storeName,
      readStore: readStore ?? null,
      writeStore: writeStore ?? null,
      tenantKey: tenantKey ?? null,
    });
    if (collection != null) {
      if (byCollection.has(collection)) throw new Error(`路由重复：集合 ${collection} 已绑定 store ${byCollection.get(collection).storeName}`);
      byCollection.set(collection, entry);
    }
    if (aggregate != null) {
      if (byAggregate.has(aggregate)) throw new Error(`路由重复：聚合 ${aggregate} 已绑定 store ${byAggregate.get(aggregate).storeName}`);
      byAggregate.set(aggregate, entry);
    }
    used.add(storeName);
    if (readStore) used.add(readStore);
    if (writeStore) used.add(writeStore);
    entries.push(entry);
  }

  const relations = Object.freeze(relationRows.map((rel) => {
    if (!rel || typeof rel !== 'object') throw new Error('relations 条目必须是对象');
    requireStore(registry, rel.from, 'relations.from');
    requireStore(registry, rel.to, 'relations.to');
    if (rel.name != null && typeof rel.name !== 'string') throw new Error('relations.name 必须是字符串');
    return Object.freeze({ from: rel.from, to: rel.to, name: rel.name ?? null, directed: rel.directed === true });
  }));

  const frozenEntries = Object.freeze(entries.slice());

  const table = {
    get entries() { return frozenEntries; },
    get byCollection() { return new Map(byCollection); },
    get byAggregate() { return new Map(byAggregate); },
    get relations() { return relations; },

    entryForCollection(name) { return byCollection.get(name) ?? null; },
    entryForAggregate(name) { return byAggregate.get(name) ?? null; },

    /** 字符串按键查（集合优先；若同名集合/聚合指向不同条目则报歧义）；对象按明确字段查。 */
    find(lookup) {
      if (typeof lookup === 'string') {
        const byC = byCollection.get(lookup) ?? null;
        const byA = byAggregate.get(lookup) ?? null;
        if (byC && byA && byC !== byA) throw new Error(`路由歧义：${lookup} 同时是集合与聚合且指向不同条目`);
        return byC ?? byA;
      }
      if (lookup && typeof lookup === 'object') {
        if (lookup.aggregate != null) return byAggregate.get(lookup.aggregate) ?? null;
        if (lookup.collection != null) return byCollection.get(lookup.collection) ?? null;
      }
      return null;
    },

    /** 读写目标投影（单源即 readStore=writeStore=storeName）。 */
    targets(entry) {
      return Object.freeze({
        readStore: entry.readStore ?? entry.storeName,
        writeStore: entry.writeStore ?? entry.storeName,
      });
    },

    targetFor(entry, intent) {
      if (intent === 'read') return entry.readStore ?? entry.storeName;
      if (intent === 'write') return entry.writeStore ?? entry.storeName;
      throw new Error(`未知读写意图：${String(intent)}（只允许 read/write）`);
    },

    forStore(storeName) {
      return Object.freeze(entries.filter((e) => e.storeName === storeName || e.readStore === storeName || e.writeStore === storeName));
    },

    usedStores() {
      return Object.freeze([...used].sort());
    },

    /** Django allow_relation 式：同 store 默认允许；跨 store 仅显式声明才允许（默认无向）。 */
    allowRelation(fromStore, toStore, relationName) {
      if (fromStore === toStore) return true;
      return relations.some((rel) => {
        if (relationName != null && rel.name !== relationName) return false;
        if (rel.from === fromStore && rel.to === toStore) return true;
        return !rel.directed && rel.from === toStore && rel.to === fromStore;
      });
    },
  };

  return Object.freeze(table);
}

/** 解析路由目标 store：intent 缺省返回读写投影；指定 read/write 返回单个 store 名。 */
export function resolveRoute(entry, intent) {
  if (intent === undefined || intent === null || intent === 'any') {
    return {
      readStore: entry.readStore ?? entry.storeName,
      writeStore: entry.writeStore ?? entry.storeName,
    };
  }
  if (intent === 'read') return entry.readStore ?? entry.storeName;
  if (intent === 'write') return entry.writeStore ?? entry.storeName;
  throw new Error(`未知读写意图：${String(intent)}（只允许 read/write）`);
}