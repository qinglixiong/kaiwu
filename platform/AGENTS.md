# Kaiwu Platform — AI 入口与职责地图

Kaiwu 平台提供可移植的软件能力、契约、模板、工具与治理，是独立产品的开发底座，不是所有产品的单体运行时。

## 架构基线

- 顶层架构：`governance/architecture/最终顶层架构定稿与完整施工总令.md`；导航索引：`governance/architecture/架构与治理索引.md`。
- 平台与产品独立 Git 仓库、独立生命周期；产品通过模板/复制资产/契约/独立包消费平台能力，不依赖平台源码路径运行。
- TypeScript-first / ESM-first / Contract-first；TypeScript 不是运行时。
- 运行时中立（ADR-0073）：平台核心不强制 Node.js 生产运行时；Node.js 作为开发工具链依赖单独记录；运行时特有能力通过 Adapter 隔离。
- Headless + Ports & Adapters：Domain 不依赖框架/存储/SDK；Application 通过 Ports 使用外部能力；Adapter 实现 Ports；Composition Root 只装配不承载业务规则。
- 能力资产：`platform/{frontend,backend,public}/<kind>/<capability>/` 一能力一包，含 `manifest.json`、`contract.d.ts`、`version.json`、`tests/` 与 README；通过 `platform/tools/copy-asset.ts` 安装/升级/卸载并记录 provenance。
- 独立产品：`platform/tools/create-product.ts` + `templates/standalone`（Node 服务模板，其他运行时另选/扩展模板）；输出必须在平台仓库之外。

## 治理入口

`platform/governance/` 是唯一正式治理入口：

| 分区 | 职责 |
|---|---|
| `architecture/` | 顶层架构、目录职责、产品锚、需求规格 |
| `standards/` | 语言、模块边界、文档、技能、安全、许可、准入与资产清单 |
| `decisions/adr/` | 当前 ADR；历史 ADR 在 `decisions/adr/archive/`，不得作为现行规范 |
| `ai/` | 上下文加载与任务分级协议 |
| `workflows/` | 统一 AI 研发流程与模板 |
| `skills/` | 可复用专业能力（按需加载） |
| `evidence/` | 审计、技术债、迁移证据（事实，不是规范） |
| `archive/` | 旧 15/83 与旧治理归档（只读历史） |

## 平台任务上下文（按需加载）

- 架构/治理变更：本文件 + 治理索引 + 相关 accepted ADR/标准 + 受影响工具/门禁/测试。
- 能力变更：能力包 README/manifest/contract/实现/消费者/测试 + 准入定义。
- 模板/生成器/CI 变更：源头 → 生成器 → 投影 → 消费者 → 工作流全链。
- 项目/工作区：`projects/` 是参考与验证样板，不是商业产品默认归属地；`tooling/workspace/` 只协调独立 checkout。
- 不默认加载历史层卡、旧归档或全部 Skills。

## 工程命令

```bash
npm install              # 安装锁定的开发工具链依赖（TypeScript）
npm run typecheck        # 显式类型检查
node kaiwu.ts check          # L1 默认局部检查
node kaiwu.ts verify --full   # L3 全量（阶段性验收）
npm run check:docs       # 文档入口与链接
```

## 纪律

- 第一方源码统一 TypeScript + ESM：平台工具、能力包、模板、参考项目与测试均直接以 `.ts` 运行（Node 原生类型剥离，Node >=22.18）；`.mjs` 仅作为构建产物（`dist/`）、第三方工具要求格式或明确兼容层存在，不新增第一方业务 `.mjs`。
- 新能力不新增旧层码、imports-map 或旧 catalog 条目；`package.json` 不再承载 15/83 imports-map。
- 不为了目录整齐搬迁仍被脚本/生成器/CI 消费的文件；删除前追踪真实消费者。
- 测试与交付必须真实：不删有效断言、不伪造结果、不把模拟测试写成真实集成。
