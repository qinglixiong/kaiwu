// A07 端侧存储层 · IndexedDB 数据源（实现 D08 DataSource 端口）
// 原生 IndexedDB，零第三方依赖；idbFactory 可注入（测试替身/多端适配），缺省取 globalThis.indexedDB。
// 不实现 transaction：IndexedDB 事务语义受浏览器限制，调用方判空，绝不假装原子（契约条款）。
import {
  assertWritableEntity,
  cloneRecord,
  createSerialQueue,
  listRecords,
  planVersionedSave,
} from './records.mjs';

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 请求失败'));
  });
}

function openDatabase(factory, dbName, storeName) {
  return new Promise((resolve, reject) => {
    const request = factory.open(dbName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 打开失败'));
    request.onblocked = () => reject(new Error('IndexedDB 打开被其他连接阻塞'));
  });
}

async function readAll(db, storeName) {
  const tx = db.transaction(storeName, 'readonly');
  const request = tx.objectStore(storeName).getAll();
  return (await requestResult(request)) ?? [];
}

async function readOne(db, storeName, id) {
  const tx = db.transaction(storeName, 'readonly');
  const request = tx.objectStore(storeName).get(id);
  const value = await requestResult(request);
  return value ?? null;
}

async function writeOne(db, storeName, entity) {
  const tx = db.transaction(storeName, 'readwrite');
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 事务失败'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 事务中止'));
  });
  tx.objectStore(storeName).put(entity);
  await done;
}

async function deleteOne(db, storeName, id) {
  const tx = db.transaction(storeName, 'readwrite');
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 事务失败'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 事务中止'));
  });
  tx.objectStore(storeName).delete(id);
  await done;
}

/** 打开库并灌入种子行（库内已存在的同 id 行不覆盖）。 */
function seedDatabase(dbPromise, storeName, rows) {
  return dbPromise.then(async (db) => {
    for (const row of rows) {
      const existing = await readOne(db, storeName, row.id);
      if (!existing) await writeOne(db, storeName, cloneRecord(row));
    }
    return db;
  });
}

/**
 * @param {{
 *   dbName?: string,
 *   store?: string,
 *   indexedDB?: object,
 *   rows?: object[],
 *   fields?: readonly string[],
 *   versioned?: boolean,
 * }} options
 * @returns {object} DataSource 端口实现
 */
export function createIndexedDbDataSource({
  dbName = 'kaiwu-local',
  store: storeName = 'rows',
  indexedDB: idbFactory,
  rows = [],
  fields,
  versioned = false,
} = {}) {
  const factory = idbFactory ?? globalThis.indexedDB;
  if (!factory || typeof factory.open !== 'function') {
    throw new Error('当前环境没有 IndexedDB；请注入 indexedDB 替身或在浏览器中使用');
  }
  const serial = createSerialQueue();
  const dbPromise = seedDatabase(openDatabase(factory, dbName, storeName), storeName, rows);

  const source = {
    ...(fields ? { fields: Object.freeze([...fields]) } : {}),

    async get(id) {
      const db = await dbPromise;
      return readOne(db, storeName, id);
    },

    async list(query) {
      const db = await dbPromise;
      return listRecords(await readAll(db, storeName), query);
    },

    save(entity, options = {}) {
      assertWritableEntity(entity);
      return serial(async () => {
        const db = await dbPromise;
        const existing = await readOne(db, storeName, entity.id);
        const nextVersion = planVersionedSave(existing, entity, options, versioned);
        const next = cloneRecord(entity);
        if (nextVersion !== undefined) next.version = nextVersion;
        await writeOne(db, storeName, next);
      });
    },

    remove(id) {
      return serial(async () => {
        const db = await dbPromise;
        await deleteOne(db, storeName, id);
      });
    },

    async close() {
      const db = await dbPromise;
      if (typeof db.close === 'function') db.close();
    },
  };

  return Object.freeze(source);
}
