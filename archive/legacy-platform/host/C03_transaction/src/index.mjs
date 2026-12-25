// C03 事务边界层正门：单 store 本地事务 UnitOfWork 与跨 store 边界错误；跨 store 事务按 COMBO-02 由 store 能力组合约束。
export { TransactionBoundaryError, TRANSACTION_BOUNDARY, createUnitOfWork } from './unit-of-work.mjs';
