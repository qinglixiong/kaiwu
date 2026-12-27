# Kaiwu 全局建设任务 DAG

> 状态：当前执行入口。核对基线：`main` @ `93c096173602f22e9400d033f375b16d833f3c1a`（2026-12-28，PR #112 T12 A2b 契约包与 PR #114 T12 回写均已合入；合入后以 GitHub `main` HEAD 为准）。
> 本文只维护跨体系阶段、当前可认领工作包、依赖与集成出口。体系目标/顺序以[全平台总体体系架构与分阶段建设总蓝图](../architecture/Kaiwu全平台总体体系架构与分阶段建设总蓝图.md)为准；字段和行为以[架构与治理索引](../architecture/架构与治理索引.md)指向的唯一领域 owner 为准；代码、测试和 CI 才是实现事实。
> 不在本文件重写领域设计，不另建平行任务清单。细节缺失时，先补对应领域 owner，再把任务设为 `ready`。

## 1. 权威与状态规则

1. 蓝图拥有 S01–S13 的职责边界、体系依赖和 Phase 0–8 顺序。
2. 领域设计文档拥有本领域字段、算法、状态、安全不变量和验收语义；索引只导航。
3. 本 DAG 拥有跨体系工作包 ID、依赖、负责人入口、当前状态和集成出口。Issue/PR 负责单次执行讨论，不创建第二份状态表。
4. GitHub PR、当前 head SHA 和 CI 是远端状态事实。本 DAG 的时间戳与 SHA 是最近核实快照；不得沿用旧快照声称当前通过。
5. 状态仅使用流程标准定义的 `proposed / ready / in_progress / integrating / blocked / accepted / merged / closed`。任务认领仍由 `node kaiwu.ts task claim` 和规范分支完成；只有本文件任务表的 `T#` 可认领。

## 2. 全平台阶段与体系现状

以下是施工顺序和阶段门，不是每个体系的第二份详细设计。现状只说已核实的最小事实；“有实现”不等于体系验收完成。

| 阶段 | 覆盖体系 | 当前入口/事实 | 进入下一阶段的门 |
|---|---|---|---|
| P0 总体基线 | S01–S13 | accepted 总蓝图；当前 `main` 已合入 A2a（PR #99）、控制面 L0–L5（PR #100/#102/#104/#105/#106/#107）与统一应用（PR #82/#103） | 依赖、领域 owner、主线和在途 PR 以本 DAG 核实并持续更新 |
| P1 工程语义与能力契约 | S03、S04 | Project/Workspace Model、Capability Contract、execution-evidence、Host Capability A2a 已在 main | 以真实消费者与跨实现证据确认契约被单轨消费；不能只以包/单测存在判整体系完成 |
| P2 可移植核心与宿主绑定 | S05、S06 | **已完成（2026-12-27，T11 / PR #110）**：select 首个闭环落地 S05 纯状态机 core + S06 React/Vue 注入式绑定 + 共享 conformance + clean consumer 可移植性验证；配套 storage-port、file/sqlite/web store 作为 Port/Binding 输入 | 已满足：同一 conformance suite 在 core 与 React/Vue 真实宿主一致通过，core 无框架/宿主 import，消费者脱离平台路径可构建；后续 S05/S06 扩展沿用此门，S09/S13 P3（T12 A2b）已解锁 |
| P3 Profile 与目标 | S03、S09、S13 | `profiles/`、profile registry、host-capability 已存在；S13 A2a（#99）与 A2b（**已完成 2026-12-27，T12 / PR #112**：`contracts/deployment/**` 9 份 Schema、摘要/校验/授权/状态机/链校验/投影、SM/TA/EV 矩阵 66 测试）已合入；A3 需另行授权/排期 | A2b 纯契约与记录逻辑已闭环；A3 适配器与 dry-run 通过后仍需独立非生产授权才可真实部署；Profile/Target、能力兼容与执行目标引用边界在真实消费者中闭环 |
| P4 前后端资产 | S07、S08 | frontend 资产、存储适配器已存在 | 体验/Provider 资产具有稳定契约、conformance 与真实消费者证据；不为无消费者的服务铺全套抽象 |
| P5 资产生命周期 | S10 | copy/diff/upgrade/uninstall、catalog 与版本清单已存在 | provenance、兼容、安装升级退出和恢复证据走同一交付路径 |
| P6 外部项目内化 | S11 | 有专业流程资料；当前实现闭环未在本轮确认 | 输入、评估、去向、保真和拒绝结果可追溯，形成至少一个经验证的内化案例 |
| P7 用户创造与 AI 工程 | S01、S02、S12 | Studio 和 Project Context/Execution Evidence 已有实现种子；统一应用与五区架构已由 PR #82 合入（Owner），PR #103 落地应用骨架；AI 开发控制面 L0–L5 已落地（主题权威登记表、control-plane 入口、分支基线门禁、产品自带 `ai-dev-control-plane` 能力包与产品门禁） | 用户意图、草稿/批准、任务上下文、AI 执行与证据闭环；用户批准不得由 AI 推断 |
| P8 产品交付与运行 | S13（全体系集成） | A2a（#99）与 A2b（T12 / PR #112）已合入；A3（部署适配器资产 + 只读 delivery CLI + 脱敏证据）尚未完成 | A2b 纯契约/记录逻辑已通过；A3 仍须独立非生产授权，生产操作不在默认施工范围 |

