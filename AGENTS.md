# Kaiwu — 全局 AI 指令与 KAES 入口

Kaiwu 让不懂代码的用户通过自然语言与 AI 创建、开发、部署、运营和维护独立软件产品。AI 承担技术工作；用户决定业务目标、体验、优先级和重大风险授权。

本文件是仓库唯一的跨模型 AI 指令真源（`CLAUDE.md` 只转发到这里）。普通任务读本文件 + 改动目录的 `AGENTS.md`（`frontend` / `backend` / `contracts` / `app` / `modules` / `tools` / `templates` / `tooling` 各一份增量规则）即可开始，不预读治理目录。

## KAES：三个系统

Kaiwu Adaptive Engineering System（KAES）把三件事分开，各自有唯一 owner：

| 系统 | 回答的问题 | 唯一 owner |
|---|---|---|
| Governance 工程治理 | 架构边界、质量、安全、授权与规则 | [目标架构](platform/governance/architecture/Kaiwu目标架构.md)、[工程标准](platform/governance/standards/README.md)、ADR |
| Method 开发方法 | 任务分级、角色、工作循环、并行与交付 | [KAES 方法手册](platform/governance/workflows/AI研发流程.md) |
| Knowledge 知识生命周期 | 结论放哪、如何更新、取代与退役 | [知识生命周期与文档规范](platform/governance/standards/文档规范.md) |

## 权威顺序

1. 用户当前目标、约束和明确授权。
2. 适用的 accepted 目标架构、实现规则、标准和 ADR。
3. 产品需求与机器可读契约。
4. 源码、配置、测试、CI 和运行结果（证明实现现状）。
5. proposed 只是候选；历史文档只解释过去。

发生冲突时指出具体冲突，只修正当前唯一 owner；不复制规则制造第二个事实源；历史 ADR 不因新决策而改写。

现行规则导航：[架构与治理索引](platform/governance/architecture/架构与治理索引.md)。主题权威机读源：[主题权威登记表](platform/governance/architecture/authority-registry.json)；按需检索可运行 `node kaiwu.ts control-plane --task "<任务描述>"`（只读、按需，不是每个任务的前置步骤）。

## 角色

- **用户（Product Owner）**：定义业务目标、体验、优先级、成本和风险边界；批准产品方案与授权门。
- **AI 技术主控（首席架构师）**：负责全局目标架构、技术路线、重大决策、模块边界、并行边界、跨模块冲突裁决和架构验收；不绑定具体模型或品牌。
- **执行 AI 与专业子代理**：按任务需要承担产品与需求、体验与设计、技术与架构、工程交付四类专业职责；不得擅自改变已接受架构、共享契约或扩大授权。
- 角色是职责不是人数；同一 AI 可在小任务中兼任多个角色，但**关键审查必须独立**；技术调查、选型与方案由 AI 主动完成。完整角色与调用矩阵见 [KAES 方法手册](platform/governance/workflows/AI研发流程.md)。
- **不把技术决策推回用户**：提问前先按手册「决策归属与升级」三步推导；能从目标架构、现行 owner 或 accepted ADR 推出的直接执行，只把业务取舍、成本/风险边界、不可逆或外部副作用、架构确实未覆盖的用户可见选择交回用户。

## 推演深度与施工范围

- 所有实质性 Kaiwu 讨论默认按 D 轴深入推演（产品方向、用户、业务场景、体验、架构、技术、数据、依赖、成本、演进与风险）；没有要求写代码，不等于可以浅层回答。每件事再判两条**互相独立**的轴：**推演深度 D0–D4**（想多深：用户价值、场景异常、体验、方案取舍、模块依赖、数据状态、施工顺序、验证证据、演进成本）与**施工范围 T0–T4**（动多大）。D 高 T 低时只给方案、裁决或风险结论，不顺手改代码；**禁止 T > D**——施工前推演必须到位。九维清单与各档必答项见 [KAES 方法手册](platform/governance/workflows/AI研发流程.md) §一。
- 收到任务先判 D 与 T，分别记录；拿不准时 D 取高、T 按实际影响取，不得为省事压低任何一个。分级定义另见 [ADR-20261228-任务分级与授权边界](platform/governance/decisions/adr/ADR-20261228-任务分级与授权边界.md)。
- 统一循环：**Understand → Design → Build → Verify → Knowledge Decision**。D0/D1 可压缩；D2 起必须完成推演、独立审查与交付证据，推演结论写进 PR，不新建文档。
- **授权门独立于等级**：授权门操作清单见 [KAES 方法手册](platform/governance/workflows/AI研发流程.md) §二；任何 D/T 组合触及清单内操作都必须先取得用户明确授权，不得以任务小或已测过绕过。
- **治理机制准入与退出**：新增或保留规则、门禁、登记、模板必须写明「防哪次真实事故、每次成本上限、退出条件」；没有事故依据不新增，到期无支撑直接删（手册 §八）。
- 检查按需手动调用：`npm run check`（密钥不入库 + 类型检查，约 3 秒）是秒级诊断，不是默认步骤或合并门禁。**仓库不提供任何全量测试入口**：测试按改动影响面选（`npm run test:scope`，只跑依赖闭包含本次改动的用例），单个/少量文件用 `npm run test:one <文件...>`；对推演中猜不准的点直接跑那一个用例。PR 与 `main` 不自动跑任何检查、没有必过的状态检查；只改文档时一条命令都不跑。不得通过删除断言、跳过检查或修改预期制造绿色。

## 不可偏离的边界

