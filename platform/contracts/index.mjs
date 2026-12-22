// contracts 系统门面（试点，ADR-0046）：系统级公开面聚合本系统运行层的层正门。
// 项目用法：import * as contracts from '#platform/contracts';
// 细粒度仍可按层使用 #b07；D08_port 是文档型端口契约（无运行时代码）。
export * from './B07_contract/src/index.mjs';
