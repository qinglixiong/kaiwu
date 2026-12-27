# Kaiwu 全局建设任务 DAG

> 状态：当前施工基线（2026-12-27）
> 用途：按[统一 AI 研发、验证与交付流程](./统一AI研发施工验证与交付流程目标版.md) §2，为跨模块、跨 PR、多支线工作维护唯一的全局依赖 DAG。本文只记录目标、依赖、工作包、状态和集成出口，不替代各任务的详细设计、PR 实时状态或 CI 结果。
> 更新规则：状态变化、拆分/合并工作包、依赖变化或集成出口变化时更新本文；同一工作包不在别处复制第二份状态表。`merged` 与 CI 结果以 GitHub 实时状态为准，本文只记录最近一次核实快照。

## 1. 当前主线快照

核实时间：2026-12-27 02:00（GMT+8）。

- 长期主线：`main`，本地/远端 HEAD 为 `2922fb6d`（全局收口合并：PR #50/#51、工作区与独立项目管理、执行会话身份机制、全局架构审计与施工规划）。
- 开放 PR：0；远端分支：仅 `main`；临时 worktree 与过时本地分支已清理。
- 历史节点（§2 的 P1-*、W0–W10、会话身份机制）已全部 `merged`；本表保留为专项记录。`W8/W9`（发布打包、S03/S04 消费本地层）仍未完成，归入 §8 新分配。
- 当前活跃工作包与负责人见 §8「全平台工作包分配（2026-12-27 02:00）」；本节之后的旧状态表不再代表当前待办。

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


## 8. 全平台工作包分配（2026-12-27 02:00，技术主控指派）

> 基线：`main` @ `3adac7b5`。架构/契约文档已基本齐备，当前瓶颈从"写设计"转为"可验证的实现补齐"。
> 原则：一个包 = 一个执行会话 = 一个规范分支 + 独立 worktree；范围之外的共享文件（`platform/tools/README.md`、`架构与治理索引.md`、`资产版本清单.json`/`能力资产目录.json` 除非包内注明）由主控集成时统一回写。提交必须带 `Agent-Client / Agent-Model / Agent-Session`。

### 8.0 认领机制（分支即认领，git 即事实；不靠人工派单）

- **看空位**：`node kaiwu.ts task board`（`--json` 给 AI 解析、`--free` 只列未认领；先 `git fetch` 更准）。
- **认领**：`node kaiwu.ts task claim <T#> --type feat --topic <slug> --client <软件> --client-version <版本> --model <模型> --session <标签>`。
  命令先检查该任务没有既有认领分支，再创建 `feat/t<N>-<slug>--<client>_<model>--<YYYYMMDD>-<sid6>` 分支与独立 worktree 并推送认领分支。
- **认领状态从分支派生**：主题以 `t<N>` 开头的规范分支存在（本地或 `origin`）= 已认领；同一任务已有认领分支时 CLI 拒绝重复认领。表格"负责人"列只是保留/依赖说明，不作为派单依据；不要手工改状态来抢单。
- **完成与释放**：执行会话完成→回报分支/SHA/实测证据→集成者合入 `main` 并删除分支（释放/归档）；未合入前不得删他人认领分支。

