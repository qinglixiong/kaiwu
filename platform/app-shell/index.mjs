// app-shell 系统门面（ADR-0048）：项目唯一稳定入口，按层命名空间导出（不扁平合并，避免同名碰撞）。
// 项目用法：import { view } from '#platform/app-shell';（view.h / view.createPageModel …）
// 平台层间依赖仍走 #层码 正门（如 #a01）；层组件不直接暴露为独立公共 API。
export * as view from './A01_view/src/index.mjs';
