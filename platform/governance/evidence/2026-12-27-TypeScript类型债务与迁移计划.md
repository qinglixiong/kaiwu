# TypeScript 类型债务与迁移计划（2026-12-27）

> 状态：evidence / 历史事实记录与迁移计划，不是规范正文（2026-12-27 已完成全量迁移，见 `2026-12-27-第一方源码TypeScript全量迁移报告.md`；本文件保留为迁移前基线）
> 关联：`../architecture/最终顶层架构定稿与完整施工总令.md`、`../standards/TypeScript优先语言体系与目录模块边界目标标准.md`、ADR-0070、ADR-0073

## 1. 事实基线

盘点方式：`platform/tools/audit-source-inventory.ts`（活跃 tracked 源码，排除 archive）与 `tsc --noEmit` 实测（TypeScript 7.1.2）。

- 活跃源码文件：464 个，约 54,657 行；其中 `.mjs` 343 个（含测试、工具入口与参考项目脚本），能力包与模板内 `.ts` 53 个。
- 已通过严格类型检查：
  - `templates/standalone/frontend/**/*.ts` 与 `backend/**/*.ts`（根 `tsconfig.json`，strict + noEmit）。
  - 由模板生成的独立产品（`create-product.ts` 输出到仓库外）在本地 TypeScript 7.1.2 下 `typecheck`、`build`、`test`、`check` 全通过。
- 尚未通过严格类型检查：
  - `platform/{frontend,backend,public}/*/*/src/*.ts` 能力包源码：strict 配置下 633 项诊断；即使关闭 strict 仍有 218 项（主要为 `props`/`Record` 缺少具体类型、访问 `{}`/`unknown` 属性、缺少 Node 类型声明等）。
  - `projects/*` 参考项目 TS 源码（含已复制的资产副本）同样存在历史类型债务。

结论：**TypeScript-first 的源码语言方向已成立，但「全仓严格类型检查」尚未达成**；不得把当前根 typecheck 结果表述为全部平台源码已通过严格类型检查。

## 2. 已落地

- 根 `tsconfig.json`（strict、noEmit、ESM/NodeNext、erasableSyntaxOnly、verbatimModuleSyntax 等）。
- `platform/tools/typecheck.ts` 与 `npm run typecheck` 接入 L1 统一门禁；优先使用仓库本地锁定的 TypeScript 7.1.2，缺失时明确失败提示。
- CI（PR Checks / Main Checks / Full Verification）在 `npm install` 后执行 `npm run typecheck`。
- 模板 `templates/standalone` 保持严格类型检查与本地锁定的编译器依赖；`engines.node` 调整为 `>=22.6`，并明确该模板是 Node 服务模板，不是所有产品运行时的强制基线。

## 3. 迁移批次（按风险，不按扩展名）

| 批次 | 范围 | 目标 | 验证 |
|---|---|---|---|
| T1 | 能力包对外入口 `component.ts` / `button.ts` / `runtime.ts` | 为 props/state 建立明确类型与公开契约类型，消除 `{}`/`unknown` 属性访问 | `tsc` 无错 + 能力包契约测试 109 项全绿 |
| T2 | 能力包内部 `behavior.ts` / `state.ts` / `controller.ts` / `table/compute-*.ts` | 状态机与表格计算核心类型化；禁止用 `any` 掩盖 | 同上 + 类型边界检查 |
| T3 | `platform/backend/adapters/*` | 引入最小 Node 类型声明或 `@types/node`（按需），端口契约与适配器实现类型对齐 | `tsc` + adapter 测试 |
| T4 | `platform/tools/*.mjs` 复杂逻辑 | 复杂生成/校验逻辑迁 TS；CLI/入口保留 `.mjs` 薄壳 | 工具生态 165 项 + 门禁回归 |
| T5 | `projects/*` 参考项目 | 随触碰迁移；模板生成的独立产品保持严格检查 | 项目质量门 |

约束：

- 不通过删除有效断言、关闭类型检查或把错误改成 `any` 来获得绿色。
- 每批需给出旧/新路径、消费者、公共入口兼容、行为基线、类型检查、测试与回滚方案。
- 平台根 typecheck 在 T1 完成后扩展 include 到已清理的能力包，逐批扩大，而不是一次性排除。

## 4. 未解决风险

- 能力包源码当前无类型检查保护，重构时可能引入类型漂移。
- 参考项目内复制的资产副本会继承同一债务；升级资产时需同步回归。
- 浏览器/Workers 目标构建管线尚无独立模板与兼容验证，Node 模板不能代表多运行时已达标。
