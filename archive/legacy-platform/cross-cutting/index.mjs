// cross-cutting 系统门面（ADR-0048）：项目唯一稳定入口，按层命名空间导出（不扁平合并，避免同名碰撞）。
// 项目用法：import { observability, config, i18n } from '#platform/cross-cutting';
// 平台层间依赖仍走 #层码 正门（如 #h01 / #h07）。
export * as observability from './H01_observability/src/index.mjs';
export * as config from './H02_config/src/index.mjs';
export * as featureFlag from './H03_feature_flag/src/index.mjs';
export * as security from './H04_security/src/index.mjs';
export * as resilience from './H05_resilience/src/index.mjs';
export * as concurrency from './H06_concurrency/src/index.mjs';
export * as i18n from './H07_i18n/src/index.mjs';
export * as privacy from './H08_privacy/src/index.mjs';
