/** 统一存储工厂公开入口：所有存储适配器以同名 `createStore` 导出，类型由 `StorageAdapterFactory` 编译期约束。 */
import type { StorageAdapterFactory } from '../../../../public/contracts/storage-port/contract.d.ts';
import { createSqliteFileStore } from './sqlite-store.ts';

export * from './sqlite-store.ts';

export const createStore: StorageAdapterFactory = (options) =>
  createSqliteFileStore({ ...(options ?? {}), dir: options?.dir ?? '.kaiwu-store' });
