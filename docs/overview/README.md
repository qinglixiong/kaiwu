# 概览

> 本页只做介绍；产品定位、架构原则与边界的规范正文以 [`platform/governance/architecture/`](../../platform/governance/architecture/README.md) 为准。

## Kaiwu 是什么

Kaiwu 是一个以 AI 为主要开发执行者、以自然语言为主要交互方式的通用软件开发平台。它帮助个人与小团队持续创建、维护和演进多个**相互独立**的软件产品。

Kaiwu 不是单体应用，也不是把所有产品代码放进同一个仓库的脚手架集合。

## 三条核心边界

1. **平台与产品分离**：平台仓库只承载标准、契约、可复用能力、模板、工具和治理；商业产品拥有独立 Git 仓库、独立数据、独立部署与独立生命周期。
2. **能力按需消费**：产品通过复制资产、模板、契约或独立包使用平台能力；产品运行时不依赖平台仓库或平台服务。
3. **AI 按需加载上下文**：AI 处理某个产品时，只加载该产品指令与任务需要的平台标准/能力，不扫描其他产品。

## 架构方法

- **Headless**：业务核心与 UI/CLI/Web/Agent 入口分离。
- **Hexagonal / Ports & Adapters**：领域与应用核心通过端口使用外部能力，适配器隔离数据库、存储、云厂商与运行时。
- **Contract-first**：跨模块/跨进程/跨仓库交互有可被代码和测试使用的契约。
- **TypeScript-first / ESM-first**：第一方长期维护源码使用 TypeScript + ESM；TypeScript 是语言，不是运行时。
- **运行时中立**：平台核心不强制 Node.js 生产运行时；Node 作为开发工具链依赖单独记录。

## 进一步阅读

- [最终顶层架构定稿与完整施工总令](../../platform/governance/architecture/最终顶层架构定稿与完整施工总令.md)
- [产品一页纸](../../platform/governance/architecture/产品一页纸.md)
- [仓库目录与模块职责](../../platform/governance/architecture/仓库目录与模块职责.md)
