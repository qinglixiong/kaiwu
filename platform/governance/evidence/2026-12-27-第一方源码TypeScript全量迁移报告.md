# 第一方源码 TypeScript 全量迁移报告（2026-12-27）

> 状态：evidence / 实施与验证事实记录，不是规范正文
> 关联：`../architecture/最终顶层架构定稿与完整施工总令.md`、`../standards/TypeScript优先语言体系与目录模块边界目标标准.md`、ADR-0070、ADR-0073、`2026-12-27-TypeScript类型债务与迁移计划.md`
> 分支：`refactor/typescript-first-migration`（基于 `arch/final-architecture-baseline` 的 `336ce474`；未推送）

## 1. 范围与结果

- 迁移范围：仓库内全部活跃第一方源码（`kaiwu.ts`、`platform/**`、`tooling/**`、`templates/**`、`projects/**`、`examples/**` 下的 `.mjs`/`.js`，含测试与工具脚本）。
- 不迁移：`archive/**` 与 `platform/governance/archive/**`（只读历史归档，917 个文件）；`dist/**` 构建产物（由 `.ts` 经 `stripTypeScriptTypes` 生成 `.mjs`）。
- 结果：活跃源码 475 个文件全部为 `.ts`（约 62,643 行）；活跃 `.mjs` / `.js` 为 0；根 `tsconfig.json` 严格检查 0 诊断。
- 删除无消费者遗留：`projects/{admin-demo,admin-scaffold,cooladmin,crud-kit}/frontend/static/*.js` 与旧 `static/index.html`（引用已归档旧框架路径、无任何测试/服务端消费者）；`projects/{cooladmin,crud-kit}/frontend/types.d.ts`（旧 DOM shim，迁移后无引用）。

## 2. 机械迁移

- 198 个 `.mjs` 重命名为 `.ts`；相对导入、路径字符串、package scripts、CI 工作流、本地钩子、文档与配置中的活跃 `.mjs` 引用同步为 `.ts`。
- 保留 `dist/**` 的 `.mjs` 引用、归档路径引用、外部协议 fixture（如 `handler.mjs`）与历史迁移说明。
- 根 `package.json`：`engines.node` 提升为 `>=22.18`（Node 原生类型剥离默认启用）；新增开发工具链类型依赖 `@types/node@26.6.12`；`typecheck` 脚本改为 `node platform/tools/typecheck.ts`。
- 根 `tsconfig.json`：`include` 扩展为 `kaiwu.ts` + `platform/tooling/projects/examples/templates` 全部 `.ts`，`exclude` 归档、`dist` 与模板前后端（模板前后端由自身 `types: []` 配置单独检查）；`types: ["node"]`。
- `platform/tools/typecheck.ts`：依次执行根配置与 `templates/standalone/{frontend,backend}/tsconfig.json`，全部 `strict + noEmit` 通过才放行。
- 项目/模板 `package.json`、`templates/standalone/package.json.tpl`、CI 模板与工作流全部切换为 `.ts` 入口与 `tests/*.test.ts`；模板 `engines.node` 为 `>=22.18`。

## 3. 类型整改（无 `@ts-nocheck` / `@ts-ignore` / `@ts-expect-error`）

| 区域 | 主要处理 |
|---|---|
| `platform/tools/**`、`kaiwu.ts` | 补全工具函数、CLI 核心、准入判定、资产复制/升级、模板生成器的参数/返回值/数据接口类型；新增纯类型模块 `admission/lib/准入类型.ts`；`copy-asset` 契约测试正则补入 `.test.ts` |
| `tooling/**` | `registration-simulator` 引擎/状态机/端口与测试完整类型化；`public-catalog` 构建与发布策略类型化；`workspace` 配置与 CLI 类型化；`validate-schemas` 与测试类型化 |
| `platform/{frontend,backend,public}/**` | 组件 props/state/VNode/表格计算/令牌/主题/布局/绑定/适配器类型对齐公开契约；`project-gate` 与 `table` 的共享类型抽取到 `src/types.d.ts`（纯类型声明，不计入源码行数上限） |
| `templates/standalone/**` | `build.ts`/`check.ts`/`server.ts`/测试类型化；保持 Node 原生运行 `.ts` 与 `stripTypeScriptTypes` 产出 `dist/*.mjs` 的构建方案不变 |
| `projects/**`、`examples/**` | 7 个参考项目与 2 个示例的后端/前端/测试类型化；删除已无引用的旧 DOM shim；`storefront` 与 `migrated-storefront` 的 `server.ts` 统一 `importBuilt<T>` 取 dist 模块类型 |

