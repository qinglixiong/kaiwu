**适用范围更新（2026-12-26）：superseded in part by ADR-0073。** 本 ADR 的 TypeScript-first、ESM-first、静态类型检查、按风险迁移和运行时边界原则继续有效；其中允许新增长期维护第一方 MJS/JavaScript 脚本、工具或运行桥接作为常态例外的条款，已由 ADR-0073 收窄。新第一方维护源码统一使用 TypeScript。本文保留原始决策背景，不得单独作为 MJS 新增许可。

---

# ADR-0070 — TypeScript-First、ESM-First 与历史 MJS-only 决策退役

- Status: accepted / superseded in part by ADR-0073
- Date: 2026-12-26
- Decider: Kaiwu Chief Architect
- 状态：accepted（部分取代）
- 日期：2026-12-26
- deciders：Kaiwu Chief Architect
- next_review_due：2027-06-26
- Supersedes: ADR-0010（仅其“统一 MJS 栈”技术约束及其对新代码的约束效力）
- Superseded in part by: ADR-0073（新第一方源码语言范围与 MJS 例外）
- Scope: Kaiwu platform source, platform tooling with maintained application logic, project templates, and future product defaults.
- Does not authorize: mechanical whole-repository extension renames, broad rewrites, license changes, production deployment, or deletion of historical source.

## 背景

The repository contains a large MJS codebase and older architecture decisions that made MJS the uniform implementation language. The current project direction explicitly adopts TypeScript-first engineering. The old MJS-only constraint conflicts with that direction and continues to propagate through entrypoints, import maps, templates, and gates.

## 考虑过的选项

- 统一 MJS：拒绝。它与复杂业务逻辑的静态类型安全、IDE/Agent 工具链和长期维护目标冲突。
- 全仓机械改名为 TypeScript：拒绝。扩展名变化不等于行为迁移，会制造无意义 diff 和风险。
- TypeScript 仅用于新项目、旧平台永不迁移：拒绝。高风险和复杂度较高的旧 MJS 核心逻辑仍需按收益逐批迁移。
- 本 ADR 选择：TypeScript-first、ESM-first；当时保留的 MJS 例外范围由 ADR-0073 进一步收窄。

## 决策

1. TypeScript is the default language for maintained domain, application, port, adapter, security, concurrency, contract integration, and product business logic.
2. ESM is the default module system. CommonJS is limited to explicit compatibility boundaries.
3. MJS remains allowed for small stable scripts, bootstrap, ecosystem-required configuration, generated/third-party code, and thin runtime bridges. **This exception is narrowed by ADR-0073: do not add new hand-written first-party maintained JS/MJS source.**
4. MJS that contains complex or high-risk maintained application logic is a migration candidate; prioritize by responsibility, consumers, risk, and change frequency, not extension count.
5. Type stripping or direct TS execution is not a substitute for static type checking. Platform and product pipelines must perform real type checking.
6. Public machine-readable contracts remain the compatibility source where appropriate; TypeScript types must be generated from or tested against those contracts.
7. Runtime-specific build boundaries are explicit. Node, browser, and Cloudflare Workers targets may use different build adapters while sharing contracts and framework-agnostic core logic.
8. No mass rename or rewrite. Each migration batch requires consumer analysis, behavior baseline, import-path updates, type checking, tests, build validation, CI coverage, and rollback.
9. Existing ADR-0010 remains in history as a record of its original context. Its MJS-only rule is no longer operative for new work and must not be used to reject TypeScript-first changes.

## 后果

- Root and platform AI entrypoints must stop prescribing MJS-only implementation.
- Templates, import-map generators, catalog projections, scripts, gates, and project instructions must be audited and migrated in dependency order.
- Existing MJS code remains valid until intentionally migrated; no extension-only churn.
- Toolchain versions and concrete bundler/test runner choices require a separate evidence-based toolchain decision after compatibility experiments.

## Acceptance evidence

This ADR establishes the language policy. It does not claim the repository migration or toolchain rollout is complete. Completion requires:
- Typecheck in platform and each supported product template.
- Runtime compatibility tests for Node and Workers/browser targets as applicable.
- Updated templates and generators.
- Dependency graph checks against actual module boundaries.
- A prioritized migration inventory with rollback and behavior evidence.