### 2.1 S01–S13 领域 owner 导航

| 体系 | 唯一领域入口 |
|---|---|
| S01 产品认知与形成 | [软件创造体系与工程协作总体架构](../architecture/Kaiwu普通用户软件创造体系与平台产品工程协作总体架构.md) |
| S02 Studio 工作区 | [Project Studio 架构](../architecture/Project-Studio普通用户项目认知与平台能力工作区架构.md)；应用形态见[Studio、开发者控制台与 CLI 设计](../architecture/Studio-开发者控制台-CLI产品形态与协作设计.md) |
| S03 工程语义与项目模型 | [S03/S04 统一工程语义与能力契约详细设计](../architecture/第一轮-S03-S04-统一工程语义与能力契约详细设计.md) |
| S04 能力语义与契约 | [S03/S04 统一工程语义与能力契约详细设计](../architecture/第一轮-S03-S04-统一工程语义与能力契约详细设计.md) |
| S05 可移植核心、S06 Binding | [可移植核心与宿主绑定架构](../architecture/平台可移植核心与宿主绑定架构.md)；首批实现边界由 Port、Adapter 契约与 conformance suite 证明 |
| S07 前端体验 | [前端产品体验与资产交付架构](../architecture/前端产品体验与资产交付架构.md) |
| S08 后端、数据与集成 | [全局目标架构审计与施工总规划](../architecture/Kaiwu全局目标架构审计与施工总规划-2026-12-27.md) 的 D9–D11 仅作规划输入；落地以已登记 Port/Adapter 契约和真实消费者为准 |
| S09 Profile / Technology Target | [全平台总蓝图 §10](../architecture/Kaiwu全平台总体体系架构与分阶段建设总蓝图.md)；机器行为以 profile registry、manifest 和测试为准 |
| S10 资产生命周期 | [能力资产使用与升级流程](./能力资产使用与升级.md)；机器事实以 asset catalog、版本清单和工具为准 |
| S11 外部项目内化 | [内化 Skill](../skills/内化/SKILL.md)；系统目标与阶段顺序见全平台总蓝图 §12/Phase 6 |
| S12 AI 工程与协作 | [统一 AI 研发、验证与交付流程](./统一AI研发施工验证与交付流程目标版.md)；Context/Evidence 契约以对应契约包为准 |
| S13 交付与运行 | [应用运行时与部署交付专项架构](../architecture/专项-应用运行时与部署交付架构.md) 与 [ADR-0078](../decisions/adr/ADR-0078-应用交付模型与部署记录可信性边界.md) |

## 3. 已完成基线与在途外部 PR

