# 开物 Kaiwu

**AI-Native 软件生产平台：帮助个人与小团队构建、部署、运营和演进多个独立软件产品。**

Kaiwu 为 AI 提供可复用的软件能力、公开契约、项目模板、开发工具和验证方法。产品是价值与生命周期的主体；平台能力按需消费，不构成所有产品的强制运行时。

## 从这里开始

1. 阅读 [AI 协作与授权规则](AGENTS.md)。
2. 平台仓库任务阅读 [平台 AI 入口](platform/AGENTS.md)。
3. 架构与治理任务从 [治理入口](platform/governance/README.md) 进入。
4. 当前目标架构见 [Kaiwu 目标架构](platform/governance/architecture/产品一页纸.md) 和 [架构与治理索引](platform/governance/architecture/架构与治理索引.md)。

## Kaiwu 的核心边界

- **产品自治**：每个商业产品默认独立 Git 仓库，拥有自己的业务代码、数据、配置、依赖、构建、测试、部署、发布和运维生命周期。
- **平台能力可选**：产品按需消费可移植能力资产、公开契约、模板、工具或服务；平台升级不应自动改变产品。
- **Headless + Hexagonal**：领域与应用核心不依赖 UI 框架或具体基础设施；真实外部依赖通过 Ports/Adapters 隔离。
- **依赖倒置与契约优先**：模块边界由公开契约和真实依赖图证明，不由目录名证明。
- **统一第一方源码**：TypeScript 是第一方统一源码语言，ESM 是模块系统方向。存量 MJS 按风险和消费者迁移，不机械改名。
- **运行时解耦**：Node.js 可用于开发工具链或 Node 产品，但不是 Kaiwu 或所有产品的强制生产运行时。浏览器、Workers、Node 等目标分别验证兼容性。
- **AI 主导技术执行**：ChatGPT 负责顶层架构和技术裁决；执行 AI 负责按批准规格施工、验证和交付；用户负责业务目标与重大授权。

## 仓库职责概览

| 路径 | 职责 |
|---|---|
| `platform/frontend/` | 可移植前端能力资产 |
| `platform/backend/` | 可移植后端能力与适配器 |
| `platform/public/` | 公共契约、构建预设和验证资产 |
| `platform/tools/` | 平台 CLI、产品生成器、能力资产工具和检查工具 |
| `platform/governance/` | 当前架构、标准、决策、AI 指令、工作流、证据和历史资料 |
| `projects/` | 平台仓库内的参考、演示和架构验证项目，不自动代表成熟商业产品 |
| `examples/` | 独立产品和迁移验证样例 |
| `tooling/` | 工作区协调及其他平台开发期工具 |
| `archive/` | 历史实现、快照和退役资料，不是新架构目标 |

具体职责以 [仓库目录与模块职责](platform/governance/architecture/仓库目录与模块职责.md) 为准。工具入口和迁移状态见 [平台工程工具](platform/tools/README.md)。

## 当前开发入口

仓库当前保留兼容性命令入口：

```bash
node kaiwu.mjs check
node kaiwu.mjs check --fast
node kaiwu.mjs check --project <project-id>
node kaiwu.mjs verify --integration
node kaiwu.mjs verify --full
```

这些命令描述当前仓库工具的调用方式，不构成“第一方源码使用 MJS”或“产品必须运行在 Node.js”的架构政策。实际检查范围由命令和当前实现决定；普通任务按影响范围验证，全量检查用于阶段性验收。

## 创建独立产品

当前产品生成器位于 `platform/tools/create-product.mjs`，但其模板仍含第一方 MJS 入口/测试和旧 project-gate，处于 ADR-0073/0075 迁移状态。迁移和 clean-checkout 验证完成前，不得将它描述为最终合规的生产产品生成器。具体阻塞与目标见 [平台工程工具](platform/tools/README.md)。生成器只在本地创建产品文件；远端仓库、生产部署、付费资源和真实账户操作需要独立授权。

产品生成后必须能够从自己的 checkout 独立安装、类型检查、构建、测试、启动和部署，不得在运行时读取平台仓库私有路径或工作区路径。产品目录结构按真实业务和运行时边界决定，参见 ADR-0075；不强制固定目录、深度或文件数。

## 历史架构说明

历史 15-System / 83-Layer 体系、Jxx 目录、层码别名、旧 catalog 和 MJS-only 决策不是当前目标架构。部分历史实现仍被代码、生成器、测试或 CI 消费；迁移必须先审计消费者并按批验证，不得把历史结构用于新增能力，也不得未经审查批量删除。

## License

本仓库采用 AGPL-3.0，详见 [LICENSE](LICENSE)。第三方依赖、复制安装的能力资产及其分发方式仍须遵循各自许可证和 NOTICE 要求。
