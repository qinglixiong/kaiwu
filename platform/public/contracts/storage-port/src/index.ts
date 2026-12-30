/** Public Storage Port API: types, contract identifiers and the shared conformance suite. */
export type { RecordStore, RecordStoreFactory, StoredRow, StoreOptions, StorageAdapterEnvironment, StorageAdapterFactory } from './port.ts';
export { STORAGE_PORT_ID, STORAGE_PORT_VERSION } from './port.ts';
export {
  runStoragePortConformance,
  STORAGE_PORT_CONFORMANCE_SCHEMA,
  STORAGE_PORT_CONFORMANCE_VERSION,
} from './conformance.ts';
export type {
  ConformanceCheckResult,
  ConformanceEnvironment,
  ConformanceReport,
} from './conformance.ts';
export { createNodeConformanceEnvironment, runNodeStoragePortConformance } from './node.ts';
export {
  clearStoragePrefix,
  createBrowserConformanceEnvironment,
  runBrowserStoragePortConformance,
  storageKeys,
} from './browser.ts';
export type { WebStorageLike } from './browser.ts';
