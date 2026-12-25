// resource-engine 系统门面（ADR-0048）：项目唯一稳定入口，按层命名空间导出（不扁平合并；D04/D06/D07 存在同名不同实现导出）。
// 项目用法：import { applicationService, boundedContext, codegen } from '#platform/resource-engine';
// 平台层间依赖仍走 #层码 正门（如 #c01 / #d07 / #i02）。
export * as applicationService from './C01_service/src/index.mjs';
export * as domainService from './D01_service/src/index.mjs';
export * as aggregate from './D02_aggregate/src/index.mjs';
export * as entity from './D03_entity/src/index.mjs';
export * as valueObject from './D04_value_object/src/index.mjs';
export * as invariant from './D06_invariant/src/index.mjs';
export * as boundedContext from './D07_bounded_context/src/index.mjs';
export * as codegen from './I02_codegen/src/index.mjs';
