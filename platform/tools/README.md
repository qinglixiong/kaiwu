# Kaiwu 平台工程工具

> 本文是平台工具的入口导航，不是第二份命令规范。具体参数和行为以各工具的 `--help`、源码、测试与手动诊断输出为准。

## 工具边界

- 平台工具使用 TypeScript + ESM；Node 26 是平台开发工具链版本，不是所有产品的生产运行时要求。
- 工具只在开发、检查、生成、迁移和交付阶段运行，不是产品运行时依赖。
- 正式产品拥有独立仓库和生命周期；生成器输出必须位于 Kaiwu 仓库之外。
- 普通任务优先使用根 CLI；只有需要单项能力时才直接调用具体工具。

## 当前入口

| 能力 | 入口 | 职责 |
|---|---|---|
| 平台 CLI | 仓库根 `kaiwu.ts` | 统一路由手动诊断（`check`/`verify`）、产品创建、项目操作和能力资产命令 |
| 工作区与项目管理 CLI | `tooling/workspace/manager/cli.ts`（根 CLI 路由 `workspace`/`project`） | 初始化工作区、登记/移出/迁移项目、校验 Git 边界、有界发现项目、创建/就地初始化/复制独立项目；支持 `--json` 与 `--dry-run` |
| 独立产品生成 | `create-product.ts` | 从 `templates/` 的 profile 生成独立项目，并写入 `kaiwu.project.json`（UUIDv7、位置声明、可选 `workspaceRef`）；模板声明 `kaiwu.platform-deps.json` 时按声明把平台运行时装进 `deps/` 并写锁文件；支持 `node-service` 等 profile，列表以 `--help` 与 `listProductProfiles()` 为准 |
| 平台依赖落盘 | `platform-deps.ts` | 把平台运行时按类别装进项目 `deps/`，写 `kaiwu.deps.lock.json`（版本 + 落盘路径 + 逐文件摘要）；`install` / `verify` / `list`，锁文件是唯一事实源 |
| 运行时资源闭包 | `runtime-bundle.ts` | 按资源层与执行层打包平台运行时并出清单；供 `create-product` 与运行时交付共用 |
| 能力资产复制与生命周期 | `copy-asset.ts` | 显式复制、检查、diff、升级、卸载；升级/卸载默认只读预览，需 `--apply` 才写入 |
| 能力目录投影 | `asset-catalog.ts` | 从 `资产版本清单.json` 和能力包元数据生成 `能力资产目录.json`；投影不可手工编辑 |
| 组合诊断（手动） | `check-all.ts` | 手动诊断工具，不是门禁：固定只跑「密钥不入库 + 类型检查」两项（秒级）；旧 `--fast/--full/--files/--project/--scope` 参数忽略；其余检查按需显式调用 |
| 文档检查 | `check-docs.ts` | 检查入口文档存在、Markdown 相对链接、现行文档内联仓库路径与 ADR 索引覆盖；只扫描 Git 跟踪或未忽略的 Markdown（忽略的生成物不参与）；不限制新增文档、不做文件白名单、ADR 编号或权威登记表校验 |
| 会话状态体检（只读） | `status.ts` | 一次输出分支与主线关系、脏工作区、未合并分支、登记表基线与处置提示；不联网、不改文件 |
| 施工档提示（只读） | `diff-risk.ts` | 按改动面给出 T0–T3 建议档位与依据，供执行者对照，防止自评低估；是提示不是判定，不阻断、不进检查；T4 需人工判断 |
| 主题权威检索 | `control-plane.ts` | 按任务文本只读匹配主题 owner；不再作为文档强制校验的依赖 |
| 项目检查 | `check-projects.ts` | 对指定或全体已登记独立项目执行项目级检查 |
| 资产一致性 | `check-gate.ts`、`check-capabilities.ts` | 检查资产目录、登记、来源、版本、契约面与可退出性 |
| 类型检查 | `typecheck.ts` | 对第一方 TypeScript 源码执行显式静态类型检查 |
| 项目巡检（只读） | `project-inspect.ts` | 读取 `kaiwu.project.json`、分析 Manifest 并解析 Location；不执行声明命令、不写文件 |
| 状态快照 | `ops-snapshot.ts` | 本地数据目录快照、校验恢复与回滚点；不替代实时 Git 与 PR 状态 |
| 执行证据校验 | `evidence-check.ts` | 只读校验 `kaiwu.execution-evidence/1` 与 `kaiwu.authorization-record/1` 记录 |
| 项目上下文 | `project-context.ts` | 只读校验并摘要产品的 `project-context.json` |
| 分支检查（手动） | `branch-guard.ts` | PR 分支基线、合并试算与认领冲突检查（按需显式调用；`npm run hooks:install` 后可挂进提交/推送闸） |
| 提交与推送闸 | `.githooks/pre-commit`、`.githooks/pre-push` | `main` 上直接提交或被直推一律拒绝；提交前落后只提醒，推送前必须基于最新 `origin/main`；安装 `npm run hooks:install` |
| 工作区残留清理 | `cleanup-workspaces.ts` | 只读盘点当前用户的 Kaiwu 缓存工作区与系统临时目录残留；显式 `--apply` / `--apply-all` 才删除，根目录固定，不扫桌面或仓库 |

## 常用命令

从仓库根目录执行：

```bash
node kaiwu.ts --help
node kaiwu.ts check
node kaiwu.ts verify
node kaiwu.ts product create --id <id> --title "<标题>" --out <仓库外目录>
node kaiwu.ts workspace init <工作区目录> --name "<名称>"
node kaiwu.ts project create <name> --workspace <工作区目录> --json

node platform/tools/asset-catalog.ts --check
node platform/tools/copy-asset.ts   # 无参数时输出用法
node platform/tools/create-product.ts --help
node platform/tools/check-all.ts --list
```

没有默认检查或自动门禁：`npm run check`、`npm run test:scope`、`npm run check:docs`、`npm run contracts:check` 与项目检查都是按需手动诊断；需要时按风险选最小相关命令。根 `package.json` 是 npm scripts 的唯一命令真源。

`npm run test:scope` 的退出码：0 = 无改动 / 纯文档改动 / 选中测试全过；1 = 选中测试失败；2 = 参数错误；**3 = 有代码改动但没有任何测试覆盖**——此时它不跑测试直接返回，并列出未被覆盖的文件。3 是「未测」，不是「失败」：需要人工判断该改动是否真的无需测试，或补上测试。它也不构成合并门禁。

## 权威与维护

- 架构边界：根 `AGENTS.md`、`platform/AGENTS.md`、目标架构和适用 ADR。
- 能力版本唯一登记：`platform/governance/standards/资产版本清单.json`。
- 能力目录唯一投影：`platform/governance/standards/能力资产目录.json`，由 `asset-catalog.ts` 生成。
- 项目准入目标：ADR-0075；`project-gate` 是随产品分发的项目级准入包。
- 不因工具目录整齐而改名/搬迁代码；工具文档必须跟实际源码、命令和消费者同步。
