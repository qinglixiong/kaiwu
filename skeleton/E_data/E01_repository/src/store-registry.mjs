/**
 * StoreRegistry（E01 仓储层）：命名多源注册表。
 * 每个 store 有唯一名、封闭 kind 枚举、engine 名、capabilities 声明；值可以是 DataSource 端口实现或专用端口（cache/object/...）。
 * 注册即校验；重复名/非法 kind/非法能力声明当场拒绝，不给后续路由留脏数据。
 */
export const STORE_KINDS = Object.freeze(['primary', 'cache', 'search', 'event', 'object', 'archive', 'replica']);

const NAME_RE = /^[a-zA-Z][a-zA-Z0-9_-]*$/;
const COLLECTION_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function normalizeDescriptor(descriptor) {
  if (!descriptor || typeof descriptor !== 'object') throw new Error('store 描述符必须是对象');
  const { name, kind, engine } = descriptor;
  if (typeof name !== 'string' || !NAME_RE.test(name)) throw new Error(`store 名不合法：${String(name)}`);
  if (!STORE_KINDS.includes(kind)) throw new Error(`store kind 不合法：${String(kind)}（允许 ${STORE_KINDS.join('/')}）`);
  if (typeof engine !== 'string' || !engine.trim()) throw new Error(`store ${name} 缺 engine`);
  const capabilities = descriptor.capabilities ?? [];
  if (!Array.isArray(capabilities) || capabilities.some((c) => typeof c !== 'string' || !c.trim())) {
    throw new Error(`store ${name} 的 capabilities 必须是非空字符串数组`);
  }
  return Object.freeze({
    name,
    kind,
    engine: engine.trim(),
    capabilities: Object.freeze([...new Set(capabilities)]),
  });
}

export function createStoreRegistry() {
  const records = new Map();

  const api = {
    /** 低层注册：任意专用端口实现（由装配/服务层按端口自查形状）。 */
    register(descriptor, impl) {
      const normalized = normalizeDescriptor(descriptor);
      if (records.has(normalized.name)) throw new Error(`store 重复注册：${normalized.name}`);
      if (impl == null) throw new Error(`store ${normalized.name} 缺实现`);
      records.set(normalized.name, Object.freeze({ descriptor: normalized, impl }));
      return api;
    },

    /**
     * 注册数据 store：sources 可为 (collection)=>DataSource、Record<collection,DataSource>、Map、或单个 DataSource；
     * extra.sqlStore 供 E08 迁移使用；extra.port 供专用端口（如 cache）读取。
     */
    registerDataStore(descriptor, sources, extra = {}) {
      let sourceFn;
      if (typeof sources === 'function') sourceFn = sources;
      else if (sources instanceof Map) sourceFn = (collection) => sources.get(collection);
      else if (sources && typeof sources.get === 'function' && typeof sources.list === 'function' && typeof sources.save === 'function') {
        sourceFn = () => sources;
      } else if (sources && typeof sources === 'object') sourceFn = (collection) => sources[collection];
      else throw new Error(`store ${descriptor?.name} 的 sources 不合法`);
      const impl = Object.freeze({
        source(collection) {
          if (typeof collection !== 'string' || !COLLECTION_RE.test(collection)) {
            throw new Error(`集合名不合法：${String(collection)}`);
          }
          const ds = sourceFn(collection);
          if (!ds) throw new Error(`store ${descriptor.name} 没有集合 ${collection} 的数据源`);
          return ds;
        },
        sqlStore: extra.sqlStore,
        port: extra.port,
      });
      return api.register(descriptor, impl);
    },

    /** 注册专用端口（cache/object/search/event/...）。 */
    registerPort(descriptor, impl) {
      if (impl == null) throw new Error(`store ${descriptor?.name} 缺实现`);
      return api.register(descriptor, Object.freeze({ port: impl, source: undefined, sqlStore: undefined }));
    },

    descriptor(name) {
      const record = records.get(name);
      if (!record) throw new Error(`store 未注册：${name}`);
      return record.descriptor;
    },

    impl(name) {
      const record = records.get(name);
      if (!record) throw new Error(`store 未注册：${name}`);
      return record.impl;
    },

    has(name) {
      return records.has(name);
    },

    names() {
      return Object.freeze([...records.keys()]);
    },

    descriptors() {
      return Object.freeze([...records.values()].map((record) => record.descriptor));
    },

    capabilities(name) {
      return api.descriptor(name).capabilities;
    },

    hasCapability(name, capability) {
      return api.descriptor(name).capabilities.includes(capability);
    },

    /** 取某 store 某集合的 DataSource；不是数据源/没有该集合都显式报错。 */
    source(name, collection) {
      const impl = api.impl(name);
      if (typeof impl.source !== 'function') throw new Error(`store ${name} 不是数据源（缺 source 端口）`);
      return impl.source(collection);
    },

    sqlStore(name) {
      const impl = api.impl(name);
      if (!impl.sqlStore) throw new Error(`store ${name} 未注册 sqlStore（无法执行迁移）`);
      return impl.sqlStore;
    },

    port(name) {
      const impl = api.impl(name);
      if (impl.port == null) throw new Error(`store ${name} 未注册 port 实现`);
      return impl.port;
    },
  };

  return api;
}

export function registerDataStore(registry, descriptor, sources, extra) {
  return registry.registerDataStore(descriptor, sources, extra);
}