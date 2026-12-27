# AGENTS.md · {{id}}（{{title}}）

> 独立产品仓库的唯一 AI 入口。先遵循本文件；本仓库没有父级 Kaiwu `AGENTS.md`。若任务涉及平台能力来源或升级，按明确来源读取平台仓库中的对应契约与规则，但不得把平台私有源码作为产品运行依赖。

## 控制面（任何任务的第一入口）

- 主题权威登记表：`authority-registry.json`（唯一机读源）；同一主题只有一份现行 accepted 文档，规则见 `assets/ai-dev-control-plane/README.md`。
- 开始任何任务前先运行：`node assets/ai-dev-control-plane/tools/control-plane.ts --task "<任务描述>"`，只读命中的权威文档；校验登记表：`node assets/ai-dev-control-plane/tools/control-plane.ts --check`。
- 新增长期设计文档或改变方向：改主题 owner 文档并在 `authority-registry.json` 更新登记，不新开并列的「总体架构」。
- 多文件/跨模块/契约级任务先按 `assets/ai-dev-control-plane/templates/任务卡.md` 写卡再实施；交付按 `assets/ai-dev-control-plane/templates/交付报告.md` 回报。

## 先读项目语义（不要按目录名猜）

1. `kaiwu.project.json`（`kaiwu.project/1`）：唯一机读项目声明——`projectId`、`kind`、`modules`（模块职责/入口/公开接口）、`locations`（源码/测试/生成物/指令路径）、`sourcePolicy`、`profileRefs`/`targetRefs`（运行目标）、`projectContracts`、`capabilityRefs`/`assetRefs`（能力与副本）、`commands`（构建/测试/检查/启动）、`environment`、`instructionRefs`、`metadata`（成熟度/消费侧/部署档位/上下文位置）。所有路径与命令以它为准。
2. `project-context.json`（`kaiwu.project-context/1`）：区分用户明确要求、用户偏好、参考示例、AI 建议、已批准决策、未知、假设、任务、验收与证据。**AI 建议与假设不是已批准决策；批准后改为 `approved-decision` 并记录 `approvedBy`。**
3. `assets/`：平台能力的复制副本，自带 `.provenance.json` 与契约面；升级走平台 CLI 显式同步，不手工改副本或覆盖来源。

## 项目定位

- 一句话：{{title}}，可从独立 checkout 安装、类型检查、构建、测试和启动的独立产品。
- 不做什么：不依赖 Kaiwu 平台私有源码、workspace 相对路径或根统一启动器；不把尚未确认的 AI 建议当作已批准需求。

## 常用命令

| 用途 | 命令 | 说明 |
|---|---|---|
| 安装 | `npm install` | 安装锁定的开发工具链 |
| 类型检查 | `npm run typecheck` | TypeScript strict typecheck |
| 构建 | `npm run build` | 生成本地可运行 ESM 产物 |
| 检查 | `npm run check` | 先调用随包 project-gate 校验声明、语义路径、安全、能力副本与项目上下文，再校验控制面登记表 `authority-registry.json` |
| 测试 | `npm test` | 契约与 HTTP 测试 |
| 启动 | `npm start` | 独立 HTTP 服务 |

首次安装运行 `npm install` 并提交生成的 `package-lock.json`；之后使用 `npm ci`。项目内第一方手写源码统一 TypeScript + ESM；Node 原生 type stripping 不等于类型检查，每次交付必须运行 tsc。

## 模块边界

- 以 `kaiwu.project.json` 的 `modules`、`projectContracts`、`locations` 为准，不按旧固定目录名猜结构。
- 跨模块通过声明的公开入口/契约，不引用私有路径。
- 业务规则、校验、权限与状态机属于产品；平台能力只提供通用 UI、存储适配器、门禁与契约工具。
- 用户没确认的业务目标、功能取舍写在 `project-context.json` 的 `unknown` 或 `ai-suggestion`，不得升级为 `approved-decision`。

## 验证与交付

- 交付前运行 `npm install`、`npm run typecheck`、`npm run build`、`npm test`、`npm run check`。
- 报告实际命令、退出码、CI 对应 SHA、未测范围、风险与回滚；同步更新 `project-context.json` 的验收与证据。