- 本轮核对 `main` 基线：`93c096173602f22e9400d033f375b16d833f3c1a`。PR #114 已合入 T12 合并回写与 A2b 实现落点同步；最新代码合入 PR #112（T12 / A2b：`platform/public/contracts/deployment/**` 契约包与纯函数验证闭环，head `a2250b779addffa7b4bad1ca5a983db83b4dc61a`；PR head 与合并后 `main` 的 `check` 均通过）。此前：#110 T11 select 可移植核心 + React/Vue 宿主绑定 + 共享 conformance + clean consumer 验证（合并 `6c5de92387487d02b517b5fc670957d24ab0491f`）；#99 A2a Host Capability；#100/#102/#104 控制面第一批→L4 分支基线与认领冲突门禁；#105/#106/#107 控制面 L5 产品化；#82/#103 统一应用与五区 Shell 骨架。A3（真实 Provider 适配器与只读 delivery CLI）尚未启动；V2/V3 真实部署仍需单独授权。
- PR #101（本 DAG 收敛与 S05/S06 owner 设计 T10）经集成回合入 main；#54（开放任务池流程）、#53（W8 CLI 独立分发架构）仍为 Draft/open 待审提案，不改变本 DAG 或 accepted 架构。重新纳入施工前，必须按当前 main 复核冲突、规范一致性、CI 和 owner；重复任务状态不能从 PR 正文抄回 DAG。
- 历史 T1–T9 工作包已合入。为保持 `task-board` 既有公开 ID 和历史依赖查询，表内保留最小 merged 行，不保留过期的逐任务施工细节。

## 4. 当前工作包（唯一可认领表）

工作包必须直接引用现有领域设计。实现范围跨共享登记文件时由集成主控单写；执行者不得自行扩展到相邻体系。

| 包 | 体系 | 目标 | 写范围 | 依赖 | 负责人 | 状态 | 验收/集成出口 |
|---|---|---|---|---|---|---|---|
| **T1** | S03/S04/S09 | Project Model 入口单轨化 | `platform/tools/`、`templates/` | — | historical | merged | 历史包已合入；详见 Git 历史 |
| **T2** | S03/S04 | Project Model core / Node loader 分层 | `platform/public/contracts/project-model/**` | T6 | historical | merged | 历史包已合入；详见 Git 历史 |
| **T3** | S08/S10 | 存储 Port 契约与适配器 conformance | `platform/public/contracts/storage-port/**`、存储 adapters | — | historical | merged | 历史包已合入；保留存储 Port ID 供下游依赖查询 |
| **T4** | S07 | 前端体验证据最小闭环 | `platform/frontend/**` | — | historical | merged | 历史包已合入；详见 Git 历史 |
| **T5** | S12 | 执行证据校验器与授权记录 | `platform/public/contracts/execution-evidence/**`、`platform/tools/evidence-check.ts` | — | historical | merged | 历史包已合入；详见 Git 历史 |
| **T6** | S10/S12 | 质量门与测试 fixture 解耦 | `platform/tools/`、相关 tests | — | historical | merged | 历史包已合入；详见 Git 历史 |
| **T7** | S01/S02 | 本地 Studio MVP 种子 | `platform/studio/**`、`kaiwu.ts` | — | historical | merged | 历史包已合入；详见 Git 历史 |
| **T8** | S05/S06 | Node/Web 存储 Port 双宿主种子 | `platform/public/contracts/storage-port/**`、`platform/backend/adapters/web-store/**` | T3 | historical | merged | 历史包已合入；它是 P2 输入，不等于 S05/S06 阶段验收 |
| **T9** | S03/S04/S09 | project-gate 消费 Project Model | `platform/public/test-suites/project-gate/**`、templates | T1 | historical | merged | 历史包已合入；详见 Git 历史 |
| **T10** | S05/S06 | 为首个可移植核心 + 多宿主 Binding 闭环冻结唯一详细设计，补齐当前体系 owner 缺口 | 新增 `platform/governance/architecture/平台可移植核心与宿主绑定架构.md`；`架构与治理索引.md` 仅增加该 owner 导航 | P1 契约基座；全平台总蓝图 §7、Phase 2；现有 select、storage-port、web-store、binding 代码 | 主控 | merged | 设计已合入 main 并在 `authority-registry.json` 登记主题 `portable-core-host-binding`；T11 已实现并合入 |
| **T11** | S05/S06 | 实现 T10 冻结的可移植核心与多宿主验证闭环 | 只写 T10 设计列明的 core、bindings、共享 conformance fixtures 与 evidence；global registry 由集成主控单写 | T10 merged | 主控 | merged | PR #110 合入（`6c5de92387487d02b517b5fc670957d24ab0491f`）：core/React/Vue 共享 vectors 在真实宿主一致通过、core 无框架/host import、clean consumer 临时副本独立构建运行、select 升 0.2.0 且无障碍缺口移出 baseline；PR head `705d0dbf` 与合并后 `main` 的 `check` 通过，PR `frontend-evidence` 通过 |
| **T12** | S09/S13（A2b） | 交付 Release/Deployment/Cleanup/Authorization/Record 契约与纯函数验证闭环；不含 Provider 部署 | `platform/public/contracts/deployment/**`；类型生成登记、资产目录/版本清单由集成主控单写 | T11 merged；PR #99 已合入；专项架构 §4、§6–8 与 ADR-0078 | 主控 | merged | PR #112 合入（`63de70800902f3393b91134db14349028d682deb`，head `a2250b779addffa7b4bad1ca5a983db83b4dc61a`）：9 份业务 Schema + 公共定义/版本状态，摘要/校验/授权/状态机/链校验/投影纯函数，SM-01..22/TA-01..21/EV-01..10 共 66 测试通过，unknown/unauthorized/未验证证据 fail-closed；PR head 与合并后 `main` 的 `check`、PR `frontend-evidence` 通过；未执行真实 host 操作；实现语义见 `platform/public/contracts/deployment/README.md` |
| **T13** | S13（A3a） | 交付首个部署适配器资产 `deploy-adapter-cloudflare`：描述资产（`adapter.json` + `host-capability.json`）、纯函数 plan/planCleanup、可注入 host runner 的 executeStep、CLI、fake-host 故障注入与权限/凭据静态一致性测试；不含 V2/V3 真实部署 | `platform/public/deploy-adapters/**`；`kaiwu.project.json` 新增 `platform-deploy-adapters` location；类型生成/资产目录/版本清单由集成主控单写 | T12 merged；PR #99 已合入；专项架构 §8.2、§8.5、§10 V1/V4、§12 A3a、ADR-0078 | open（自领） | ready | `adapter.json` 符合 `kaiwu.deploy-adapter/1`、`host-capability.json` 摘要校验通过；资产 self-contained source copy、无真实凭据/网络调用；plan 纯函数确定性输出 steps 且所有 op ∈ permissionCatalog、credentialRequirements 覆盖全部权限；fake-host 注入覆盖取消/超时/host 错误/授权拒绝/清理失败与回滚失败恢复路径；CLI 无网络 dry-run；契约/准入/定向 tests/check-all 通过；不执行真实 host 操作；登记资产清单与目录并新增 location |

