/**
 * C03 事务协调 · UnitOfWork 边界（纯编排，副作用经 store 端口）。
 *
 * 边界口径（与 D08 consistency.md 对齐）：
 *  - 本地事务：一组读写包进同一单 store 本地事务；`work(tx)` 抛错回滚。
 *  - 跨 store：不承诺分布式强一致；跨 store 写入不得在本层伪装成单事务，
 *    最终一致走 Outbox / Saga 编排（端口已冻，插适配器不返工）。
 *
 * 本层不 import 适配器实现、数据库或框架；store 由调用方经注册表注入。
 */

/** 跨 store 事务越界错误（稳定 code，供上层按码处理）。 */
export class TransactionBoundaryError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'TransactionBoundaryError';
    this.code = code;
    this.details = details;
  }
}

/** 边界事实声明：本地事务可承诺；分布式强一致不承诺。 */
export const TRANSACTION_BOUNDARY = Object.freeze({
  localTransaction: true,
  distributedStrongConsistency: false,
});

function resolveSource(registry, storeName) {
  if (!registry || typeof registry.sourceOf !== 'function') {
    throw new TransactionBoundaryError('REGISTRY_INVALID', 'UnitOfWork 需要注入 store 注册表（sourceOf 端口）');
  }
  if (typeof storeName !== 'string' || !storeName.trim()) {
    throw new TransactionBoundaryError('STORE_INVALID', '事务目标 store 名必须是非空字符串');
  }
  return registry.sourceOf(storeName);
}

/**
 * 装配 UnitOfWork。
 * @param {{registry: {sourceOf: (name: string) => object}}} input
 * @returns {{
 *   run: (storeName: string, work: (tx: object) => Promise<unknown> | unknown) => Promise<unknown>,
 *   transactAcross: (storeNames: string[], work: (txs: object[]) => Promise<unknown> | unknown) => never,
 *   boundary: Readonly<typeof TRANSACTION_BOUNDARY>,
 * }}
 */
export function createUnitOfWork({ registry } = {}) {
  /**
   * 单 store 事务：store 端口提供 transaction 则包进本地事务；否则按顺序执行，
   * 原子性以引擎承诺为准，本层不追加分布式保证。
   * @param {string} storeName
   * @param {(tx: object) => Promise<unknown> | unknown} work
   */
  async function run(storeName, work) {
    const source = resolveSource(registry, storeName);
    if (typeof source.transaction === 'function') {
      return source.transaction((tx) => work(tx));
    }
    return work(source);
  }

  /**
   * 跨 store 事务：明确拒绝。跨 store 最终一致必须走 Outbox / Saga，
   * 不得在本层拼出伪分布式事务。
   * @param {string[]} storeNames
   * @param {unknown} work
   * @throws {TransactionBoundaryError}
   */
  function transactAcross(storeNames, work) {
    if (!Array.isArray(storeNames) || storeNames.length === 0) {
      throw new TransactionBoundaryError('STORES_INVALID', '跨 store 事务必须给出至少两个目标 store');
    }
    const distinct = [...new Set(storeNames.filter((n) => typeof n === 'string' && n.trim()))];
    if (distinct.length < 2) {
      throw new TransactionBoundaryError('CROSS_STORE_REQUIRED', '单 store 请走 run()；跨 store 不承诺分布式强一致', { stores: distinct });
    }
    void work;
    throw new TransactionBoundaryError(
      'CROSS_STORE_TRANSACTION_UNSUPPORTED',
      '跨 store 事务不被支持：本地事务只覆盖单 store；跨 store 最终一致走 Outbox / Saga 编排',
      { stores: distinct, boundary: TRANSACTION_BOUNDARY },
    );
  }

  return Object.freeze({
    run,
    transactAcross,
    boundary: TRANSACTION_BOUNDARY,
  });
}
