// host 系统门面（ADR-0048）：项目唯一稳定入口，按层命名空间导出（不扁平合并；C05/F07 存在同名导出）。
// 项目用法：import { compositionRoot, kernel } from '#platform/host';
// 平台层间依赖仍走 #层码 正门（如 #c05 / #f07）。
export * as compositionRoot from './C05_composition_root/src/index.mjs';
export * as scheduler from './C04_scheduler/src/index.mjs';
export * as transaction from './C03_transaction/src/index.mjs';
export * as kernel from './F07_kernel_capability/src/index.mjs';
