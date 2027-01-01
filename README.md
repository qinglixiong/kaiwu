# 开物 Kaiwu

**Kaiwu 是 AI-Native 软件生产底座：让个人和小团队通过自然语言与 AI 创建、开发、部署、运营和演进独立软件产品。**

用户定义业务目标、体验、优先级和重大风险授权；AI 承担技术调查、架构、实现、测试、集成和维护。使用 Kaiwu 不要求用户理解代码、命令行或软件工程。

## 从这里开始

- AI 协作入口：[AGENTS.md](AGENTS.md)
- 平台仓库任务：[platform/AGENTS.md](platform/AGENTS.md)
- 目标架构：[平台目标架构](platform/governance/architecture/Kaiwu目标架构.md)
- 面向使用者的文档：[docs/README.md](docs/README.md)
- 当前架构与工程知识：[治理入口](platform/governance/README.md)
- 架构与治理唯一索引：[架构与治理索引](platform/governance/architecture/架构与治理索引.md)

普通任务不需要通读治理目录。AI 应从入口按任务加载最少必要上下文。

## 核心原则

1. **产品优先、平台赋能**：正式产品拥有自己的代码、数据、配置、部署和生命周期；平台能力按需消费。
2. **项目自治**：产品能够脱离 Kaiwu 平台仓库独立开发、构建、测试、运行和演进。
3. **Headless + Hexagonal**：领域与应用核心不依赖 UI、框架、数据库或供应商 SDK；外部能力通过 Ports & Adapters 接入。
4. **TypeScript-first / ESM-first**：第一方手写源码统一使用 TypeScript 与 ESM；不新增第一方手写 JS/MJS。生成产物和第三方工具要求的配置格式可保留其生态格式。
5. **运行时中立**：TypeScript 是源码语言，不是运行时；Node、Workers、Browser 等差异放在适配边界。
6. **Contract-first**：跨模块、跨进程、跨仓库的稳定接口以可验证契约为准。
7. **AI 按需取上下文**：不预读全部文档；历史资料不进入默认上下文。
8. **轻量治理**：风险决定设计和验证深度；不为普通修改增加无必要的 ADR、台账、门禁或流程。

## 仓库地图

| 路径 | 用途 |
|---|---|
| `platform/` | Kaiwu 自身应用、可复用平台能力、产品生成器与治理。见[完整目录地图](platform/governance/architecture/仓库目录与模块职责.md) |
| `templates/` | 独立产品起始模板 |
| `tooling/` | 仓库级开发与协作工具，包括可选的本地多仓工作区助手 |
| `docs/` | 面向使用者的说明 |

GitHub 根目录还显示 `.github/`（仓库协作与发布）、`.claude/` 和 `CLAUDE.md`（Claude 规则入口）、`.githooks/`（可选本地钩子），以及包配置、项目清单、许可证和变更记录。这些属于仓库工具与元数据，不是 Kaiwu 产品运行时代码。

由 Kaiwu 创建的正式产品各在仓库外独立演进；原平台内的 7 个参考/演示项目与 2 个迁移样板已拆为九个独立 Git 仓库。

## 常用检查（按需手动）

以根 `package.json` 为命令真源。以下都是手动诊断工具，不是每次改完的必经步骤，也没有合并前必过的 CI 检查：

```bash
npm install
npm run check      # 诊断：密钥不入库 + 类型检查
npm run test:scope   # 诊断：按改动影响面选测（只跑依赖闭包含本次改动的用例）
npm run check:docs # 诊断：文档入口、链接、内联路径与 ADR 索引
npm run contracts:check # 诊断：契约类型与生成物一致
```

需要验证时按改动风险选最小相关的命令；改完不例行跑检查。

## 历史与决策

历史 ADR、旧架构、阶段记录和审计证据保留其形成时的原貌，只用于追溯或迁移存量。当前规则以根 AI 指令、目标架构、现行标准和适用的 accepted ADR 为准。

许可证与分发义务以根许可证文件为准。涉及复制、分发或改变许可证/仓库可见性时，先核实并取得必要授权。

## 前端体验资产

Kaiwu 将设计基础、主题、组件、交互模式、Shell/Layout、页面模板、产品蓝图、预览验证和资产交付作为一级平台能力。产品可按需消费，也可完全自建前端，不被强制绑定统一 UI。入口见 [前端资产目录](./platform/frontend/README.md)，架构见 [Kaiwu 目标架构](./platform/governance/architecture/Kaiwu目标架构.md) §7，组件规则见 [设计系统与组件标准](./platform/governance/standards/设计系统与组件标准.md)。
