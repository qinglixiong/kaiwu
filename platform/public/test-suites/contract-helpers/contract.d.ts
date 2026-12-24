export interface StoreAdapter {
  list(collection: string): unknown[];
  get(collection: string, id: string): unknown | null;
  save(collection: string, row: Record<string, unknown>): Record<string, unknown>;
  remove(collection: string, id: string): boolean;
  replace?(collection: string, rows: Record<string, unknown>[]): unknown[];
  transaction?<R>(work: (tx: StoreAdapter) => R): R;
}
export interface ContractResult { name: string; ok: boolean; failures: string[]; }
export interface ContractSuiteConfig {
  name: string;
  createAdapter: () => { adapter: StoreAdapter; close?: () => void };
  supports?: { transaction?: boolean; replace?: boolean };
}
export declare function assertStoreShape(adapter: StoreAdapter): string[];
export declare function assertStoreContract(config: ContractSuiteConfig): ContractResult;
export declare function assertUninstallClean(rootFiles: readonly { relPath: string; content: string }[], capability: string): boolean;
export declare function defineStoreContractTests(config: ContractSuiteConfig): void;
