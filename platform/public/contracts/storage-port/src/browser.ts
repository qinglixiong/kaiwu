/**
 * Browser host of the Storage Port conformance suite.
 *
 * The suite itself (`conformance.ts`) is runtime-agnostic; the only host-specific
 * things it needs are "allocate an isolated namespace" and "delete everything in it".
 * In a browser there are no directories, so a namespace is a key prefix and cleanup
 * is a prefix sweep. Kept free of `node:*` imports so it can be bundled for the page.
 */
import type { RecordStore, StoreOptions } from '../contract.d.ts';
import { runStoragePortConformance } from './conformance.ts';
import type { ConformanceEnvironment, ConformanceReport } from './conformance.ts';

/** Minimal synchronous Web Storage surface (window.localStorage satisfies it). */
export interface WebStorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Collect every key currently held by the given storage (snapshot, safe while removing). */
export function storageKeys(storage: WebStorageLike): string[] {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key !== null) keys.push(key);
  }
  return keys;
}

/** Remove every key that starts with `prefix`. */
export function clearStoragePrefix(storage: WebStorageLike, prefix: string): number {
  const doomed = storageKeys(storage).filter((key) => key.startsWith(prefix));
  for (const key of doomed) storage.removeItem(key);
  return doomed.length;
}

/**
 * Conformance environment for a browser host: `makeTempDir` hands out an isolated key
 * prefix instead of a filesystem path, and `removeTempDir` sweeps that prefix.
 */
export function createBrowserConformanceEnvironment(
  createStore: (options: StoreOptions) => RecordStore,
  storage: WebStorageLike,
): ConformanceEnvironment {
  let counter = 0;
  return {
    createStore,
    makeTempDir(label: string): string {
      counter += 1;
      return `kaiwu-conformance/${label}-${counter}-${Math.random().toString(36).slice(2, 8)}`;
    },
    removeTempDir(dir: string): void {
      clearStoragePrefix(storage, dir);
    },
  };
}

/** Convenience wrapper: run the shared suite against a browser-hosted adapter. */
export function runBrowserStoragePortConformance(
  adapter: string,
  createStore: (options: StoreOptions) => RecordStore,
  storage: WebStorageLike,
): ConformanceReport {
  return runStoragePortConformance(adapter, createBrowserConformanceEnvironment(createStore, storage));
}
