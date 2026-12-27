/**
 * 浏览器宿主存储适配器（Web Storage）。
 *
 * 与 file-store / sqlite-store 同一份 RecordStore 行为契约，差别只在宿主：
 * 浏览器没有目录，也不允许同步文件 IO，因此 `dir` 变成 key 前缀，
 * 每个集合存成 `<dir>/<collection>` 这一个 key 里的 JSON 数组。
 *
 * 选区理由：契约是同步 API，浏览器里唯一同步且能跨刷新持久化的就是 Web Storage。
 * 需要大容量或事务语义时换 IndexedDB 契约（异步 Port），不在本文档范围内。
 */
import type { RecordStore, StoreOptions, StoredRow, WebStorageLike } from '../contract.d.ts';

const SAFE_NAME = /^[a-z0-9][a-z0-9_-]*$/;

function assertCollection(collection: string): void {
  if (typeof collection !== 'string' || !SAFE_NAME.test(collection)) {
    throw new Error('非法集合名：' + String(collection) + '（只允许小写字母、数字、下划线、连字符）');
  }
}

function newId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  // 老浏览器兜底：不追求强唯一，只保证同一集合内不撞
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export interface WebStoreOptions extends Partial<StoreOptions> {
  /** 注入的 Web Storage（浏览器传 window.localStorage；测试传内存实现） */
  storage: WebStorageLike;
}

export function createWebStorageStore({ dir, storage, seed = {}, now = () => new Date().toISOString() }: WebStoreOptions): RecordStore {
  if (typeof dir !== 'string' || !dir) throw new Error('createWebStorageStore 需要 dir');
  if (!storage || typeof storage.getItem !== 'function') throw new Error('createWebStorageStore 需要 storage');
  const prefix: string = dir.replace(/\/+$/, '');
  const cache = new Map<string, StoredRow[]>();

  const keyOf = (collection: string): string => {
    assertCollection(collection);
    return prefix + '/' + collection;
  };

  function writeRows(key: string, rows: StoredRow[]): StoredRow[] {
    storage.setItem(key, JSON.stringify(rows));
    cache.set(key, rows);
    return rows;
  }

  function readRows(collection: string): StoredRow[] {
    const key = keyOf(collection);
    const cached = cache.get(key);
    if (cached) return cached;
    const raw = storage.getItem(key);
    if (raw !== null) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          cache.set(key, parsed as StoredRow[]);
          return parsed as StoredRow[];
        }
      } catch {
        // 损坏数据按空集合处理，与 file-store 对坏文件的行为保持一致
      }
    }
    const seeded = Array.isArray(seed[collection]) ? seed[collection].map((row) => ({ ...row })) : [];
    if (seeded.length) writeRows(key, seeded);
    else cache.set(key, []);
    return seeded;
  }

  function list(collection: string): StoredRow[] {
    return readRows(collection).map((row) => ({ ...row }));
  }

  function get(collection: string, id: string): StoredRow | null {
    const row = readRows(collection).find((item) => String(item.id) === String(id));
    return row ? { ...row } : null;
  }

  function save(collection: string, row: StoredRow): StoredRow {
    const rows = readRows(collection);
    const stamp = now();
    const next: StoredRow = { ...row };
    if (!next.id) next.id = newId();
    const index = rows.findIndex((item) => String(item.id) === String(next.id));
    if (index >= 0) {
      next.createdAt = rows[index]?.createdAt ?? stamp;
      next.updatedAt = stamp;
      rows[index] = next;
    } else {
      next.createdAt = next.createdAt ?? stamp;
      next.updatedAt = stamp;
      rows.push(next);
    }
    writeRows(keyOf(collection), rows);
    return { ...next };
  }

  function remove(collection: string, id: string): boolean {
    const rows = readRows(collection);
    const index = rows.findIndex((item) => String(item.id) === String(id));
    if (index < 0) return false;
    rows.splice(index, 1);
    writeRows(keyOf(collection), rows);
    return true;
  }

  function replace(collection: string, rows: StoredRow[]): StoredRow[] {
    if (!Array.isArray(rows)) throw new Error('replace 需要数组');
    writeRows(keyOf(collection), rows.map((row) => ({ ...row })));
    return list(collection);
  }

  return {
    dir: prefix,
    list,
    get,
    save,
    remove,
    replace,
    read: (collection: string) => list(collection),
    write: replace,
  };
}
