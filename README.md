# 开物 Kaiwu

**AI-Native 软件生产底座：让 AI 帮个人与小团队，以较低成本构建、部署、运营和演进多个独立软件产品。**

Kaiwu 面向多个独立项目与独立产品，提供可移植的软件能力资产、机器可读契约、产品模板、开发工具、验证机制和参考实现。**产品是主体，平台能力按需消费；AI 承担技术工作，用户定义业务目标并授权重大风险。**

## 权威入口

开始任何仓库工作，先读根目录 [`AGENTS.md`](AGENTS.md)；平台工作再读 [`platform/AGENTS.md`](platform/AGENTS.md)。

架构、文档与治理只认一个导航入口：

- [架构与治理索引](./platform/governance/architecture/%E6%9E%B6%E6%9E%84%E4%B8%8E%E6%B2%BB%E7%90%86%E7%B4%A2%E5%BC%95.md)
- [仓库目录与模块职责](./platform/governance/architecture/%E4%BB%93%E5%BA%93%E7%9B%AE%E5%BD%95%E4%B8%8E%E6%A8%A1%E5%9D%97%E8%81%8C%E8%B4%A3.md)
- [文档分类、命名与维护规则](./platform/governance/standards/%E6%96%87%E6%A1%A3%E8%A7%84%E8%8C%83.md)
- [治理目录入口](platform/governance/README.md)
- [ADR-0071：项目自治、能力资产化与 AI-Native 目标架构](./platform/governance/decisions/ADR-0071-Kaiwu%E9%A1%B9%E7%9B%AE%E8%87%AA%E6%B2%BB%E8%83%BD%E5%8A%9B%E8%B5%84%E4%BA%A7%E5%8C%96%E4%B8%8EAI-Native%E7%9B%AE%E6%A0%87%E6%9E%B6%E6%9E%84.md)
- [ADR-0070：TypeScript-First 与 ESM-First 语言决策](./platform/governance/decisions/ADR-0070-TypeScript-First%E4%B8%8EESM-First%E8%AF%AD%E8%A8%80%E5%86%B3%E7%AD%96.md)
- [ADR-0072：Node/TypeScript 工程基线](./platform/governance/decisions/ADR-0072-Node26%E4%B8%8ETypeScript71%E5%B7%A5%E7%A8%8B%E5%9F%BA%E7%BA%BF.md)
- [TypeScript 优先语言体系与目录模块边界标准](./platform/governance/standards/TypeScript%E4%BC%98%E5%85%88%E8%AF%AD%E8%A8%80%E4%BD%93%E7%B3%BB%E4%B8%8E%E7%9B%AE%E5%BD%95%E6%A8%A1%E5%9D%97%E8%BE%B9%E7%95%8C%E7%9B%AE%E6%A0%87%E6%A0%87%E5%87%86.md)
- [统一 AI 研发施工、验证与交付流程](./platform/governance/workflows/%E7%BB%9F%E4%B8%80AI%E7%A0%94%E5%8F%91%E6%96%BD%E5%B7%A5%E9%AA%8C%E8%AF%81%E4%B8%8E%E4%BA%A4%E4%BB%98%E6%B5%81%E7%A8%8B%E7%9B%AE%E6%A0%87%E7%89%88.md)
- [AI 上下文加载协议](./platform/governance/ai/%E5%8A%A0%E8%BD%BD%E5%8D%8F%E8%AE%AE.md)

旧文档、旧目录和旧 ADR 只有在上述权威入口明确引用时才具备当前规范效力。`proposed` 是设计候选，不等于已批准；历史归档与执行回执是证据，不是规范。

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
| `platform/frontend/`、`platform/backend/`、`platform/public/` | 当前能力资产桶：一能力一包，带 manifest、公开契约、版本、provenance 与退出测试 |
| `platform/tools/` | 独立产品生成器、能力资产安装/升级/卸载、CLI 核心、资产目录与源码盘点 |
| `platform/governance/` | ADR、标准、AI 上下文、流程、技能、证据与历史归档；入口见治理目录 README |
| `archive/legacy-platform/contracts/`、`archive/legacy-platform/delivery/`、`archive/legacy-platform/quality/` 等 | 存量 15/83 实现层与质量/交付工具，作为迁移来源保留 |
| `projects/` | 本仓内参考、演示与架构验证项目（7 个），不自动代表成熟商业产品 |
| `tooling/` | 工作区协调、公共目录构建、登记模拟器；独立生态工具，不是产品运行时依赖 |
| `examples/` | 独立产品与迁移样板示例 |
| `archive/` | 历史派生站点与旧结构快照（只读） |

