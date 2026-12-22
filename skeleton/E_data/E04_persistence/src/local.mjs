/**
 * E04 持久化引擎层 · 本地适配器（浏览器原生 IndexedDB，零 Dexie）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E04_持久化引擎层层内结构标准.md
 * 迁移源：foundation/backends/local/data.ts（旧版依赖 Dexie；新标准改为原生 IndexedDB API，测试注入伪造 indexedDB）
 *
 * 能力：CRUD、list、版本比较写（表声明 version 列时；同实例写入串行化避免读改写竞争）、
 * select/selectGrouped/selectKeys/aggregate（内存等价求值，engine='memory'）。
 * 不实现 transaction（IndexedDB 事务语义受浏览器限制，调用方判空，绝不假装原子）。
 */
import { runAggregateInMemory, runGroupedQueryInMemory, runKeyQueryInMemory, runQueryInMemory } from '#d04';
import { hasVersionColumn } from '#e02';
import { fieldsOfTable, runList } from './list.mjs';
import { assertWritableEntity, planVersionedSave } from './versioning.mjs';

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 请求失败'));
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 事务失败'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 事务中止'));
  });
}

function openDatabase(factory, dbName, storeName) {
  return new Promise((resolve, reject) => {
    const request = factory.open(dbName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 打开失败'));
    request.onblocked = () => reject(new Error('IndexedDB 打开被其他连接阻塞'));
  });
}

/**
 * @param {{ dbName?: string, store?: string, indexedDB?: object, table?: object }} deps
 */
function createIndexedDbOps(factory, dbName, storeName) {
  const dbPromise = openDatabase(factory, dbName, storeName);
  async function readAll() {
    const db = await dbPromise;
    const tx = db.transaction(storeName, 'readonly');
    const request = tx.objectStore(storeName).getAll();
    return (await requestResult(request)) ?? [];
  }
  async function readOne(id) {
    const db = await dbPromise;
    const tx = db.transaction(storeName, 'readonly');
    const request = tx.objectStore(storeName).get(id);
    const value = await requestResult(request);
    return value ?? null;
  }
  async function writeOne(entity) {
    const db = await dbPromise;
    const tx = db.transaction(storeName, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(storeName).put(entity);
    await done;
  }
  async function deleteOne(id) {
    const db = await dbPromise;
    const tx = db.transaction(storeName, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(storeName).delete(id);
    await done;
  }
  async function close() {
    const db = await dbPromise;
    if (typeof db.close === 'function') db.close();
  }
  return { readAll, readOne, writeOne, deleteOne, close };
}

function createSerialQueue() {
  let chain = Promise.resolve();
  return (task) => {
    const run = chain.then(task, task);
    chain = run.then(() => undefined, () => undefined);
    return run;
  };
}

/**
 * @param {{ dbName?: string, store?: string, indexedDB?: object, table?: object }} deps
 */
export function createLocalDataSource({ dbName = 'kaiwu-local', store: storeName = 'rows', indexedDB: idbFactory, table } = {}) {
  const factory = idbFactory ?? globalThis.indexedDB;
  if (!factory || typeof factory.open !== 'function') {
    throw new Error('当前环境没有 IndexedDB；请注入 indexedDB 替身或在浏览器中使用');
  }
  const ops = createIndexedDbOps(factory, dbName, storeName);
  const versioned = table ? hasVersionColumn(table) : false;
  const fields = fieldsOfTable(table);
  const scope = fields ? { fields } : undefined;
  // 同实例写操作串行化：版本比较写是「读→判→写」，不能交错
  const serial = createSerialQueue();

  return Object.freeze({
    ...(fields ? { fields: Object.freeze(fields) } : {}),

    async get(id) {
      return ops.readOne(id);
    },

    async list(query) {
      return runList(await ops.readAll(), query);
    },

    save(entity, saveOptions = {}) {
      assertWritableEntity(entity);
      return serial(async () => {
        const copy = structuredClone(entity);
        if (versioned) {
          const existing = await ops.readOne(entity.id);
          const next = planVersionedSave(existing, saveOptions);
          copy.version = next;
          entity.version = next;
        }
        await ops.writeOne(copy);
      });
    },

    remove(id) {
      return serial(async () => {
        await ops.deleteOne(id);
      });
    },

    async select(spec = {}) {
      return runQueryInMemory(await ops.readAll(), spec, scope);
    },

    async selectGrouped(spec) {
      return runGroupedQueryInMemory(await ops.readAll(), spec, scope);
    },

    async selectKeys(spec = {}) {
      return runKeyQueryInMemory(await ops.readAll(), spec, scope);
    },

    async aggregate(spec) {
      return runAggregateInMemory(await ops.readAll(), spec, scope);
    },

    async close() {
      await ops.close();
    },
  });
}
