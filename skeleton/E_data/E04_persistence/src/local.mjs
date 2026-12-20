/**
 * local 数据源（E04 · local）：浏览器原生 IndexedDB 薄适配（零第三方依赖），纯静态/离线部署用。
 * 后端可注入（测试用内存假件）；只在浏览器调用 createIndexedDbBackend 时需要 indexedDB。
 * 数据留在用户浏览器内，不上传；不支持跨设备同步（需要共享用 remote / kv / SQL 系）。
 */
import { ConflictError, initialVersion, nextVersion } from '../../E02_orm/src/consistency.mjs';
import {
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runListInMemory,
  runQueryInMemory,
} from '../../E02_orm/src/query-model.mjs';

const clone = (value) => (typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)));

function requestToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** 浏览器原生 IndexedDB 后端：{ get(id), getAll(), put(entity), delete(id) }。 */
export function createIndexedDbBackend({ dbName, store }) {
  const idb = globalThis.indexedDB;
  if (!idb) throw new Error('当前环境没有 indexedDB（local 适配器只在浏览器运行）');
  let dbPromise = null;
  const open = () => {
    dbPromise ??= new Promise((resolve, reject) => {
      const req = idb.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  };
  return {
    async get(id) {
      const db = await open();
      const value = await requestToPromise(db.transaction(store, 'readonly').objectStore(store).get(id));
      return value ?? null;
    },
    async getAll() {
      const db = await open();
      const tx = db.transaction(store, 'readonly').objectStore(store);
      if (typeof tx.getAll === 'function') return (await requestToPromise(tx.getAll())) ?? [];
      const out = [];
      await new Promise((resolve, reject) => {
        const cursorReq = tx.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return resolve();
          out.push(cursor.value);
          cursor.continue();
        };
        cursorReq.onerror = () => reject(cursorReq.error);
      });
      return out;
    },
    async put(entity) {
      const db = await open();
      await requestToPromise(db.transaction(store, 'readwrite').objectStore(store).put(entity));
    },
    async delete(id) {
      const db = await open();
      await requestToPromise(db.transaction(store, 'readwrite').objectStore(store).delete(id));
    },
  };
}

export class LocalDataSource {
  /**
   * @param {{ backend?: object, dbName?: string, store?: string, versioned?: boolean, fields?: readonly string[] }} deps
   */
  constructor(deps = {}) {
    this.backend = deps.backend ?? createIndexedDbBackend({ dbName: deps.dbName, store: deps.store });
    this.versioned = deps.versioned === true;
    if (deps.fields) this.fields = Object.freeze([...deps.fields]);
  }

  async _loadAll() {
    const rows = await this.backend.getAll();
    return rows.map(clone);
  }

  async get(id) {
    const row = await this.backend.get(id);
    return row == null ? null : clone(row);
  }

  async list(query = {}) {
    const page = runListInMemory(await this._loadAll(), query, { fields: this.fields });
    return page.nextCursor !== undefined ? page : { rows: page.rows };
  }

  async select(spec = {}) {
    return runQueryInMemory(await this._loadAll(), spec, { fields: this.fields });
  }

  async selectGrouped(spec) {
    return runGroupedQueryInMemory(await this._loadAll(), spec, { fields: this.fields });
  }

  async selectKeys(spec = {}) {
    return runKeyQueryInMemory(await this._loadAll(), spec, { fields: this.fields });
  }

  async aggregate(spec) {
    return runAggregateInMemory(await this._loadAll(), spec, { fields: this.fields });
  }

  async save(entity, options = {}) {
    let stored = clone(entity);
    if (this.versioned) {
      const existing = await this.backend.get(entity.id);
      const current = existing ? (Number.isFinite(existing.version) ? Math.trunc(existing.version) : initialVersion()) : null;
      if (options?.expectVersion !== undefined && existing && current !== options.expectVersion) {
        throw new ConflictError(
          `记录已被其他写入更新（期望版本 ${options.expectVersion}，当前 ${current}），请重读后再改`,
          options.expectVersion,
          current,
        );
      }
      stored.version = existing ? nextVersion(current) : initialVersion();
      entity.version = stored.version;
    }
    await this.backend.put(stored);
  }

  async remove(id) {
    await this.backend.delete(id);
  }
}

export function createLocalDataSource(deps) {
  return new LocalDataSource(deps);
}