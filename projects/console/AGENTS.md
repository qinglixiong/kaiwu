> **参考项目声明（ADR-0071）**：本目录是 Kaiwu 平台仓库中的参考/演示/验证项目，不自动代表独立商业产品。本文记录的是该样板当前代码的局部事实，不是新产品模板或全平台规范。不要复制本文件、旧 MJS 命令、三目录结构或旧 System/Layer 声明作为新产品起点。新商业产品使用 platform/tools/create-product.mjs，在平台仓库之外生成独立项目。存量样板按实际变更逐步迁移；TypeScript-first / ESM-first 适用于新增和重构的长期业务逻辑，简单 MJS 工具入口可保留。

---

# AGENTS.md · console（验收台）

> 项目级 AI 入口。进入本项目先读本文件；跨项目/平台规则只在触发时再读根 `AGENTS.md`。

## 项目定位

- 一句话：三目录自包含的验收台/静态布局站——六个布局切片、目录树（仅元数据）、文档树（拥有 Markdown 正文）、本地笔记。
- 不做什么：不依赖旧派生站点生成器、平台运行时、根装配配置或根统一启动器；不引入第三方依赖。
- 运行形态：独立 Node HTTP 服务，`node server.mjs` 一条命令启动。

## 常用命令

| 用途 | 命令 | 说明 |
|---|---|---|
| 构建 | `node build.mjs` | 编译 `frontend/*.ts`、`backend/*.ts` 到各自 `dist/` |
| 检查 | `node check.mjs` | 项目级质量门，走本地 `assets/project-gate/`；`out/` 为声明保留的旧派生目录 |
| 测试 | `node --test tests/*.test.mjs` | 契约单测与独立服务端到端冒烟 |
| 启动 | `node server.mjs` | 默认 `http://127.0.0.1:5204/` |

## 目录与模块地图

| 路径 | 职责 | 备注 |
|---|---|---|
| `frontend/app.ts` | 六个静态布局切片、文档树/目录树、Markdown 渲染 | |
| `frontend/view-model.ts` / `render.ts` | 视图模型与 HTML 渲染 | 纯函数 |
| `backend/seed-data.ts` | `DIRECTORY` 与 `DOCUMENTS` 种子 | 目录仅元数据；文档含 8 篇治理正文 |
| `backend/http.ts` | 静态资源、`/api/health`、`/api/tree`、`/api/docs`、`/api/notes` | 应用层入口 |
| `backend/store.ts` | 本地笔记 JSON 持久化 | 适配器 |
| `contracts/constants.json` | 6 个切片声明与接口常量 | 只放声明 |
| `assets/design-tokens/`、`assets/project-gate/` | 平台复制资产 | 带 `.provenance.json` |
| `out/` | 旧派生站点产物，仅保留展示 | 不手改；新功能走 `frontend/`/`backend/` |

## 能力与依赖

- 第三方依赖：无。
- 复制资产：`design-tokens` 与 `project-gate`；升级先差异审查再 `--apply`。
- 平台依赖：运行时、构建、项目检查零平台依赖。

## 关键契约

| 契约 | 位置 | 消费方 |
|---|---|---|
| 切片常量与接口路径 | `contracts/constants.json` | 前端导航、后端路由 |
| 错误码 | `contracts/error-codes.json` | 统一错误响应 |
| 类型声明 | `contracts/types.d.ts` | 前后端共享声明 |

## 常见任务路线

- 加/改切片：先改 `contracts/constants.json` → 前端导航与视图 → `backend/seed-data.ts` → 测试。
- 改文档树：文档正文在 `backend/seed-data.ts` 的 `DOCUMENTS`；目录树只放元数据，不内嵌正文。
- 加笔记接口：`backend/http.ts` → `backend/store.ts` → 前端 → 契约与端到端。

## 约束与禁区

- 不读取根装配文件或 `../../` 越界引用（`check.mjs` 扫描）。
- `contracts/` 只放声明；运行数据写 `.data/`，不提交。
- 不改 `dist/`、不手改 `out/`；不引入第三方依赖；不跳过测试换绿灯。
- 文档正文与目录元数据必须分离，避免把正文塞进目录树导致上下文膨胀。

## 验证与交付

- 交付前至少运行：`node build.mjs`、`node check.mjs`、`node --test tests/*.test.mjs`。
- 交付说明包含：改了什么、为什么、影响模块、测试命令与退出码、未测范围、是否改契约、风险与回滚。