# Kaiwu TypeScript-First、目录与模块边界目标标准

> 状态：accepted / 当前语言与模块边界标准
> 版本：1.2.0（2026-12-27 第一方源码全量 TS 迁移落地）
> 关联：最终顶层架构定稿与完整施工总令.md、ADR-0070、ADR-0073
> 适用：Kaiwu 平台源码、平台工具、模板及未来独立产品。
> 本标准冻结新代码政策与迁移判定；2026-12-27 已完成第一方活跃源码全量 TS 迁移（见第 8 节与证据报告），后续迁移必须带类型与验证，不做只改扩展名的机械改名。

## 1. 核心裁决

Kaiwu 采用 **TypeScript-First、ESM-First、Contract-First**。

TypeScript 是长期维护应用源码、领域逻辑、用例、端口、适配器、共享能力和产品业务逻辑的默认语言。JavaScript/MJS 可以作为有边界的开发工具与运行桥接语言，不再作为所有平台和产品代码的统一实现栈。

TypeScript-First 不是文件扩展名 KPI。目标是关键业务代码具备静态类型约束；模块边界和公共契约可检查；类型检查进入 CI；浏览器/Node/Worker 的构建边界明确；测试与交付使用一致的解析和构建路径；MJS 例外有理由、边界和维护责任。

## 2. 文件类型政策

| 文件类型 | 默认用途 | 新增政策 |
|---|---|---|
| .ts | Node/Worker/共享业务与应用逻辑、领域、端口、适配器 | 长期维护源码默认使用 |
| .tsx | React 等 JSX/TSX UI 源码 | UI 需要 JSX 时使用 |
| .mts | 显式 ESM TypeScript | 仅在工具链/发布目标确需区分时使用 |
| .cts | 显式 CommonJS TypeScript | 默认禁止新增长期使用；仅兼容边界 |
| .mjs | 轻量 Node 脚本、构建/生成/发布工具、配置桥接、短小原生工具 | 允许；复杂实现委托给 TS 模块 |
| .js/.jsx | 遗留 JS、第三方生成物、生态要求的配置文件 | 新增长期业务源码默认不使用 |
| .d.ts | 类型声明、外部类型补充、JS 兼容边界声明 | 不承载业务实现 |
| .json/.yaml | 数据、契约、静态配置 | 不承载可执行逻辑 |
| .md | 文档 | 不复制机器数据真源 |

### 2.1 MJS 合理保留场景

可以保留 .mjs：
- 极小且稳定的 Node CLI/脚本，逻辑简单、维护成本低；
- 需要在安装 TypeScript 工具链之前执行的 bootstrap；
- GitHub Actions 或工具生态要求原生 JS 配置的文件；
- 纯配置加载/生成器入口，复杂实现委托给 TS；
- 运行环境无法直接执行 TS 且文件确实是最薄入口适配器；
- 生成器产物、第三方代码或明确的兼容层。

不应继续使用 MJS 承载领域模型、核心业务规则、用例编排、权限/安全/认证/支付/数据一致性、复杂 Provider Adapter、状态机、并发/幂等、公共 API 核心或高风险跨模块逻辑。

例外不是永久豁免。核心职责 MJS 文件必须进入迁移候选清单；几十行无复杂度脚本不必单独迁移。

## 3. TypeScript 编译、类型检查和运行政策

最终工具链选择必须兼顾 Node、浏览器、Cloudflare Workers 等目标环境，不得为了“免构建”把源码语言锁定为 MJS。

目标要求：
1. 一个受支持的 TypeScript 版本策略，平台与产品模板默认一致；升级有兼容测试。
2. tsc --noEmit 或等价可靠工具执行完整类型检查；Node 的类型剥离能力不等于类型检查。
3. 浏览器代码使用明确 bundler/build pipeline，产物可追踪、可缓存、可重复构建。
4. Node/Worker 输出与目标运行时兼容的 ESM；避免不必要的 CJS 双轨。
5. 公共契约优先采用 JSON Schema/OpenAPI 等机器可读格式；TS 类型由契约生成或经契约测试保证一致，避免漂移。
6. 开发执行、生产构建、测试执行的解析条件一致；测试不能绕过生产构建问题。
7. Source map、声明文件、产物清单与依赖版本按发布需求决定，不机械生成。
8. 平台工具可以用 MJS 作薄入口，复杂逻辑优先 TS；工具本身必须可测试。

Node 版本、TypeScript 版本、构建器（esbuild/tsup/Vite/Rollup/原生 TS strip 等）必须经官方支持矩阵与实际目标环境验证后，在单独 ADR/工具链决策中冻结。本文件不凭空宣称某个工具链已选定。

### 3.1 运行时中立（ADR-0073）

- TypeScript 是源码语言与类型系统，不是运行时。
- Kaiwu 平台核心与产品业务核心不得强制绑定 Node.js 生产运行时；Domain、Application、通用契约与共享类型尽量 runtime-agnostic。
- Node.js 可作为构建、类型检查、测试、包管理、CLI 等开发工具链依赖；平台 CI 使用 Node 26 仅表示工程工具链版本，不是所有产品的运行时要求。
- 运行时特有能力（Node/Workers/Browser）通过 Adapter 隔离，并声明兼容范围；禁止只写“支持多运行时”而不验证 API、依赖、构建产物和部署。
- 每个产品/模板按目标运行时声明依赖；不得把 Node 模板或某个 Node 版本强制传播给所有产品。