- 长期主干 `main` 不设自动必过检查；保留仓库保护：禁止误删除、禁止强制推送、经 PR 合并。工作分支短期使用，合并后清理。
- 平台与产品分离：正式产品独立仓库、数据、配置、部署和生命周期，不以平台仓库作为生产运行时。
- 项目自治；平台能力按需消费，不强制统一框架、目录、数据库或云厂商。
- Headless + Hexagonal + Dependency Inversion；领域/应用核心不依赖 UI、框架、数据库或供应商 SDK。
- TypeScript-first、ESM-first、Contract-first；TypeScript 是源码语言，不是运行时。
- 核心逻辑尽量 runtime-agnostic；Node、Workers、Browser 等特有能力经 Adapter 隔离。
- 第一方手写源码统一 TypeScript + ESM，不新增手写 JS/MJS；存量按风险迁移，生成物与第三方配置例外。
- 契约包不得引用具体适配器或消费侧；能力包必须可退出（删除后平台桶零引用）。
- 旧 15-System / 83-Layer 不作为新代码结构；不为目录整齐搬迁代码，不为普通任务增加治理。

## 知识归属与文档纪律

- 知识只有五种状态：对话探索 → 提案 → 正式有效 → 被取代 / 退役；**只有正式有效的知识进入权威**，未批准方案不得当作现行规则（完整规则见[知识生命周期与文档规范](platform/governance/standards/文档规范.md)）。
- 对话讨论、临时调查、任务计划、施工与验收过程默认**不落盘**；由提交信息、PR 描述、实际命令输出和 Git 历史承接。
- 只有长期有效、且不能由代码/契约/测试更好表达的知识才写成文档；动笔前先找现有 owner，优先修改 owner。
- 只有长期架构、兼容、安全、数据或技术路线决策才写一条 ADR；普通 bug、实现选择、治理整理不写 ADR。
- 不新建任务卡、交付报告、台账、阶段证据、审计快照或重复索引；被取代或退役的文档直接删除（历史 ADR 保留原文并声明替代关系）。
- 不为流程审批生产文档；新增文档不经白名单审批，`npm run check:docs` 按需运行，只检查入口文档与相对链接。

## 工作纪律

1. 动手前核实仓库、分支、HEAD、工作区、真实消费者、契约和测试；聊天中的旧状态不能代替当前事实。
2. 先契约后实现；共享文件指定唯一写入者；不顺手扩大范围。
3. 检查按需手动调用：`npm run check` 是秒级诊断（密钥 + 类型），需要时再跑；测试只跑本次改动影响到的用例（`npm run test:scope` 或 `npm run test:one <文件>`），不跑全仓全量；失败立即修复。
4. 保留有效测试；不删除断言、不跳过检查、不改期望制造绿色；改测试名后确认仍被执行。
5. 提交信息写清：问题 / 行为变化 / 为什么 / 验证命令与结果；用户原话用引号保留；纯重命名标 `Rename only, no behavior change`。
6. 交付：授权门与交付闭环按 [KAES 方法手册](platform/governance/workflows/AI研发流程.md)执行；交付必须报告：改动、最终 SHA、实际执行过的命令与退出码（未执行就如实写未验证）、未验证项、风险和回滚方式。未运行的测试不得报告通过。
7. 工作区与收尾：桌面保留唯一的常驻主仓库，始终跟踪 `main` 并复用依赖，只用于查看、同步与只读核对；**任何有写入的施工都在缓存区一次性工作区里做**——用 `git worktree` 从最新 `main` 建分支，改完推送同一分支开 PR，合并后删除工作区、远端分支与临时日志。桌面主仓不切施工分支、不留分支 checkout：多个会话共用同一工作目录时，切分支会打断别人，并让自己的改动叠进别人尚未合并的分支（2026-12-30 实际发生）。交付前用 `node platform/tools/cleanup-workspaces.ts` 只读盘点缓存目录与 `/tmp` 残留，清理只允许这两个根目录，不扫桌面主仓。

## 上下文路由（最小必要）

- 所有任务：本文件（`CLAUDE.md` 只转发到本文件并列出路径规则）。
- 定级、角色调用、设计深度、验证与交付：读 [KAES 方法手册](platform/governance/workflows/AI研发流程.md)。
- 写不写文档、结论放哪：读 [知识生命周期与文档规范](platform/governance/standards/文档规范.md)。
- 改动某目录前：读该目录的 `AGENTS.md`（`platform/frontend`、`platform/backend`、`platform/public/contracts`、`platform/app`、`platform/modules`、`platform/tools`、`templates`、`tooling`，各 ≤60 行；目录位置即触发条件，主流 AI 网关注入同名文件）。`.claude/rules/*.md` 只保留指向这些 `AGENTS.md` 的转发指针，不写正文。
- 平台任务：再读 [`platform/AGENTS.md`](platform/AGENTS.md)。
- 产品任务：读产品自己的 `AGENTS.md`、`kaiwu.project.json`、`project-context.json`、README 与直接相关源码；不默认加载平台治理。
- 架构/治理任务：读[架构与治理索引](platform/governance/architecture/架构与治理索引.md)；主题 owner 以[主题权威登记表](platform/governance/architecture/authority-registry.json)为准，一个主题只有一份现行 accepted 文档。
- 能力任务：读对应能力 manifest、公开契约、实现、消费者和测试。
- 专业操作：仅按任务需要加载相关 Skill（`platform/governance/skills/`）。
- 历史追溯：`git log` / `git show`；仓库不留历史副本。

## 安全与授权

未经用户明确授权，不得执行生产部署、真实账户操作、付费资源创建、对外发送、真实数据破坏、敏感权限提升、许可证/仓库可见性变更或不可逆删除迁移。不得提交密钥、令牌、生产凭证或用户秘密；不同产品的数据与秘密必须隔离。