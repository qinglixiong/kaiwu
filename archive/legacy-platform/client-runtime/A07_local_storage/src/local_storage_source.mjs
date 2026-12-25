// A07 端侧存储层 · localStorage 数据源（实现 D08 DataSource 端口）
// 适用：浏览器可用 localStorage 时的偏好/缓存/离线数据本地持久化；零第三方依赖。
// 接缝：storage 可注入（测试替身/多端适配）；未注入且环境无 localStorage 直接报错，不做隐式回退。
import {
  assertWritableEntity,
  cloneRecord,
  createSerialQueue,
  listRecords,
  planVersionedSave,
} from './records.mjs';

function readStored(storage, namespace) {
  const raw = storage.getItem(namespace);
  if (raw == null || raw === '') return new Map();
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return new Map(); }
  if (!parsed || typeof parsed !== 'object') return new Map();
  return new Map(Object.entries(parsed));
}

/**
 * @param {{
 *   storage?: { getItem(key:string):string|null, setItem(key:string,value:string):void, removeItem(key:string):void },
 *   namespace?: string,
 *   rows?: object[],
 *   fields?: readonly string[],
 *   versioned?: boolean,
 * }} options
 * @returns {object} DataSource 端口实现
 */
export function createLocalStorageDataSource({
  storage,
  namespace = 'kaiwu-local',
  rows = [],
  fields,
  versioned = false,
} = {}) {
  const backend = storage ?? globalThis.localStorage;
  if (!backend || typeof backend.getItem !== 'function') {
    throw new Error('当前环境没有 localStorage；请注入 storage 替身或在浏览器中使用');
  }

  const records = readStored(backend, namespace);
  for (const row of rows) {
    if (!records.has(row.id)) records.set(row.id, cloneRecord(row));
  }
  const serial = createSerialQueue();

  function persist() {
    const serialized = Object.fromEntries([...records.entries()].map(([k, v]) => [k, cloneRecord(v)]));
    backend.setItem(namespace, JSON.stringify(serialized));
  }

  return Object.freeze({
    ...(fields ? { fields: Object.freeze([...fields]) } : {}),

    async get(id) {
      const hit = records.get(id);
      return hit ? cloneRecord(hit) : null;
    },

    async list(query) {
      return listRecords([...records.values()], query);
    },

    save(entity, options = {}) {
      assertWritableEntity(entity);
      return serial(async () => {
        const existing = records.get(entity.id);
        const nextVersion = planVersionedSave(existing, entity, options, versioned);
        const next = cloneRecord(entity);
        if (nextVersion !== undefined) next.version = nextVersion;
        records.set(entity.id, next);
        persist();
      });
    },

    remove(id) {
      return serial(async () => {
        records.delete(id);
        persist();
      });
    },
  });
}