## 4. 目标目录与职责

### 4.1 平台仓库职责分区

目标职责视图：

    kaiwu/
    ├── docs/                    # 使用者文档入口：overview / getting-started / reference
    ├── templates/               # 创建独立产品使用的模板（当前 templates/standalone）
    ├── platform/
    │   ├── governance/          # 唯一治理入口：architecture / standards / decisions/adr / ai / workflows / skills / evidence / archive
    │   ├── frontend/            # 能力资产桶：components / layouts / themes / tokens / icons / bindings
    │   ├── backend/             # 能力资产桶：adapters（存储等）
    │   ├── public/              # 能力资产桶：contracts / build-presets / test-suites
    │   └── tools/               # 平台工程工具：产品生成、能力安装、资产目录、门禁链
    ├── tooling/                 # 仓库级生态工具：workspace / public-catalog / registration-simulator / shared
    ├── projects/                # 平台内参考/演示/验证项目（非商业产品默认归属）
    ├── examples/                # 独立产品与迁移样板
    └── archive/                 # 历史实现与旧结构只读归档

这是当前职责地图，不要求为满足示意图创建空目录（packages/、platform/contracts/ 等仅在出现真实独立复用边界时创建）。若现有路径清楚、消费者众多、迁移收益不明显，可保留原路径；必须先让职责与规则一致，再决定是否移动。

### 4.2 能力单元内部结构

建议结构：

    capability/
    ├── README.md
    ├── manifest.json
    ├── contracts/      # 仅当能力拥有对外契约时
    ├── src/
    │   ├── domain/
    │   ├── application/
    │   ├── ports/
    │   └── adapters/
    ├── tests/
    └── examples/      # 可选

规则：
- 不强制空目录；小能力可保持扁平。
- 一个能力一个清晰公开入口；消费者不得依赖内部文件路径。
- 只有有共享版本/依赖/发布价值时才做 package；否则可作为 portable asset 复制安装。
- 每个能力明确运行时要求、外部依赖、数据责任、安全边界和退出方式。
- 不把多个不相关能力为了凑目录放在同一个“层”里。

### 4.3 独立产品仓库

一个产品一个 Git 仓库。内部目录按业务边界和运行部署单元组织，建议但不强制：

    product/
    ├── AGENTS.md
    ├── README.md
    ├── package.json
    ├── apps/            # 多前端/多端时才需要
    ├── services/        # 多服务时才需要
    ├── src/             # 单体小产品可直接使用
    │   ├── domain/
    │   ├── application/
    │   ├── ports/
    │   ├── adapters/
    │   └── presentation/
    ├── contracts/
    ├── migrations/
    ├── tests/
    ├── assets/
    ├── scripts/         # 少量 MJS 允许
    ├── docs/
    └── .github/workflows/

不得强制每个产品使用 monorepo、多服务或全套 DDD 目录。简单会员网站可以是单应用、少量模块；复杂产品才拆 apps/services。目录结构由真实业务边界决定。

产品必须在独立 checkout 完成 install/build/typecheck/check/test/start/deploy；平台资产通过公开包/契约或带 provenance 的复制安装消费，不允许运行时向上读取平台源码。

### 4.4 集中工作区

工作区是多个独立 Git checkout 的本地目录；路径不影响产品运行时。当前 kaiwu-workspace/{platform,products,tooling} 是可行工作区布局，但工作区自身配置与平台/产品仓库分离。工作区 CLI 不能假设产品一定在某个固定子目录。

## 5. 架构边界与依赖规则

目录命名不能代替依赖规则。真实依赖关系必须通过静态 import graph/包依赖图分析，并验证：
- Domain 不依赖 Application、Presentation、Adapters、框架或 IO。
- Application 可以依赖 Domain 与 Ports；不直接绑定具体数据库/云厂商 SDK。
- Adapter 实现 Ports；依赖方向指向内核定义的接口。
- Presentation 依赖公开的 Application/Headless 能力，不直接跨过用例操作数据库。
- Composition Root 负责组装具体实现，不承载业务规则。
- 跨能力调用通过公开 API/contract，不穿透内部文件。
- 产品不反向依赖平台私有源码；平台不反向依赖产品。
- 共享代码有明确所有者和消费者；禁止循环依赖。

例外必须在具体模块边界说明并有测试证明，不建立“某一目录可以 import 所有目录”的宽泛豁免。

## 6. 旧 15 System / 83 Layer 的处置

现有 15 System / 83 Layer 仅作为历史组织、现存代码位置和审计索引，不再自动构成目标架构或新代码准入条件。

每个旧 System/Layer 按证据分类：
- KEEP：有明确独立能力、消费者和维护边界；
- MERGE：与其他模块职责重复或边界不清；
- SPLIT：单元内含多个独立职责；
- MOVE：物理位置与责任归属不一致；
- RETIRE：无消费者、无必要能力、可安全移除；
- ARCHIVE：仅历史价值，退出活跃代码与默认上下文。

