// contracts 系统门面（ADR-0048）：项目唯一稳定入口，按层命名空间导出（不扁平合并，避免同名碰撞）。
// 项目用法：import { contract } from '#platform/contracts';（D08_port 是文档型端口契约，无运行时代码）
// 平台层间依赖仍走 #层码 正门（如 #b07）。
export * as contract from './B07_contract/src/index.mjs';
