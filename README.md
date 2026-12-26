# 开物 Kaiwu

**AI-Native 软件生产底座：让 AI 帮助个人与小团队，以较低成本构建、部署、运营和演进多个独立软件产品。**

Kaiwu 提供可移植的能力资产、机器可读契约、项目模板、开发工具与治理标准。**产品是主体，平台能力按需消费；AI 承担技术工作，用户定义业务目标并授权重大风险。**

## 权威入口

- 开始任何仓库工作，先读 [`AGENTS.md`](AGENTS.md)；平台工作再读 [`platform/AGENTS.md`](platform/AGENTS.md)。
- 使用者文档入口：[`docs/README.md`](docs/README.md)（overview / getting-started / reference）。
- 架构与治理唯一导航：[`架构与治理索引.md`](platform/governance/architecture/架构与治理索引.md)。
- 顶层架构总纲：[`最终顶层架构定稿与完整施工总令.md`](platform/governance/architecture/最终顶层架构定稿与完整施工总令.md)。
- 目录职责地图：[`仓库目录与模块职责.md`](platform/governance/architecture/仓库目录与模块职责.md)。
- 当前 ADR：[`platform/governance/decisions/README.md`](platform/governance/decisions/README.md)。
- 统一 AI 研发流程：[`统一AI研发施工验证与交付流程目标版.md`](platform/governance/workflows/统一AI研发施工验证与交付流程目标版.md)。
- AI 上下文加载协议：[`加载协议.md`](platform/governance/ai/加载协议.md)。

旧文档、旧目录和归档 ADR 只有在权威入口明确引用时才具备当前效力。`proposed` 不等于批准；`archive/` 与 `decisions/adr/archive/` 是历史证据，不是现行规范。

## 核心架构原则

1. **平台与产品彻底分离**：商业产品拥有独立 Git 仓库、业务代码、数据、配置、密钥、CI/CD、部署与生命周期；运行时不依赖平台仓库。
2. **能力资产化**：平台能力按需选用，通过 manifest、公开契约、版本、provenance 安装/升级/卸载；平台升级不自动改变产品行为。
3. **TypeScript-first / ESM-first**：第一方活跃源码统一使用 TypeScript + ESM，直接由 Node（>=22.18）原生类型剥离运行；`.mjs` 仅用于构建产物（`dist/`）、第三方工具要求格式、明确兼容层与历史归档。
4. **运行时中立**：TypeScript 是语言不是运行时；Kaiwu 核心不强制 Node.js 生产运行时，Node 仅作为开发工具链依赖（ADR-0073）。
5. **Headless + Ports & Adapters**：领域/应用核心不依赖 UI、框架或具体基础设施；外部能力通过端口与适配器隔离。
6. **Contract-first**：有业务意义的接口具备机器可读 Schema、权限、风险、副作用与验证契约。
7. **按风险验证**：L0/L1 局部检查，L2 跨模块集成，L3 全量用于里程碑/发布；普通任务不跑全仓重审。

## 仓库职责

| 路径 | 职责 |
|---|---|
| `docs/` | 使用者文档入口：overview / getting-started / reference |
| `platform/governance/` | 唯一治理入口：architecture / standards / decisions/adr / ai / workflows / skills / evidence / archive |
| `platform/frontend/`、`platform/backend/`、`platform/public/` | 可交付能力资产桶（17 项）：一能力一包，带 manifest、公开契约、版本、provenance 与测试 |
| `platform/tools/` | 平台工程工具：独立产品生成器、能力安装/升级/卸载、CLI 核心、资产目录、源码盘点、统一门禁链 |
| `templates/` | 创建独立产品使用的模板（当前 `templates/standalone`，Node 服务模板） |
| `tooling/` | 仓库级生态工具：工作区、公共目录、登记模拟器、共享校验 |
| `projects/` | 平台内参考/演示/架构验证项目（7 个），不自动代表成熟商业产品 |
| `examples/` | 独立产品与迁移样板 |
| `archive/` | 历史 15/83 实现层、旧根入口与旧结构快照（只读） |

完整目录职责、边界与“新东西放哪里”见 [`仓库目录与模块职责.md`](platform/governance/architecture/仓库目录与模块职责.md)。

## 常用命令

### 平台仓库开发与验证

```bash
npm install                  # 安装开发工具链依赖（TypeScript 锁定版本）
npm run typecheck            # 显式类型检查（Node 类型剥离不计作类型检查）
node kaiwu.ts check         # L1 默认：核心不变量 + 局部检查
node kaiwu.ts check --fast  # L0 秒级安全与一致性
node kaiwu.ts check --project <项目ID>
node kaiwu.ts verify --integration   # L2 跨模块/契约集成
node kaiwu.ts verify --full          # L3 全量（阶段性验收）
npm run check:docs           # 文档入口与相对链接
```

### 创建独立商业产品

```bash
node kaiwu.ts product create --id my-product --title "My Product" --out ../products/my-product --git-init
```

输出路径必须在平台仓库之外。脚手架只初始化本地文件与可选本地 Git 仓库，不创建远端、不推送、不部署、不创建付费资源。生成后进入产品目录执行 `npm install && npm run typecheck && npm run build && npm test && npm run check`。

### 能力资产消费

```bash
node kaiwu.ts capability list
node platform/tools/copy-asset.ts platform/frontend/components/button --project <项目目录>
node platform/tools/copy-asset.ts --diff <项目目录> button
node platform/tools/copy-asset.ts --upgrade <项目目录> button --apply
node platform/tools/copy-asset.ts --uninstall <项目目录> button --apply
```

## 旧结构与迁移状态

历史 15-System / 83-Layer、层码别名、imports-map、旧根入口（`启动.mjs`/`shell.config.mjs`/`platform.lock.json`/验收台启动器）与旧 Software Catalog 不再是现行架构，已归档到 `archive/legacy-platform/`；根 `package.json` 不再携带 imports-map。历史 ADR 位于 `platform/governance/decisions/adr/archive/`。

第一方活跃源码已完成 TypeScript 全量迁移：475 个活跃源码文件全部为 `.ts`（归档 917 个文件保持只读 `.mjs` 历史快照），根 `tsconfig.json` 严格覆盖平台工具、能力包、模板、参考项目与测试；能力包公开契约、构建产物 `dist/*.mjs` 与项目/模板副本已同步，17 项能力资产版本与凭证一致。迁移报告见 `platform/governance/evidence/2026-12-27-第一方源码TypeScript全量迁移报告.md`。

## 许可证与协作

- 仓库当前为 Public，许可证为 AGPL-3.0（见 `LICENSE`）；未经授权不得更改可见性或许可证，不得弱化许可证声明。
- 贡献与提交约定见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。
