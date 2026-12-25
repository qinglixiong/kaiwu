# 开物 Kaiwu

**AI-Native 软件生产底座：让 AI 帮个人与小团队，以较低成本构建、部署、运营和演进多个独立软件产品。**

Kaiwu 面向多个独立项目，是一个 AI-Native 软件生产底座。它的核心不是一个强制所有项目接入的运行时，也不是 AI IDE 或通用 Agent 平台。它提供可移植的软件能力资产、机器可读契约、产品模板、开发工具、验证机制和参考实现。**产品是主体，平台能力按需消费；AI 承担技术工作，用户定义业务目标并授权重大风险。**

## 权威入口

开始任何仓库工作，先读根目录 `AGENTS.md`。平台工作再读 `platform/AGENTS.md`。

架构与治理只认一个导航入口：

- [架构与治理索引](platform/governance/J02_docs/架构与治理索引.md)
- [ADR-0071：项目自治、能力资产化与 AI-Native 目标架构](platform/governance/J02_docs/adr/ADR-0071-Kaiwu项目自治能力资产化与AI-Native目标架构.md)
- [ADR-0070：TypeScript-First 与 ESM-First 语言决策](platform/governance/J02_docs/adr/ADR-0070-TypeScript-First与ESM-First语言决策.md)
- [ADR-0072：Node/TypeScript 工程基线](platform/governance/J02_docs/adr/ADR-0072-Node26与TypeScript71工程基线.md)
- [TypeScript 优先语言体系与目录模块边界目标标准](platform/governance/J02_docs/TypeScript优先语言体系与目录模块边界目标标准.md)
- [统一 AI 研发施工、验证与交付流程](platform/governance/J02_docs/统一AI研发施工验证与交付流程目标版.md)
- [AI 上下文加载协议](platform/governance/J09_control_plane/加载协议.md)

旧文档、旧目录和旧 ADR 只有在上述权威入口明确引用时才具备当前规范效力。Proposed 是设计候选，不等于已批准。

## 核心架构原则

1. **项目自治**：一个商业产品默认一个独立 Git 仓库，拥有自己的业务代码、数据、依赖、构建、测试、部署、发布和运维生命周期。
2. **能力资产化**：平台能力按需选用；通过稳定公开入口、契约、版本、兼容声明、来源凭证、升级差异和退出方案消费。
3. **TypeScript-First / ESM-First**：新增长期维护的业务逻辑优先 TypeScript；MJS 可保留为轻量脚本、配置、bootstrap 和薄运行入口，不机械改名。
4. **Headless + Ports & Adapters**：业务核心不依赖 UI、框架或具体基础设施；真实外部边界通过端口与适配器隔离。
5. **Contract-First / AI-Operable**：有业务意义的接口具备机器可读 Schema、权限、风险、副作用和验证契约。
6. **可移植与低锁定**：平台资产可复制安装、独立打包或通过服务契约消费；不为抽象而抽象。
7. **按风险验证**：局部变更跑局部检查，跨模块/契约变更跑集成检查，里程碑与发布再跑全量检查。
8. **效率优先但不牺牲质量**：优化 AI 上下文、重复工作、验证等待和运行资源；安全、正确性、可靠性与数据完整性不可妥协。

## 仓库职责

| 路径 | 当前职责 |
|---|---|
| `platform/governance/` | ADR、标准、AI 上下文、治理证据与迁移设计 |
| `platform/contracts/` | 平台和跨能力机器可读契约 |
| `platform/tools/` | CLI、能力资产工具、独立产品生成器与模板 |
| `platform/quality/` | 验证脚本、测试和质量工具 |
| `platform/delivery/` | 构建、生成和交付工具（旧生成链正迁移） |
| `projects/` | 当前仓库内的参考、演示和架构验证项目，不自动代表成熟商业产品 |
| `tooling/workspace/` | 独立仓库工作区协调工具与契约 |

目标中的 `platform/capabilities/` 是逐步迁移方向，不代表所有现有能力已经搬迁完成。当前仍有历史目录、旧 imports-map、生成器和门禁，按消费者证据分批迁移。

## 常用命令

### 平台仓库的开发与验证

```bash
node 启动.mjs
node kaiwu.mjs check
node kaiwu.mjs check --fast
node kaiwu.mjs check --project <项目ID>
node kaiwu.mjs verify --integration
node kaiwu.mjs verify --full
```

`启动.mjs` 是现有仓库内参考项目的开发/联调入口，不是未来商业产品的运行时依赖。日常开发按变更范围选择检查；全量验证用于阶段性验收，不应成为每次小改动的关键路径。

### 创建独立商业产品

```bash
node kaiwu.mjs product create --id my-product --title "My Product" --out ../products/my-product --git-init
```

脚手架会在平台仓库之外生成独立产品目录。它只初始化本地文件和可选本地 Git 仓库，不会创建 GitHub 远端仓库、推送、部署、购买域名或创建付费资源。生成后进入产品目录，按其 README 执行安装、类型检查、构建、测试和启动。

首个模板是 Node 服务模板；浏览器应用、Cloudflare Worker 等其他目标应在相应模板经过兼容性验证后再加入，不假设一种工具链适合所有运行时。

## 旧结构与迁移状态

历史 15-System / 83-Layer、层码别名、固定物理目录、层卡和旧 Software Catalog 不再是新架构的目标，也不得作为新增能力的准入条件。它们目前仍被部分源代码、生成器、项目和 CI 使用，因此：

- 保留存量兼容，直到真实消费者迁移完成；
- 新能力不新增层码和旧系统依赖；
- 不因扩展名把全部 MJS 机械改成 TS；
- 不在没有 import/动态引用/生成器/测试/CI 消费者审计的情况下移动或删除文件；
- 旧硬门禁必须由新的契约、依赖图、安全与产品自治验证替代后，才能逐批退役。

第一轮事实审计与未完成事项见 [W0 审计记录](platform/governance/J02_docs/全局架构与治理体系W0事实审计记录-第一轮.md)。该记录明确标注了审计覆盖边界，不代表全仓逐文件审计已完成。

## 协作与交付

- 用户提供业务目标、体验、优先级和重大风险/成本取舍。
- AI 负责技术调查、架构、实现、测试、集成和交付；不把技术选型、代码协调或子代理管理推给用户。
- 常规可逆工作直接推进；生产、真实账户、付费资源、外部影响、敏感权限和不可逆操作按需取得明确授权。
- 交付必须报告最终 SHA、实际测试命令与结果、CI 对应 SHA、未验证范围、风险和回滚。
- 实施者自报不等于独立审查，CI 通过也不自动等于架构验收。

## 当前阶段

全局治理重整目前保存在独立架构分支，尚未合并到 main。架构基线、语言政策、AI 入口、能力目录迁移设计、独立产品脚手架和部分旧规则已调整；ADR 全量语义审查、旧生成链/门禁迁移、完整 MJS 风险清单及 PR #4/#5 对齐仍在推进。不要把候选分支或第一轮审计误认为整个仓库已完成迁移。

## License

本仓库采用 **AGPL-3.0**，详见 [LICENSE](LICENSE)。使用、修改、分发和网络服务部署应遵循许可证全文。
