# AGENTS.md · {{id}}（{{title}}）

> 项目级 AI 入口。只记录本产品特有事实；平台全局规则按任务需要加载。

## 项目定位

- 项目：{{title}}（{{id}}）
- 模板类型：Node service starter；Node 是本模板的明确目标，不是 Kaiwu 所有产品的强制运行时。
- 独立性：本仓库可独立安装、类型检查、构建、测试、运行和部署；不得引用 Kaiwu 平台仓库私有源码或 workspace 相对路径。

## 工具链和命令

- 生产运行时：Node 26（仅本模板）。
- 开发/构建工具链：Node 26、npm、项目本地锁定的 TypeScript 7.1.2。
- 目标政策：第一方源码、维护脚本和测试统一 TypeScript + ESM；不得新增手写 JS/MJS。
- **当前模板迁移状态：** 生成器仍会生成 `build.mjs`、`check.mjs`、`server.mjs`、`tests/*.test.mjs`，并复制旧 `project-gate 0.1.2` 与 `kaiwu.product/1` 声明。这些是已知迁移债务，不代表目标政策已落地；当前生成项目仍属 transitional，不得宣称完全符合 ADR-0073/0075。现有 MJS 只作为待迁移存量，不得继续新增。

| 用途 | 命令 | 说明 |
|---|---|---|
| 安装 | `npm ci` | 使用项目 lockfile |
| 类型检查 | `npm run typecheck` | 本地 tsc strict / noEmit |
| 构建 | `npm run build` | 生成 dist 产物 |
| 检查 | `npm run check` | 项目边界、契约和必要快速检查 |
| 测试 | `npm test` | TypeScript 单元/契约/集成测试 |
| 启动 | `npm start` | Node service |

Node 原生 TypeScript type stripping 只负责转译/运行，不等于静态类型检查。

## 目录与模块边界

本模板默认提供前后端分离示例，但目录不是平台强制标准。产品可按业务、模块、部署和运行时边界调整。

- Domain/Application 不依赖 HTTP、数据库 SDK、UI 框架或具体 provider。
- Ports 只在真实外部边界定义；Adapters 实现端口。
- Delivery 负责 HTTP/CLI 协议转换，不复制业务规则。
- 跨模块通过公开入口和契约，不引用私有文件。
- 契约按真实边界选择 TypeScript、JSON Schema、OpenAPI 或事件 Schema，不强制固定文件名/目录。

## 安全与运行态

- 秘密只从项目 Secret Store/环境注入；不得提交密钥或真实用户数据。
- 本地运行态、缓存和构建产物与源码分离。
- 生产部署、真实数据迁移、付费资源和不可逆操作遵守项目授权边界。

## 验证与交付

- 变更后按 ADR-0074 选择 L0–L3 验证深度。
- 报告实际命令、退出码、最终 SHA、CI 对应 SHA、未验证范围、风险和回滚。
- 不把构建成功或 Node type stripping 当作 typecheck。
