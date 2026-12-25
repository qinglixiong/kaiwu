// 可复用契约断言内核（纯函数，零第三方依赖），竖切自 archive/legacy-platform/data/E04_persistence/tests/contract-suite.mjs + D08 contract-suite.md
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

export function assertStoreShape(adapter: StoreAdapter): string[] {
  const failures: string[] = [];
  for (const method of ['list', 'get', 'save', 'remove']) {
    if (typeof (adapter as unknown as Record<string, unknown>)[method] !== 'function') failures.push('缺少方法：' + method);
  }
  if (adapter.transaction && typeof adapter.transaction !== 'function') failures.push('transaction 不可调用');
  return failures;
}

/** 执行一组端口一致性检查，不吞错、不挂跳过；调用方以 node:test 的 it 逐条断言 */
export function assertStoreContract(config: ContractSuiteConfig): ContractResult {
  const failures: string[] = [];
  const { adapter, close } = config.createAdapter();
  try {
    failures.push(...assertStoreShape(adapter));
    const collection = 'contract_notes';
    const initial = adapter.list(collection);
    if (!Array.isArray(initial)) failures.push('list 必须返回数组');
    const saved = adapter.save(collection, { title: '契约记录' });
    if (!saved || typeof saved.id !== 'string' || !saved.id) failures.push('save 必须返回带字符串 id 的行');
    const id = String(saved.id);
    const got = adapter.get(collection, id);
    if (!got || (got as Record<string, unknown>).title !== '契约记录') failures.push('get 必须读回刚保存的行');
    const updated = adapter.save(collection, { ...saved, title: '已更新' });
    if ((updated as Record<string, unknown>).title !== '已更新') failures.push('save 更新语义不符');
    if (adapter.get(collection, id) === null) failures.push('更新后 get 不得返回 null');
    if (adapter.remove(collection, id) !== true) failures.push('remove 已存在行须返回 true');
    if (adapter.remove(collection, id) !== false) failures.push('remove 缺失行须返回 false');
    if (adapter.get(collection, id) !== null) failures.push('remove 后 get 须返回 null');
    let illegalRejected = false;
    try { adapter.get('../evil', 'x'); } catch { illegalRejected = true; }
    if (!illegalRejected) failures.push('非法集合名必须 reject 并带明确消息');
    if (config.supports?.transaction) {
      if (typeof adapter.transaction !== 'function') failures.push('声明 transaction 能力但未提供实现');
      else {
        const result = adapter.transaction((tx) => tx.save(collection, { title: '事务内' }));
        if (!result || typeof result.id !== 'string') failures.push('transaction 内 save 语义不符');
      }
    } else if (adapter.transaction && !config.supports?.transaction) {
      failures.push('未声明 transaction 能力不得挂该方法');
    }
  } catch (err) {
    failures.push('契约执行抛出异常：' + (err instanceof Error ? err.message : String(err)));
  } finally {
    close?.();
  }
  return { name: config.name, ok: failures.length === 0, failures };
}

export function assertUninstallClean(rootFiles: readonly { relPath: string; content: string }[], capability: string): boolean {
  const importRe = new RegExp('(?:from|import\\s*\\()\\s*[\x27"]\\.?[^\x27"]*' + capability + '(?:/|\\.|\x27|")');
  return rootFiles.every((f) => !importRe.test(f.content));
}
