# AGENTS.md · {{id}}（{{title}}）

> 项目级 AI 入口。进入本项目先读本文件；跨项目/平台规则只在触发时再读根 AGENTS.md。

## 项目定位

- 一句话：{{title}}，可从独立 checkout 安装、类型检查、构建、测试和启动的独立产品。
- 不做什么：不依赖 Kaiwu 平台私有源码、workspace 相对路径或根统一启动器。
- 运行形态：Node ESM 服务 + TypeScript 应用源码；MJS 仅保留为薄启动/构建/检查入口。

## 常用命令

| 用途 | 命令 | 说明 |
|---|---|---|
| 安装 | `npm install` | 安装锁定的开发工具链 |
| 类型检查 | `npm run typecheck` | TypeScript 7.1.2 strict typecheck |
| 构建 | `npm run build` | 先类型检查，再生成可运行 ESM 产物 |
| 检查 | `npm run check` | 类型检查、项目边界、契约和测试 |
| 测试 | `npm test` | 契约与 HTTP 测试 |
| 启动 | `npm start` | 独立 HTTP 服务 |

首次安装运行 npm install 并提交生成的 package-lock.json；之后使用 npm ci。\n\nNode 默认基线：26 Active LTS。TypeScript 由本项目 devDependency 锁定；不得依赖全局安装或浮动 latest。

## 目录与模块地图

| 路径 | 职责 | 备注 |
|---|---|---|
| `frontend/*.ts` | 浏览器无头逻辑/视图模型 | 不直接依赖 Node API |
| `backend/*.ts` | 应用用例与 HTTP 路由逻辑 | 外部 IO 通过明确适配器 |
| `server.mjs` | Node HTTP 宿主薄入口 | 不承载业务规则 |
| `build.mjs` | TypeScript 类型检查与 ESM 构建薄入口 | 产物写入 dist |
| `check.mjs` | 项目级质量门薄入口 | 不替代 tsc |
| `contracts/` | JSON Schema、类型和错误码 | 声明优先 |
| `assets/` | 可选复制安装能力 | 必须带来源与版本凭证 |
| `tests/` | 契约、集成与端到端测试 | 覆盖实际行为 |

## 模块边界

- Domain/Application 不依赖 UI、框架或具体 provider SDK。
- Ports 描述真正的外部边界；Adapters 实现端口。
- Presentation 调用公开用例，不绕过应用层直接写持久化。
- 跨模块通过公开入口/契约，不引用私有文件路径。
- 以实际 import graph 和测试验证依赖方向；目录名本身不是证明。

## 约束与禁区

- 不依赖 Kaiwu 平台私有源码或 workspace 路径。
- 不将 MJS 作为新业务逻辑默认语言。
- Node 原生 TS type stripping 不等于类型检查；每次交付必须运行 tsc。
- 不在源码中混用 Node、DOM、Worker 全局类型；按运行目标拆分 tsconfig。
- 生成物 dist 不手改；改源码后重建。

## 验证与交付

- 交付前运行 `npm install（首次安装并生成 package-lock.json；后续使用 npm ci）`、`npm run typecheck`、`npm run build`、`npm test`。
- 报告实际命令、退出码、CI 对应 SHA、未测范围、风险与回滚。