说明：迁移后仍有极少量既有显式 `any` 位于 `projects/{cooladmin,crud-kit}/frontend/view-model.ts` 的通用表格/菜单辅助函数（非本次引入，tsc 无错）；未以关闭严格开关或删断言换取绿色。

## 4. 能力资产版本与副本同步

- 17 项能力资产因源码/测试类型化与新增 `src/types.d.ts` 统一升级 patch 版本：16 项 `0.1.0 → 0.1.1`，`project-gate` `0.1.2 → 0.1.3`。
- 同步更新：各能力包 `.capability.json`、`version.json`、`manifest.json`；`platform/governance/standards/资产版本清单.json`；`platform/governance/standards/能力资产目录.json`（由 `asset-catalog.ts` 重新生成）；`project-gate/data/{admission,asset-manifest}.json` 冻结快照。
- 通过 `copy-asset` 显式同步 28 个已安装副本（7 个参考项目 + 2 个示例 + 模板），重算 `sha256`、文件数与 `contractTests`（`.test.ts`）。

## 5. 验证结果（本地）

| 验证 | 结果 |
|---|---|
| `node platform/tools/typecheck.ts`（根 + 模板前后端） | 通过，0 诊断 |
| `node kaiwu.ts check`（L1） | 通过 14/14，退出码 0 |
| `node kaiwu.ts verify --full`（L3） | 通过 15/15，退出码 0 |
| `node --test platform/frontend/*/*/tests/*.test.ts platform/backend/*/*/tests/*.test.ts platform/public/*/*/tests/*.test.ts` | 109/109 通过（34 个测试文件） |
| `node --test tooling/*/tests/*.test.ts` | 165/165 通过 |
| `node --test platform/tools/tests/*.test.ts platform/tools/admission/tests/*.test.ts` | 53 通过 / 1 跳过 / 0 失败 |
| `node platform/tools/self-test.ts` | 32/32 通过 |
| `node platform/tools/check-gate.ts` | 通过：17 条资产 / 7 个项目 / 24 个已安装副本一致 |
| `node platform/tools/check-docs.ts` | 通过：101 份文档 / 124 条相对链接 |
| `node tooling/shared/validate-schemas.ts --ci` | 通过（22 份 Schema 与 fixtures） |
| `node platform/tools/audit-source-inventory.ts` | 475 文件 / 62,643 行 / 全部 `.ts`；归档排除 917 |
| 独立产品端到端（`/tmp/kaiwu-e2e/e2e-product`，仓库外生成 28 文件） | `npm run typecheck`、`node build.ts`、`node --test`（3/3）、`node check.ts`（7/7）全部通过 |

## 6. 未完成与已知风险

- 归档 `archive/**` 与 `platform/governance/archive/**` 仍为 `.mjs` 只读快照，不纳入迁移；门禁 `check-all.ts` 仍引用归档内安全/契约测试脚本。
- 浏览器 / Cloudflare Workers 目标模板与构建管线仍未建立独立验证；本次仅迁移现有 Node 目标模板与示例。
- `tooling/shared/fixtures/hotbox-profile.json`、`fixtures/manifest.json` 中的 `.mjs` 属外部协议样例数据，保持原样。
- 本次改动尚未提交/推送远端，未创建 PR；`arch/final-architecture-baseline` 与 `main` 的既有架构基线 PR 流程仍待用户确认后执行。
