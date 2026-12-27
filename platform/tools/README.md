# Kaiwu 平台工程工具

> 本文是平台工具的入口与状态导航，不是第二份命令规范。具体参数和行为以各工具的 `--help`、源码、测试和 CI 为准。

## 工具边界

- 平台工具使用 TypeScript + ESM；Node 26 是平台开发工具链版本，不是所有产品的生产运行时要求。
- 工具只在开发、检查、生成、迁移和交付阶段运行，不是产品运行时依赖。
- 正式产品拥有独立仓库和生命周期；生成器输出必须位于 Kaiwu 仓库之外。
- 普通任务优先使用根 CLI；只有需要单项能力时才直接调用具体工具。

## 当前入口

| 能力 | 入口 | 职责 |
|---|---|---|
| 平台 CLI | 仓库根 `kaiwu.ts` | 统一路由日常检查、集成/全量验证、产品创建、项目操作和能力资产命令 |
| 工作区与项目管理 CLI | `tooling/workspace/manager/cli.ts`（根 CLI 路由 `workspace`/`project`） | 初始化工作区、登记/移出/迁移项目、校验 Git 边界、有界发现项目、创建/就地初始化/复制独立项目；支持 `--json` 与 `--dry-run`；设计与命令契约见[专项设计](../governance/architecture/专项-Kaiwu工作区与独立项目管理架构.md) |
| 独立产品生成 | `create-product.ts` | 从 `templates/` 的 profile 生成独立项目，并写入 `kaiwu.project.json`（UUIDv7、位置声明、可选 `workspaceRef`）；支持 `node-service` 等 profile，列表以 `--help` 与 `listProductProfiles()` 为准 |
| 能力资产复制与生命周期 | `copy-asset.ts` | 显式复制、检查、diff、升级、卸载；升级/卸载默认只读预览，需 `--apply` 才写入 |
| 能力目录投影 | `asset-catalog.ts` | 从 `资产版本清单.json` 和能力包元数据生成 `能力资产目录.json`；投影不可手工编辑 |
| 统一质量门 | `check-all.ts` | L0 快速、L1 默认、L2 集成、L3 全量；支持项目和步骤范围 |
| 文档检查 | `check-docs.ts` | 检查核心入口与治理/docs 范围内的相对 Markdown 链接，不等于全仓逐文档架构审查 |
| 项目检查 | `check-projects.ts` | 对指定参考项目或全体项目执行项目级检查 |
| 资产一致性 | `check-gate.ts` | 检查资产登记、来源、项目副本与凭证的一致性 |
| 类型检查 | `typecheck.ts` | 对第一方 TypeScript 源码执行显式静态类型检查 |
| 源码库存 | `audit-source-inventory.ts` | 只读统计源码和迁移库存 |
| 项目巡检（只读） | `project-inspect.ts` | 读取 `kaiwu.project.json`、分析 Manifest 并解析 Location；不执行 Manifest 声明命令、不读旧 `project.config.json`、不写文件 |
| 状态快照 | `ops-snapshot.ts` | 生成某一提交/工作区的证据快照，不替代实时 Git 与 CI 状态 |
| 工具自测 | `self-test.ts` | 工具链自检 |
| 会话身份与隔离 worktree | `agent-session.ts`（经 `kaiwu.ts worktree new` / `kaiwu.ts session`） | 由执行 AI 声明软件/版本/模型/会话短码 → 生成规范分支名与独立 worktree，把一个 worktree 一个会话的清单写入 gitdir；门禁校验分支名与 `Agent-*` trailer 一致 |
| 任务认领板（分支即认领） | `task-board.ts`（经 `kaiwu.ts task board/claim`） | 从任务 DAG 解析空位；认领 = 生成 `t<N>` 主题规范分支 + worktree 并推送；`board` 由 DAG + Git 分支派生已认领/未认领，不建新台账 |
| 准入兼容实现 | `admission/*.ts` | 仍消费过渡期准入定义；不是目标架构的最终项目结构标准 |

## 常用命令

从仓库根目录执行：

```bash
node kaiwu.ts --help
node kaiwu.ts check
node kaiwu.ts check --fast
node kaiwu.ts verify --integration
node kaiwu.ts verify --full
node kaiwu.ts product create --id <id> --title "<标题>" --out <仓库外目录>
node kaiwu.ts workspace init <工作区目录> --name "<名称>"
node kaiwu.ts project create <name> --workspace <工作区目录> --json

node platform/tools/asset-catalog.ts --check
node platform/tools/copy-asset.ts   # 无参数时输出用法
node platform/tools/create-product.ts --help
node platform/tools/check-all.ts --list
```

普通开发默认使用 L1；只有需要时才执行 L2 集成或 L3 全量验证。根 `package.json` 是 npm scripts 的唯一命令真源。

## 已确认的迁移债务

### 产品生成器与 project-gate

- `create-product.ts` 生成 `kaiwu.project.json`（S03 `kaiwu.project/1`，平台工具的项目主声明：projectId UUIDv7、工程结构，以及 `metadata['kaiwu.product']` 中的 maturity / role / verificationTargets / projectContext）；`project.config.json`（`kaiwu.product/2`）暂作为 project-gate 仍消费的过渡兼容投影由生成器同源写出，其 `id` 与 Manifest `projectId` 一致，不再是平台工具的项目声明入口。
- `project-context.ts` 与 `check-projects.ts` 优先经 S03 加载校验 `kaiwu.project.json`（身份、上下文入口、成熟度）；只有项目没有 `kaiwu.project.json` 时才只读回退旧 `project.config.json` 并输出 legacy 诊断；存在新声明但无效时不回退。
- project-gate（`0.2.0`，含模板副本 `templates/standalone/assets/project-gate`）仍消费 `project.config.json`；将 project-gate 切为 project-model 薄消费者、退役模板中的 `project.config.json` 与旧 `admission` 消费者是入口收敛的剩余范围，完成前不得宣称 Step 6 全部收口。
- 不能只改 README 或删除项目副本；相关切换必须同步准入定义、生成器、模板、消费者、测试和 CI。

### 旧准入与归档消费者

- `platform/tools/admission/*` 已于 T9 退役（准入改由 `project-gate` 0.5.1 以 S03 声明 + 安全/能力副本校验承担）；`platform/governance/standards/准入定义.json` 现无工具消费者，仅作 transitional-legacy 留档，不能被误读为长期项目架构标准。
- `check-all.ts` 仍调用归档目录中的密钥扫描脚本，并运行归档 D08 契约测试。它们是当前质量门的真实代码消费者；在替换消费者和测试之前，不得删除对应 archive 文件。
- 这些兼容依赖不意味着旧 15/83 物理结构重新成为目标架构；它们只说明相关迁移尚未完成。

## 权威与维护

- 架构边界：根 `AGENTS.md`、`platform/AGENTS.md`、目标架构和适用 ADR。
- 能力版本唯一登记：`platform/governance/standards/资产版本清单.json`。
- 能力目录唯一投影：`platform/governance/standards/能力资产目录.json`，由 `asset-catalog.ts` 生成。
- 项目准入目标：ADR-0075；当前实现仍有上述兼容债务。
- 不因工具目录整齐而改名/搬迁代码；工具文档必须跟实际源码、命令和消费者同步。