| 包 | 体系 | 目标 | 写范围（唯一写入者） | 依赖 | 负责人 | 状态 | 验收（必须实跑） |
|---|---|---|---|---|---|---|---|
| **T1** | S03/S04/S09 | Step 6 入口收敛：项目声明单轨化、旧入口退役 | `platform/tools/project-context.ts`、`create-product.ts`、`check-projects.ts`、`platform/tools/admission/*`、`templates/standalone/**`、`templates/profiles/**` | — | open（自领；主控优先） | merged | `kaiwu.project.json` 成为唯一项目声明入口（legacy 仅只读诊断）；`project-context`/`check-projects` 消费新模型；`create-product` clean-checkout 生成→build/typecheck/test/check 全过；相关单测新增；`npm test` 中非沙箱失败为 0 |
| **T3** | S08/S10 | 存储 Port 契约 + Conformance + 两适配器对齐 | 新增 `platform/public/contracts/storage-port/**`；`platform/backend/adapters/{file-store,sqlite-store}/**`；`platform/governance/standards/资产版本清单.json` + 重新生成 `能力资产目录.json` | — | open（自领） | merged | 同一 conformance suite 对 file-store、sqlite-store 100% pass；适配器是 Port 的实现；`npm test` 新增用例通过；版本登记一致（`asset-catalog.ts --check`） |
| **T4** | S07 | 前端体验证据最小闭环 | `platform/frontend/**`（测试、证据脚本、manifest 增加成熟度/证据字段） | — | open（自领） | merged | 现有 11 包至少具备浏览器冒烟 + 双视口 + 无障碍/视觉断言的可重复脚本并接入测试或独立 CI job；README 成熟度只按证据标注；不把无证据包标 stable |
| **T5** | S12 | 执行证据校验器 + 授权记录契约 | `platform/public/contracts/execution-evidence/**`；新增 `platform/tools/evidence-check.ts` + `platform/tools/tests/evidence-check.test.ts`（不动 `check-all.ts`） | — | open（自领） | merged | 校验器拒绝"声称 CI passed 但无 head SHA / 无命令结果"的证据；授权记录缺 `approvedBy`/范围/时限被拒；契约测试与 CLI 测试通过 |
| **T6** | D11/D13 | 质量门去归档化 + 测试 fixture 解耦 | `platform/tools/check-all.ts`、新增活跃 `check-secrets` 实现替换对 `archive/` 脚本的调用、`platform/public/test-suites/project-gate/tests/uninstall.test.ts`、`tooling/workspace/tests/autonomy.test.ts`（只改 fixture 构造，不删断言） | — | open（自领） | merged | `check-all --list/--fast/默认` 不再调用 `archive/` 路径；注入测试密钥必失败；全量测试不再直接 copy 仓库内 `admission.json` 原文件（沙箱/只读环境可跑）；旧归档文件保留只读 |
| **T7** | S01/S02 | Project Studio 内嵌本地 MVP（平台仓库内 `platform/studio/**` + `node kaiwu.ts studio`） | `platform/studio/**`、`kaiwu.ts`、`platform/tools/tests/studio.test.ts`、架构定位文档 | — | open（自领） | merged | 本地启动无账号；能力目录真实读取；需求→未批准草稿→显式批准→创建独立项目→自动发现项目详情；`studio.test.ts` 全过 |
| **T8** | S05/S06 | Phase 2 Portable Core + 双宿主 Binding 最小闭环 | `platform/public/contracts/storage-port/**`（浏览器宿主适配）、新增 `platform/backend/adapters/web-store/**`、`platform/governance/standards/资产版本清单.json` + 重新生成 `能力资产目录.json` | T3 | open（依赖 T3 完成） | merged | 同一能力在 Node 与浏览器/Web 宿主跑同一 conformance suite 全过 |
| **T9** | S03/S04/S09 | project-gate 完整切 S03 薄消费者 + 退役 project.config.json 投影与旧 admission/* | `platform/public/test-suites/project-gate/**`、`templates/standalone/assets/project-gate/**`、`templates/**/project.config.json.tpl`、`platform/tools/admission/**`、`platform/governance/standards/资产版本清单.json`+`能力资产目录.json` | —（T1 已 merged） | open（自领） | merged | gate 以随资产携带的 S03 校验核心 + product 契约做薄校验；新模板不再写 project.config.json；旧 admission/* 退役；9 个外部独立产品影响清单与迁移/兼容验证；`npm test`/生成器 clean-checkout 全过 |
| **T2** | D4/D5 | 契约包 core/loader 分层 + runtime 中立导入门禁 | `platform/public/contracts/project-model/src/**` 拆 pure core 与 Node loader；门禁脚本（`check-all.ts` 新步骤由主控在 T6 合并后统一接入） | —（T6 已 merged） | open（T6 合并后） | merged | core 子路径 0 个 `node:*` 导入且门禁可拒绝违规注入；旧入口兼容；测试全过 |

### 8.1 并行与冲突规则

1. **可立即并行**：T1（主控）、T3、T4、T5、T6、T7 的写范围互不重叠；同一时间一个包只允许一个执行会话写入。
2. **禁止触碰**：不属于本包的目录；`platform/governance/architecture/架构与治理索引.md`、`platform/tools/README.md`、`platform/governance/workflows/全局建设任务DAG.md`（主控统一回写）；其他会话的 worktree/分支。
3. **认领与身份**：开工前在仓库根执行
   `node kaiwu.ts task claim <T#> --type feat --topic <slug> --client <软件> --client-version <版本> --model <模型> --session <会话标签>`
   （自动校验未被认领、建规范分支/独立 worktree、推送认领分支）；非 DAG 任务用 `node kaiwu.ts worktree new ...`。提交带 `Agent-Client` / `Agent-Model` / `Agent-Session` trailer；`node kaiwu.ts check` 通过才算交付。
4. **交付方式**：执行会话完成本包后向主控报告（分支、HEAD SHA、实际命令与退出码、未验证项、风险回滚）；主控在 `main` 线性集成、统一跑门禁、删分支；执行会话不得自行改写 main 或合并相邻包。
5. **禁止使用需要用户点击确认的 GitHub 表单/PR 写工具**：用户全程由 AI 驱动，集成统一走 git（推送/删除分支），不要求用户手动点确认。
6. **优先级**：T1–T9 全部 merged，§8 这一批工作包已清空；下一批（S05/S06 剩余阶段、前端资产内化收敛、后端能力补齐）待主控按体系分层重新划包后再认领。