**T13 任务卡边界：**

- 允许：`platform/public/deploy-adapters/deploy-adapter-cloudflare/**`（`adapter.json`、`host-capability.json`、`src/`、`tests/`、`README.md`、`contract.d.ts`/capability 元数据）；`kaiwu.project.json` 新增 location；`资产版本清单.json`/`能力资产目录.json` 由集成主控登记。
- 禁止：修改 `deployment`/`host-capability`/`project-model` 既有契约 Schema（只读消费）；真实 Provider SDK、凭据、网络调用或真实部署；修改 Control Center 或其他产品仓库；修改 `platform/profiles/**`、`templates/**`；新建正式示例仓库。
- 集成命令：`npm run contracts:check`、`node platform/tools/check-capabilities.ts`、`node platform/tools/check-all.ts`、deploy-adapters 定向测试，并核对 PR head SHA 的 GitHub CI。

## 5. 依赖和协作规则

1. 严格按蓝图 Phase 0–8 推进；只有明确独立的契约或调查工作可以并行，不能因并行而越过前置体系验收。
2. 每个 `T#` 一条规范分支/一个独立 worktree/一个实现写者；只读审查、测试发现可以并行。共享 JSON/schema registry、生成器、catalog、DAG 由集成主控单写。
3. 有任务语义、边界或验收歧义时，先回写领域 owner；DAG 只收敛依赖和状态，不以新增附件解决同一规则的多个版本。
4. task claim 仅认领表内 `ready` 且依赖满足的 T#。完成由当前 head SHA、实跑命令、CI 和 review 证据证明；集成后把状态写为 `merged` 并更新 main SHA。
5. `A3` 真实非生产部署需要单独授权，必须限定 provider/account/environment、资源预算、凭据范围、清理责任和停止条件；没有授权时只允许契约、fake adapter 与 dry-run。

## 6. 更新规则

每次只在这份 DAG 更新全局包状态；体系设计变化回写对应领域 owner；总边界或阶段依赖变化回到总蓝图/ADR。合并后清理过时快照，不保留另一张“当前工作表”。更新任何日期、SHA、PR 或 CI 状态前先读取 GitHub 最新事实；没有核实就标 `unknown`，不得推断为成功。
