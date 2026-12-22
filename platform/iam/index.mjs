// iam 系统门面（ADR-0048）：项目唯一稳定入口，按层命名空间导出（不扁平合并，避免同名碰撞）。
// 项目用法：import { policy, auth } from '#platform/iam';
// 平台层间依赖仍走 #层码 正门（如 #d09 / #f04）。
export * as policy from './D09_policy/src/index.mjs';
export * as auth from './F04_auth/src/index.mjs';
