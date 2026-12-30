/** 统一存储工厂公开入口：所有存储适配器以同名 `createStore` 导出，类型由 `StorageAdapterFactory` 编译期约束。 */
import type { StorageAdapterFactory } from '../../../../public/contracts/storage-port/contract.d.ts';
import { createWebStorageStore } from './web-store.ts';
import type { WebStorageLike } from '../contract.d.ts';

export * from './web-store.ts';

export const createStore: StorageAdapterFactory = (options, environment) => {
  const fromOptions = (options as (typeof options & { storage?: WebStorageLike }) | undefined)?.storage;
  const injected: WebStorageLike | undefined = environment?.webStorage ?? fromOptions;
  const fallback = (globalThis as { localStorage?: WebStorageLike }).localStorage;
  const storage = injected ?? (typeof fallback?.getItem === 'function' ? fallback : undefined);
  if (!storage) {
    throw new Error('web-store createStore requires environment.webStorage (or browser globalThis.localStorage); refusing to silently drop persistence.');
  }
  return createWebStorageStore({ ...(options ?? {}), dir: options?.dir ?? 'kaiwu-store', storage });
};
