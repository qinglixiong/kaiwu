/**
 * Storage Port public contract (kaiwu.storage-port/1).
 * Behavior is normative through src/conformance.ts; adapters implement this structural surface.
 */
export interface StoredRow {
  id?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

export interface StoreOptions {
  /** Data directory owned by the caller; the store must not escape it. */
  dir: string;
  /** Optional initial rows keyed by collection name; applied only when a collection has no data. */
  seed?: Record<string, StoredRow[]>;
  /** Clock port used for createdAt/updatedAt; defaults to ISO-8601 wall clock in adapters. */
  now?: () => string;
}

export interface RecordStore {
  /** Resolved data directory exposed for diagnostics and ownership checks. */
  readonly dir: string;
  /** Returns defensive copies of all rows in insertion order. */
  list(collection: string): StoredRow[];
  /** Returns a defensive copy of one row, or null when absent. */
  get(collection: string, id: string): StoredRow | null;
  /** Inserts or updates a row; generates an id when absent and maintains createdAt/updatedAt. */
  save(collection: string, row: StoredRow): StoredRow;
  /** Removes one row; returns true only when a row existed. */
  remove(collection: string, id: string): boolean;
  /** Atomically replaces all rows in a collection and returns the stored rows. */
  replace(collection: string, rows: StoredRow[]): StoredRow[];
  /** Alias of list(collection). */
  read(collection: string): StoredRow[];
  /** Alias of replace(collection, rows). */
  write(collection: string, rows: StoredRow[]): StoredRow[];
}

export type RecordStoreFactory = (options?: StoreOptions) => RecordStore;

/** Minimal synchronous Web Storage surface (window.localStorage satisfies it). */
export interface WebStorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StorageAdapterEnvironment {
  /** Injected Web Storage for browser storage adapters (e.g. window.localStorage or in-memory test storage). */
  readonly webStorage?: WebStorageLike;
}

/** Uniform factory exported by every storage adapter package entry (src/index.ts) as `createStore`. */
export type StorageAdapterFactory = (
  options?: StoreOptions,
  environment?: StorageAdapterEnvironment,
) => RecordStore;
