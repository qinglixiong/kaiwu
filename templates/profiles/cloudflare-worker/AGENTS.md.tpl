# AGENTS.md · {{id}}（{{title}}）

> 独立产品仓库的唯一 AI 入口。本仓库没有父级 Kaiwu `AGENTS.md`；平台规则只在需要读取能力来源与契约时参考，不作为运行依赖。

## 先读项目语义（不要按目录名猜）

1. `project.config.json`（`kaiwu.product/2`）：产品身份、运行目标、源码范围、模块职责、契约、能力资产、命令、生成物、运行数据、环境变量、部署档位、AI 指令与模板来源。
2. `project-context.json`（`kaiwu.project-context/1`）：区分用户明确要求、用户偏好、参考示例、AI 建议、已批准决策、未知、假设、任务、验收与证据。AI 建议与假设不是已批准决策；用户确认后改为 `approved-decision` 并记录 `approvedBy`。
3. `assets/`：平台能力复制副本，自带 `.provenance.json` 与契约面；升级走平台 CLI 显式同步，不手工改副本或覆盖来源。

## 项目类型

本项目由 `{{kind}}` profile 生成。profile 只是可运行起点，不是业务边界；后续模块、目录与契约以 `project.config.json` 的语义映射为准，不强制固定目录名。

## 命令与验证

命令以 `project.config.json` 的 `commands` 为准。交付前至少运行并报告实际退出码：

- `npm run build`：本地构建，生成物不手改；
- `npm test`：行为/契约测试；
- `npm run check`：调用随包 project-gate 校验声明、语义路径、命令安全、能力副本与项目上下文；
- 如声明了 `start`：在干净环境实际启动并验证关键入口。

## 边界

- 业务规则、数据模型、校验、权限与状态机属于产品；平台能力只提供通用能力。
- 用户未确认的业务目标与取舍保留为 `unknown` 或 `ai-suggestion`，不得伪装为已批准需求。
- 不依赖 Kaiwu 平台仓库、运行时或在线服务；同步更新 `project-context.json` 的验收与证据。
