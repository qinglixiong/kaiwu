/**
 * D01 领域服务层对外导出。
 * 已装配：代码生成器（codegen）、监控日志统计（log-stats）、CRUD 校验与写保护守卫（crud-rules，基于 D06 原语）。
 * 端侧表现（分页/CSV）在 example/admin-scaffold/log-view.mjs；权限策略套在 D09。
 */
export * from './codegen.mjs';
export * from './log-stats.mjs';
export * from './crud-rules.mjs';
export * from './crud-kit-rules.mjs';
export * from './crud-csv.mjs';
export * from './automation-rules.mjs';
export * from './data-policy.mjs';
export * from './report-rules.mjs';

export * from './nl-filter.mjs';
export * from './ai-audit-rules.mjs';
