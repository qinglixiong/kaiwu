export interface StoredRow { id?: string; createdAt?: string; updatedAt?: string; [key: string]: unknown; }
export interface StoreOptions { dir: string; seed?: Record<string, StoredRow[]>; now?: () => string; }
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
export declare function createSqliteFileStore(options?: StoreOptions): RecordStore;