完整目录职责、边界与“新东西放哪里”见 [仓库目录与模块职责](./platform/governance/architecture/%E4%BB%93%E5%BA%93%E7%9B%AE%E5%BD%95%E4%B8%8E%E6%A8%A1%E5%9D%97%E8%81%8C%E8%B4%A3.md)。

## 常用命令

### 平台仓库的开发与验证

```bash
node kaiwu.mjs check                     # L1 默认：核心不变量 + 按变更范围命中的局部检查
node kaiwu.mjs check --fast              # L0 快子集
node kaiwu.mjs check --project <项目ID>   # 只检查指定项目
node kaiwu.mjs verify --integration      # L2 跨模块/契约集成
node kaiwu.mjs verify --full             # L3 全量（阶段性验收）
node 启动.mjs                            # 存量参考项目开发/联调入口
```

`启动.mjs` 是存量参考项目的开发/联调入口，不是新商业产品的运行时依赖。日常开发按变更范围选择检查；全量验证用于阶段性验收，不应成为每次小改动的关键路径。

### 创建独立商业产品

```bash
node kaiwu.mjs product create --id my-product --title "My Product" --out ../products/my-product --git-init
```

脚手架会在平台仓库之外生成独立产品目录。它只初始化本地文件和可选本地 Git 仓库，不会创建 GitHub 远端、推送、部署、购买域名或创建付费资源。生成后进入产品目录，按其 README 执行安装、类型检查、构建、测试和启动。

### 能力资产消费

```bash
node kaiwu.mjs capability list
node platform/tools/copy-asset.mjs platform/frontend/components/table --project projects/storefront
node platform/tools/copy-asset.mjs --diff projects/storefront table
```

## 旧结构与迁移状态

历史 15-System / 83-Layer、层码别名、固定物理目录、层卡和旧 Software Catalog 不再是新架构目标，也不得作为新增能力的准入条件。它们目前仍被部分源代码、生成器、项目和 CI 使用，因此：

- 保留存量兼容，直到真实消费者迁移完成；
- 新能力不新增层码和旧系统依赖，统一走 `platform/<bucket>/<kind>/<capability>/`；
- 不因扩展名把全部 MJS 机械改成 TS；
- 不在没有 import/动态引用/生成器/测试/CI 消费者审计的情况下移动或删除文件；
- 旧硬门禁由新的契约、依赖图、安全与产品自治验证逐步替代后，按批退役。

当前 `main` 已包含架构收敛基线：能力资产三分桶、独立产品生成器、公共目录与登记模拟器、项目自治验证、文档入口与目录职责地图。仍未完成的部分（旧层码/生成链迁移、完整 MJS 风险清单、历史流程归位、ADR 最终语义审查）在 [架构与治理索引](./platform/governance/architecture/%E6%9E%B6%E6%9E%84%E4%B8%8E%E6%B2%BB%E7%90%86%E7%B4%A2%E5%BC%95.md) 第 7 节登记，不得把第一轮审计或局部通过误认为全仓迁移完成。

## 协作与交付

- 用户提供业务目标、体验、优先级和重大风险/成本取舍。
- AI 负责技术调查、架构、实现、测试、集成和交付；不把技术选型、代码协调或子代理管理推给用户。
- 常规可逆工作直接推进；生产、真实账户、付费资源、外部影响、敏感权限和不可逆操作按需取得明确授权。
- 交付必须报告最终 SHA、实际测试命令与结果、CI 对应 SHA、未验证范围、风险和回滚。
- 实施者自报不等于独立审查，CI 通过也不自动等于架构验收。

## License

本仓库采用 **AGPL-3.0**，详见 [LICENSE](LICENSE)。使用、修改、分发和网络服务部署应遵循许可证全文。
