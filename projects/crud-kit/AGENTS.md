> **参考项目声明（ADR-0071）**：本目录是 Kaiwu 平台仓库中的参考/演示/验证项目，不自动代表独立商业产品。本文记录的是该样板当前代码的局部事实，不是新产品模板或全平台规范。不要复制本文件、旧 MJS 命令、三目录结构或旧 System/Layer 声明作为新产品起点。新商业产品使用 platform/tools/create-product.mjs，在平台仓库之外生成独立项目。存量样板按实际变更逐步迁移；TypeScript-first / ESM-first 适用于新增和重构的长期业务逻辑，简单 MJS 工具入口可保留。

---

# AGENTS.md · crud-kit（业务装配套）

> 项目级 AI 入口。进入本项目先读本文件；跨项目/平台规则只在触发时再读根 `AGENTS.md`。

## 项目定位

- 一句话：三目录自包含的契约驱动业务装配套——14 个资源 CRUD、RBAC/租户/行级数据范围、订单工作流、两级审批、报表与 Outbox 自动化。
- 不做什么：不依赖平台运行时、根装配配置或根统一启动器；不引入第三方依赖。
- 运行形态：独立 Node HTTP 服务，`node server.mjs` 一条命令启动。

## 常用命令

| 用途 | 命令 | 说明 |
|---|---|---|
| 构建 | `node build.mjs` | 编译 `frontend/*.ts`、`backend/*.ts` 到各自 `dist/` |
| 检查 | `node check.mjs` | 项目级质量门，走本地 `assets/project-gate/` |
| 测试 | `node --test tests/*.test.mjs` | 契约单测与独立服务端到端冒烟 |
| 启动 | `node server.mjs` | 默认 `http://127.0.0.1:5206/` |

演示账号 `admin` / `sales` / `viewer` / `review1` / `review2`，口令均为 `123456`；租户头 `x-tenant: t1|t2`。数据落 `.data/crud-kit.json`。

## 目录与模块地图

| 路径 | 职责 | 备注 |
|---|---|---|
| `frontend/app.ts` | 登录、14 资源导航、表格/新增、订单流程、主从下单、审批、报表/模块视图 | |
| `frontend/view-model.ts` / `render.ts` | 视图模型与 HTML 渲染 | 纯函数 |
| `backend/service.ts` | 契约驱动 CRUD、字段加密脱敏、软删除、租户与行级范围、报表 | 业务用例 |
| `backend/order-ops.ts` | 工作流 submit/pay/cancel、主从下单、库存事务回滚/幂等、Outbox | 订单与自动化 |
| `backend/http.ts` | 路由、认证/权限/租户强制、统一错误码 | 应用层入口 |
| `backend/seed.ts` / `store.ts` | 种子与本地持久化 | 适配器 |
| `contracts/` | `resources.schema.json`、`constants.json`、`types.d.ts`、`*.schema.json` | 只放声明；14 资源契约在此 |
| `assets/design-tokens/`、`assets/project-gate/` | 平台复制资产 | 带 `.provenance.json` |

## 能力与依赖

- 第三方依赖：无。
- 复制资产：`design-tokens` 与 `project-gate`；升级先差异审查再 `--apply`。
- 平台依赖：运行时、构建、项目检查零平台依赖。

## 关键契约

| 契约 | 位置 | 消费方 |
|---|---|---|
| 14 资源声明 | `contracts/resources.schema.json` | 后端通用 CRUD、前端导航 |
| 订单状态/收款上限/自动化规则 | `contracts/constants.json` | 工作流、Outbox、前端 |
| RBAC 权限表与模块清单 | `contracts/constants.json` | 路由守卫、模块视图 |
| 请求体 Schema | `contracts/*.schema.json` | 后端校验 |
| 类型声明 | `contracts/types.d.ts` | 前后端共享声明 |

## 常见任务路线

- 加资源/字段：先改 `contracts/resources.schema.json` 与 `*.schema.json` → `backend/service.ts` 通用处理 → 前端 → 补租户/权限反例。
- 改订单工作流：从 `backend/order-ops.ts` 起改，必须覆盖回滚、幂等与审批分支测试。
- 改租户/数据范围：`backend/http.ts` 与 `service.ts` 同时强制，补跨租户越权测试。

## 约束与禁区

- 不读取根装配文件或 `../../` 越界引用（`check.mjs` 扫描）。
- `contracts/` 只放声明；运行数据写 `.data/`，不提交。
- 不改 `dist/`；不引入第三方依赖；不跳过测试换绿灯。
- 租户隔离、行级范围、库存回滚属于关键正确性，不得为省事放宽。

## 验证与交付

- 交付前至少运行：`node build.mjs`、`node check.mjs`、`node --test tests/*.test.mjs`。
- 交付说明包含：改了什么、为什么、影响模块、测试命令与退出码、未测范围、是否改契约、风险与回滚。