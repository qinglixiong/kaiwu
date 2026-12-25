// design-system 系统门面（ADR-0048）：项目唯一稳定入口，按层命名空间导出（不扁平合并，避免同名碰撞）。
// 项目用法：import { interaction, rendering, designSystem } from '#platform/design-system';
// 平台层间依赖仍走 #层码 正门（如 #a02 / #a08 / #a10）。
export * as interaction from './A02_interaction/src/index.mjs';
export * as rendering from './A08_rendering/src/index.mjs';
export * as designSystem from './A10_design_system/src/index.mjs';
