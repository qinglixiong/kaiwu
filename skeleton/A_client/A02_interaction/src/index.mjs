// A_client/A02_interaction 层公开面（#a02 唯一正门）：
// 既有 behaviors（旧交互模型）+ 无头项目行为内核（框架无关控制器，行业 Headless 模式）。
export * from '../behaviors/index.mjs';
export * as headless from './headless/index.mjs';
export { CONTROLLER_PROTOCOL, createStore, defineController } from './headless/core.mjs';
