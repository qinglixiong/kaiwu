# Kaiwu 平台工程工具

> 状态：active / 工具入口与成熟度导航
> 本文是工具目录的唯一说明入口；每个工具的 CLI 帮助和测试仍是行为事实来源。

## 1. 工具职责

| 工具 | 入口 | 职责 | 当前状态 |
|---|---|---|---|
| 平台 CLI | 仓库根 `kaiwu.mjs` | check、verify、项目/工具入口编排 | 现存第一方 MJS，按 ADR-0073 迁移 |
| 独立产品生成器 | `create-product.mjs` | 从模板生成平台仓库外的独立产品 checkout | transitional：目前只支持 Node service 模板，模板含第一方 MJS 入口/测试及旧 project-gate |
| 能力资产复制 | `copy-asset.mjs` | 显式复制、检查、diff、升级、卸载能力资产 | 当前可用入口；MJS 实现迁移中 |
| 能力资产目录生成 | `asset-catalog.mjs` | 从版本清单和能力包元数据生成目录投影 | 当前生成器；输出不可手工编辑 |
| 项目准入 | `admission/` | 项目与平台能力资产的准入检查 | transitional：仍读取旧固定目录/深度/文件数定义，需按 ADR-0075 迁移 |
| 文档检查 | `check-docs.mjs` | 文档链接、状态和结构基础检查 | 当前工程检查；不替代逐文档架构审查 |
| 项目检查 | `check-projects.mjs` | 选择性检查参考项目 | 按 ADR-0074 只在受影响范围执行 |
| 完整检查 | `check-all.mjs`、`check-gate.mjs` | 里程碑全量验证和质量门 | L3 显式使用，不是普通改动默认命令 |
| 运维快照 | `ops-snapshot.mjs` | 生成当前仓库/工作区状态快照 | 只作证据，不替代实时 Git/CI 状态 |
| 源码审计 | `audit-source-inventory.mjs` | 源码与迁移库存 | 审计工具，不是运行时 |
| 自测 | `self-test.mjs` | 工具自检 | 以实际测试结果为准 |

## 2. 当前唯一事实源

- 能力版本登记：`platform/governance/standards/资产版本清单.json`。
- 能力目录投影：`platform/governance/standards/能力资产目录.json`，由 `asset-catalog.mjs` 生成。
- 当前准入政策目标：ADR-0075。
- 旧准入机器定义：`platform/governance/standards/准入定义.json`，已标记 `transitional-legacy`；其中固定项目目录、MJS 入口、禁止目录名、深度、文件数和行数规则不是新架构。
- 平台/产品和能力交付边界：ADR-0071、ADR-0075 及架构索引。
- 第一方源码语言：ADR-0073；Node 工具链版本范围见 ADR-0072。

## 3. 当前重要迁移阻塞

### 独立产品生成器

`create-product.mjs` 当前只生成 `node-service`，输出路径必须在 Kaiwu 仓库外。当前模板含 `build.mjs`、`check.mjs`、`server.mjs`、`.mjs` 测试、旧 `project-gate 0.1.2` 复制资产和 `kaiwu.product/1` 项目声明。它虽包含 TypeScript 业务源码和静态类型检查配置，但仍不符合 ADR-0073 的第一方源码统一要求；旧声明与 gate 也未完成 ADR-0075 迁移，会把已取代的固定目录准入带给新产品。

在模板和生成器完成以下迁移前，不得把当前模板描述为最终合规的通用产品创建能力：
1. 生成的第一方维护源码、构建/检查脚本和测试统一 TypeScript；
2. Node 26 工具链和 Node 产品运行时明确分开；Node service 只是一个具体模板，不是所有产品的默认运行时；
3. 移除旧 project-gate 0.1.2，接入符合 ADR-0075 的准入/验证；
4. 不把固定目录、目录深度、文件数量或源码行数作为产品准入条件；
5. 生成后在干净独立 checkout 验证安装、typecheck、构建、测试和运行；
6. 生成产物不引用 Kaiwu 平台仓库私有路径。

### 项目准入

`准入定义.json` 当前仍被 `platform/tools/admission/*.mjs` 和复制到项目的 `project-gate` 读取。只改 JSON 或 README 不会改变门禁行为。必须一起迁移定义、校验器、结构判定、项目 gate、模板、测试、能力目录和 CI，然后才能移除旧字段。

### project-gate 目录生命周期

`project-gate 0.1.2` 的 README 已标记为 transitional-legacy，但当前资产版本登记和生成的 `能力资产目录.json` 仍把它列作普通 public test-suite，并暴露 install/upgrade 命令。这是机器目录与实际支持状态不一致。**新产品不得安装或升级该版本**；现有项目副本只作为兼容存量保留，不得静默覆盖。必须由正式生成器支持生命周期/安装策略字段，再更新唯一登记源和目录投影；不得手工修改生成目录，也不得通过删掉目录条目掩盖现有消费者。

### 历史 Schema 消费

`tooling/public-catalog`、`tooling/registration-simulator` 仍有对 `archive/legacy-platform/contracts/D08_port/` 的代码引用。archive 目录不是目标架构，但在所有消费者迁移前不能删除。当前消费者和迁移边界见 `tooling/shared/README.md`。

## 4. 常用命令

从仓库根运行：

```bash
node kaiwu.mjs check
node kaiwu.mjs check --fast
node kaiwu.mjs verify --integration
node kaiwu.mjs verify --full
node platform/tools/asset-catalog.mjs --check
node platform/tools/copy-asset.mjs --help
node platform/tools/create-product.mjs --help
```

具体参数以当前 CLI 帮助和对应测试为准。普通任务按 ADR-0074 运行受影响范围；`verify --full` 仅用于重大迁移、发布候选或明确里程碑。

## 5. 源码政策

本目录现有大量 `.mjs` 是存量第一方源码，按 ADR-0073 分批迁移。不得以“脚本”“工具”“测试”或“薄入口”为由继续新增第一方手写 MJS。Node 26 可以是工程工具链运行环境；产品生产运行时仍由各产品声明。
