# Kaiwu 全局建设任务 DAG

> 状态：当前施工基线（2026-12-27）
> 用途：按[统一 AI 研发、验证与交付流程](./统一AI研发施工验证与交付流程目标版.md) §2，为跨模块、跨 PR、多支线工作维护唯一的全局依赖 DAG。本文只记录目标、依赖、工作包、状态和集成出口，不替代各任务的详细设计、PR 实时状态或 CI 结果。
> 更新规则：状态变化、拆分/合并工作包、依赖变化或集成出口变化时更新本文；同一工作包不在别处复制第二份状态表。`merged` 与 CI 结果以 GitHub 实时状态为准，本文只记录最近一次核实快照。

## 1. 当前主线快照

核实时间：2026-12-27 01:30（GMT+8）。

- 长期主线：`main`，本地/远端 HEAD 为 `ed826c5a`（PR #49 合并提交）。
- 开放 PR：
  - `#50` `docs/phase1-step5-6-plan-2026-12-26`：Step 5 → Step 6 收官批施工任务书，base `main`。
  - `#51` `implementation/phase1-step5-pra-2026-12-26`：Step 5/6 PR-A（生成器 `$ref` 修复、根 Manifest、跨语言 Conformance、只读 `project-inspect`），base `main`，head `e0e0f99e`，未合并。
- 本专项分支：`feat/workspace-project-management-2026-12-27`，从 `main` 切出，尚未推送/创建 PR（截至本文件写入时）。
- 不得把 PR #51 的 `project-inspect` 或根 `kaiwu.project.json` 当作 `main` 已存在事实；本专项不依赖它们。

## 2. 工作流与节点

状态语义采用流程文档定义：`proposed` / `ready` / `in_progress` / `integrating` / `blocked` / `accepted` / `merged` / `closed`。

### 2.1 Phase 1 主线（S03/S04）

| 节点 | 内容 | 依赖 | 状态 | 集成出口 |
|---|---|---|---|---|
| `P1-S1` | S03/S04 规范 JSON Schema | — | `merged` | 已在 `main` |
| `P1-S2A` | Project Manifest Loader/Validation | P1-S1 | `merged` | 已在 `main` |
| `P1-S2B` | Project 语义分析与模块图 | P1-S2A | `merged` | 已在 `main` |
| `P1-S2C` | Location Resolver | P1-S2A/S2B | `merged` | 已在 `main` |
| `P1-S2D` | Workspace 多项目 Resolver | P1-S2A/S2B | `merged` | 已在 `main` |
| `P1-S2E` | Engineering Facts Projection | P1-S2B/S2D | `merged` | 已在 `main`（PR #49） |
| `P1-S3` | Capability Runtime | P1-S1 | `merged` | 已在 `main`（PR #49） |
| `P1-S4` | Capability Link Validation | P1-S2/S3 | `merged` | 已在 `main`（PR #49） |
| `P1-S5/6-A` | 生成器 `$ref`、根 Manifest、跨语言 Conformance、只读 `project-inspect` | P1-S1..S4 | `in_progress`（PR #51） | PR #51 → `main` |
| `P1-S5/6-B` | Step 5/6 剩余收官包（以 PR #50 任务书为准） | P1-S5/6-A | `proposed` | 后续 PR → `main` |

### 2.2 本专项：工作区与独立项目管理（W）

| 节点 | 目标与交付物 | 依赖 | 唯一责任 | 状态 | 验证/集成出口 |
|---|---|---|---|---|---|
| `W0` | 现状审计：10 个问题、证据、缺口 | — | 执行 AI | `accepted` | 设计文档 §2 |
| `W1` | 概念模型、目录模型、契约与 CLI/生命周期设计 | W0 | 执行 AI | `accepted` | [专项设计](../architecture/专项-Kaiwu工作区与独立项目管理架构.md) |
| `W2` | UUIDv7 生成器与测试 | W1 | 执行 AI | `accepted`（本分支） | `identity.test.ts`；进入本专项 PR |
| `W3` | 生成器输出 `kaiwu.project.json`（projectId/workspaceRef/locations） | W1, W2 | 执行 AI（`create-product.ts` 单写者） | `accepted`（本分支） | `create-product.test.ts` 新增用例；进入本专项 PR |
| `W4` | 本地工作区层 `kaiwu.workspace-local/1`、有效工作区视图、成员 add/remove/relocate/status | W1, W2 | 执行 AI | `accepted`（本分支） | `project-manager.test.ts`；进入本专项 PR |
| `W5` | 统一 CLI（workspace/project）、JSON envelope、错误码、dry-run、根 `kaiwu.ts` 路由 | W2, W3, W4 | 执行 AI（`cli.ts`/`kaiwu.ts` 单写者） | `accepted`（本分支） | `manager-cli.test.ts`；进入本专项 PR |
| `W6` | 项目发现、路径安全、Git 隔离、复制/就地初始化测试 | W4, W5 | 执行 AI | `accepted`（本分支） | 上述测试文件；进入本专项 PR |
| `W7` | 文档回写：设计、DAG、索引、工具/工作区 README | W1–W6 | 执行 AI | `accepted`（本分支） | 文档检查；进入本专项 PR |
| `W8` | 独立 ESM 包：`bin`、模板/契约内置、Ports/Adapters、脱离平台仓库 smoke、npm 发布 | W5, W7 | 待指派 | `proposed` | 独立 PR；不得在 W8 前宣称已发布 |
| `W9` | S03/S04 消费本地层（`resolveEffectiveWorkspace` 或 CLI 复用 `project-inspect`） | W4, P1-S5/6-A | 待指派 | `proposed` | 后续 PR；需先统一契约，不修改现有 `resolveWorkspace` 语义 |
| `W10` | 本专项 PR 集成、CI 对 head SHA、架构验收、用户验收与合并 | W2–W7 | 执行 AI + 技术主控 | `in_progress` | 单一 PR → `main`；记录 merge SHA 后收尾 |

