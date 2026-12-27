# Kaiwu 平台工程工具

> 本文是平台工具的入口导航，不是第二份命令规范。具体参数和行为以各工具的 `--help`、源码、测试和 CI 为准。

## 工具边界

- 平台工具使用 TypeScript + ESM；Node 26 是平台开发工具链版本，不是所有产品的生产运行时要求。
- 工具只在开发、检查、生成、迁移和交付阶段运行，不是产品运行时依赖。
- 正式产品拥有独立仓库和生命周期；生成器输出必须位于 Kaiwu 仓库之外。
- 普通任务优先使用根 CLI；只有需要单项能力时才直接调用具体工具。

## 当前入口

| 能力 | 入口 | 职责 |
|---|---|---|
| 平台 CLI | 仓库根 `kaiwu.ts` | 统一路由日常检查、集成/全量验证、产品创建、项目操作和能力资产命令 |
| 工作区与项目管理 CLI | `tooling/workspace/manager/cli.ts`（根 CLI 路由 `workspace`/`project`） | 初始化工作区、登记/移出/迁移项目、校验 Git 边界、有界发现项目、创建/就地初始化/复制独立项目；支持 `--json` 与 `--dry-run` |
| 独立产品生成 | `create-product.ts` | 从 `templates/` 的 profile 生成独立项目，并写入 `kaiwu.project.json`（UUIDv7、位置声明、可选 `workspaceRef`）；支持 `node-service` 等 profile，列表以 `--help` 与 `listProductProfiles()` 为准 |
| 能力资产复制与生命周期 | `copy-asset.ts` | 显式复制、检查、diff、升级、卸载；升级/卸载默认只读预览，需 `--apply` 才写入 |
| 能力目录投影 | `asset-catalog.ts` | 从 `资产版本清单.json` 和能力包元数据生成 `能力资产目录.json`；投影不可手工编辑 |
| 统一质量门 | `check-all.ts` | L0 快速、L1（含契约类型与 Schema 校验）、L3 全量（含已登记独立项目）；支持项目、步骤范围与 `--files` 变更清单影响范围（依据真实依赖图选测，未知路径回退完整 L1） |
| 变更影响映射 | `check-impact.ts` | 由能力包 manifest 依赖与源码/测试相对导入构建依赖图，把变更文件映射为受影响测试；供 `check-all.ts --files` 使用 |
| 文档检查 | `check-docs.ts` | 入口、相对链接、治理文件显式允许清单、ADR 命名与主题权威登记表 |
| 主题权威检索 | `control-plane.ts` | 按任务文本只读匹配主题 owner；`check-docs` 复用其登记表校验 |
| 项目检查 | `check-projects.ts` | 对指定或全体已登记独立项目执行项目级检查 |
| 资产一致性 | `check-gate.ts`、`check-capabilities.ts` | 检查资产目录、登记、来源、版本、契约面与可退出性 |
| 类型检查 | `typecheck.ts` | 对第一方 TypeScript 源码执行显式静态类型检查 |
| 源码库存 | `audit-source-inventory.ts` | 只读统计源码和迁移库存 |
| 项目巡检（只读） | `project-inspect.ts` | 读取 `kaiwu.project.json`、分析 Manifest 并解析 Location；不执行声明命令、不写文件 |
| 状态快照 | `ops-snapshot.ts` | 本地数据目录快照、校验恢复与回滚点；不替代实时 Git 与 CI 状态 |
| 执行证据校验 | `evidence-check.ts` | 只读校验 `kaiwu.execution-evidence/1` 与 `kaiwu.authorization-record/1` 记录 |
| 项目上下文 | `project-context.ts` | 只读校验并摘要产品的 `project-context.json` |
| 门禁辅助 | `branch-guard.ts` | PR 分支基线、合并试算与认领冲突检查（CI 使用） |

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

## 权威与维护

- 架构边界：根 `AGENTS.md`、`platform/AGENTS.md`、目标架构和适用 ADR。
- 能力版本唯一登记：`platform/governance/standards/资产版本清单.json`。
- 能力目录唯一投影：`platform/governance/standards/能力资产目录.json`，由 `asset-catalog.ts` 生成。
- 项目准入目标：ADR-0075；`project-gate` 是随产品分发的项目级准入包。
- 不因工具目录整齐而改名/搬迁代码；工具文档必须跟实际源码、命令和消费者同步。
