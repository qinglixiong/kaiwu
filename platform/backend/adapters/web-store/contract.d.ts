/**
 * web-store 对外类型面（与 storage-port 的 RecordStore 行为契约同形状）。
 * 适配器自带一份类型声明，不从别的资产源码 import —— 卸载任一资产都不牵连另一个。
 */
export interface StoredRow { id?: string; createdAt?: string; updatedAt?: string; [key: string]: unknown; }
export interface StoreOptions { dir: string; seed?: Record<string, StoredRow[]>; now?: () => string; }
export interface WebStorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export interface WebStoreOptions extends Partial<StoreOptions> { storage: WebStorageLike; }
export interface RecordStore {
  readonly dir: string;
  list(collection: string): StoredRow[];
  get(collection: string, id: string): StoredRow | null;
  save(collection: string, row: StoredRow): StoredRow;
  remove(collection: string, id: string): boolean;
  replace(collection: string, rows: StoredRow[]): StoredRow[];
  read(collection: string): StoredRow[];
  write(collection: string, rows: StoredRow[]): StoredRow[];
}
export declare function createWebStorageStore(options: WebStoreOptions): RecordStore;