## 3. 依赖 DAG

```text
P1-S1 ──> P1-S2A ──> P1-S2B ──> P1-S2C
             │           │
             │           └────> P1-S2D ──> P1-S2E ──┐
             └───────────────────────────────────────┼──> P1-S5/6-A (PR #51) ──> P1-S5/6-B
                                                     │             │
W0 ──> W1 ──┬──> W2 ──> W3 ──────────────────────────┼─────────────┼──> W8
            │          │                              │             │
            └──────────┴──> W4 ──> W5 ──> W6 ──> W7 ─┴──> W10 ──> main
                                   │                         ▲
                                   └──> W9 <─────────────────┘（W9 依赖 P1-S5/6-A，不阻塞 W10）
```

关键路径（本专项）：`W0 → W1 → W2 → W4 → W5 → W6 → W7 → W10`。`W3` 与 `W4` 在 `W2` 后可并行，但 `create-product.ts`、`kaiwu.ts`、设计文档、DAG 文档为单写者文件，实际由执行 AI 串行合并写入。

## 4. 共享文件单写者

| 文件/范围 | 单写者 | 说明 |
|---|---|---|
| `platform/public/contracts/project-model/src/identity.ts` 及导出 | W2 | 只新增 UUIDv7 生成器，不改现有 Schema/解析器 |
| `platform/tools/create-product.ts` | W3 | 只追加 Manifest 输出与 profile 元数据，不改已有模板语义 |
| `tooling/workspace/manager/**` | W4/W5 | 新目录；W4 写 workspace/discovery/manifests/paths/git，W5 写 cli/project |
| `kaiwu.ts` | W5 | 只追加 `workspace`/`project` 路由与帮助 |
| `platform/governance/architecture/专项-Kaiwu工作区与独立项目管理架构.md` | W1/W7 | 本专项唯一设计 owner |
| `platform/governance/workflows/全局建设任务DAG.md` | 执行 AI | 全局 DAG 唯一 owner |
| `platform/governance/architecture/架构与治理索引.md` | W7 | 只加导航行，不复制规则 |

## 5. 并行边界与集成顺序

1. W2/W3 与 W4 可并行开发，但 W3 与 W4 都依赖 W2 的 UUIDv7 导出；W5 依赖 W3/W4 的稳定函数签名。
2. W8（发布打包）不得与 W5 同时改 CLI 入口；必须在 W5 合入后另起分支，先抽 Ports/Adapters，再打包。
3. W9 依赖 PR #51 合并；在 #51 合并前只允许设计，不复制 `project-inspect` 实现。
4. W10 以单一 PR 为集成出口；PR 合并前必须核对 base/head SHA、CI 对当前 head 的结果、测试实际运行记录和未验证项。

## 6. 验收门槛

- `npm run typecheck` 通过。
- `node --test platform/public/contracts/project-model/tests/identity.test.ts tooling/workspace/tests/project-manager.test.ts tooling/workspace/tests/manager-cli.test.ts` 全通过。
- `node --test tooling/workspace/tests/*.test.ts` 既有工作区测试不回归。
- `node --test platform/tools/tests/create-product.test.ts` 新增 Manifest 用例通过；原有 profile 用例若受执行环境沙箱限制失败，必须在 CI 复核并如实记录。
- `node platform/tools/check-docs.ts` 通过。
- `node kaiwu.ts workspace --help` / `node kaiwu.ts project templates --json` 可用。
- 设计文档 §15 验收标准逐条核对。

## 7. 收尾检查清单

- [ ] 本专项分支已推送并创建单一 PR，base `main`。
- [ ] PR 当前 head SHA 的 CI 结果已核实。
- [ ] PR #51 状态已复核；若已合并，确认本分支是否需要 rebase（不得把旧 CI 结果当新 head 结果）。
- [ ] 所有新增测试与既有工作区测试结果已记录；未运行项明确列出。
- [ ] 设计文档、DAG、索引、README 与实际实现一致；不把 W8/W9 的 `proposed` 写成已实现。
- [ ] 合并后记录 merge SHA，删除已合并短期分支，更新本 DAG 状态为 `merged`。