不得只根据“层无入边”或文件数量决定删除；需检查动态加载、生成器、反射、路径配置、契约、外部消费者和测试引用。

旧层码别名、imports-map、层 README、Software Catalog、层卡生成器和门禁均视为依赖迁移对象。目标状态不应继续要求所有消费者理解层码。

## 7. 迁移判定与优先级

### P0：立即阻止继续扩散
- 更新根/平台 AI 入口，使新施工不再把 15/83 与 MJS 视为不可变目标。
- 新增核心业务逻辑必须使用 TS；MJS 例外须在 PR 中解释。
- 新设计不得以历史层码作为新增模块边界。
- 新模板不得复制旧层结构和 MJS-only 指令。

### P1：高价值核心迁移
认证/授权、安全策略、契约、状态机、并发/幂等、注册发布等复杂核心逻辑；能力公开入口与关键 Provider Adapter；平台生成器/工具中的复杂长期维护逻辑。

### P2：按触碰迁移
其他平台应用逻辑、项目样板业务逻辑；文件正常修改时迁移 TS，避免单纯为扩展名制造 diff。

### P3：保留
简单 CLI 包装、bootstrap、生成配置、少量静态工具、兼容层和第三方产物。

每个迁移批次必须包括旧路径→新路径、消费者列表、公共入口兼容、行为基线、类型检查、测试、构建产物、CI、回滚方案。不能只改扩展名；必须迁移类型、模块解析、导入路径、生成器、文档和门禁。

## 8. 当前仓库量化事实（2026-12-27 全量迁移后）

盘点方式：`platform/tools/audit-source-inventory.ts`（活跃 tracked 源码，排除 `archive/` 与 `platform/governance/archive/`）与 `tsc --noEmit` 实测（TypeScript 7.1.2）。

- 活跃源码文件：475 个，全部为 `.ts`（约 62,643 行）；活跃 `.mjs` / `.js` 为 0。
- 归档：`archive/` 与 `platform/governance/archive/` 保留 917 个历史文件（含 954 个 `.mjs` 快照），只读、不参与活跃构建与默认上下文。
- 构建产物：`dist/**` 仍为 `.mjs`（由 `stripTypeScriptTypes` 从 `.ts` 生成），不属于第一方源码。
- 严格类型检查：根 `tsconfig.json` 覆盖 `kaiwu.ts`、`platform/**`、`tooling/**`、`templates/**`（模板前后端另由自身 tsconfig 以 `types: []` 检查）、`projects/**`、`examples/**`；`npm run typecheck` 走 `platform/tools/typecheck.ts`，依次检查根配置与模板前后端配置，全部 `strict + noEmit` 通过（0 诊断）。
- 运行方式：Node >= 22.18 原生类型剥离直接运行 `.ts`（`erasableSyntaxOnly` + `verbatimModuleSyntax`），不引入额外编译平台；`@types/node` 仅作为开发工具链类型依赖。
- 能力资产：17 项能力包源码/测试全部 `.ts`；因类型化与 `types.d.ts` 拆分，17 项资产统一升级 patch 版本（多数 0.1.1，project-gate 0.1.3），全部项目/模板/示例副本经 `copy-asset` 显式同步并更新 provenance。
- 保留例外：历史归档 `.mjs`、`dist/**` 产物、工具链强制格式或外部 fixture 中的 `.mjs` 引用（如 `tooling/shared/fixtures/hotbox-profile.json` 的 `handler.mjs`）不属于第一方源码迁移范围。

## 9. 必须补齐的工具链决策

本标准批准前，需通过官方文档与最小实验比较：
- 受支持 Node LTS/Current 版本与 TS 执行/剥离能力；
- tsc 类型检查及 moduleResolution；
- 浏览器/Worker 构建与测试工具；
- Cloudflare Workers 运行时兼容；
- package exports/imports 与子路径封装；
- 单仓/多包与产品独立构建；
- source maps、声明输出、增量构建和 CI 缓存。

选择原则：工具数量最少、社区成熟、与目标运行时兼容、可独立验证、升级风险可控。不要为了 TypeScript 引入复杂编译平台；也不要为了免构建放弃类型检查。

## 10. 验收标准

1. 新增核心业务逻辑默认 TS；例外可解释、可追踪。
2. 平台与产品都有真实类型检查，不把 TS strip 当 typecheck。
3. build/test/start/deploy 使用一致模块解析和运行时约束。
4. 真实 import graph 证明依赖方向，无目录命名替代。
5. 能力公开 API 稳定，消费者不依赖内部路径。
6. 产品脱离平台仓库可独立运行和验证。
7. 15/83 不再成为新代码硬性归档结构；迁移以消费者和依赖证据决定。
8. 旧 MJS 迁移有按风险分级的清单，不做机械全量改名。
9. 生成器、imports-map、软件目录、模板、门禁、AGENTS、CI 已同步。
10. 每个迁移批次都有行为等价测试、类型检查、构建验证和回滚。
