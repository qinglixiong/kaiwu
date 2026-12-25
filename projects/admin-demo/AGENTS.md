> **参考项目声明（ADR-0071）**：本目录是 Kaiwu 平台仓库中的参考/演示/验证项目，不自动代表独立商业产品。本文记录的是该样板当前代码的局部事实，不是新产品模板或全平台规范。不要复制本文件、旧 MJS 命令、三目录结构或旧 System/Layer 声明作为新产品起点。新商业产品使用 platform/tools/create-product.mjs，在平台仓库之外生成独立项目。存量样板按实际变更逐步迁移；TypeScript-first / ESM-first 适用于新增和重构的长期业务逻辑，简单 MJS 工具入口可保留。

---

# AGENTS.md · admin-demo（管理后台演示）

> 项目级 AI 入口。进入本项目先读本文件；跨项目/平台规则只在触发时再读根 `AGENTS.md`。

## 项目定位

- 一句话：三目录自包含的权限管理后台演示——登录、角色菜单剪枝、用户 CRUD、审计与单/分入口运行形态。
- 不做什么：不依赖平台运行时、根装配配置或根统一启动器；不引入第三方依赖。
- 运行形态：独立 Node HTTP 服务，`node server.mjs` 一条命令启动。

## 常用命令

| 用途 | 命令 | 说明 |
|---|---|---|
| 构建 | `node build.mjs` | Node 原生剥类型，`frontend/*.ts`、`backend/*.ts` → 各自 `dist/` |
| 检查 | `node check.mjs` | 项目级质量门，走本地 `assets/project-gate/`，整目录拷离主仓可执行 |
| 测试 | `node --test tests/*.test.mjs` | 契约单测与独立进程端到端冒烟 |
| 启动 | `node server.mjs` | 默认 `http://127.0.0.1:5201/` |
| 分入口 | `ADMIN_ENTRY_MODE=split PORT=5301 node server.mjs` | 管理口 `/admin-api` |

环境变量：`PORT`、`HOST`、`ADMIN_ENTRY_MODE=single|split`。演示账号：`admin/admin123`、`manager/manager123`（无系统设置）、`viewer/viewer123`（只读）。数据落 `.data/admin-demo.json`。

## 目录与模块地图

| 路径 | 职责 | 备注 |
|---|---|---|
| `frontend/app.ts` | 登录、侧栏、角色差异菜单/按钮、用户表格交互 | 编译到 `frontend/dist/` |
| `frontend/view-model.ts` / `render.ts` | 权限投影视图模型与 HTML 渲染 | 纯函数 |
| `backend/policy.ts` | RBAC 通配 `*`、三角色权限表、导航剪枝 | 领域策略 |
| `backend/service.ts` | 用户 CRUD、角色变更、sha256+salt 存储、审计 | 业务用例 |
| `backend/http.ts` | `/api` `/admin-api` `/app-api`、Bearer/Cookie 鉴权、权限强制 | 应用层入口 |
| `backend/store.ts` | 本地 JSON 持久化 | 适配器 |
| `contracts/` | 类型、常量、Schema 声明 | 只放声明，不放运行时逻辑 |
| `assets/design-tokens/` | 平台设计令牌复制资产 | 带 `.provenance.json` |
| `assets/project-gate/` | 项目级质量门复制资产 | 带 `.provenance.json`，本地自包含检查 |

## 能力与依赖

- 第三方依赖：无（零 `node_modules`）。
- 复制资产：`design-tokens` 与 `project-gate`，升级用 `node ../../platform/tools/copy-asset.mjs --upgrade projects/admin-demo <资产>` 先审查再 `--apply`。
- 平台依赖：运行时与构建零依赖；`check.mjs` 只引用项目内 `assets/project-gate/`。

## 关键契约

| 契约 | 位置 | 消费方 |
|---|---|---|
| 角色/菜单/接口常量 | `contracts/constants.json` | 前后端、权限测试 |
| 错误码 | `contracts/error-codes.json` | 后端错误响应、前端提示 |
| 请求体 Schema | `contracts/*.schema.json` | 后端校验 |
| 类型声明 | `contracts/types.d.ts` | 前后端类型 |

## 常见任务路线

- 改权限：同步 `backend/policy.ts`、`contracts/constants.json`、前端菜单投影与 `tests/`。
- 加接口：`contracts/` → `backend/service.ts` → `backend/http.ts` → `frontend` → 补测试。
- 改入口形态：只动 `server.mjs` 与 `backend/http.ts`；两种模式都要跑端到端。

## 约束与禁区

- 不读取根 `package.json`、`shell.config.mjs`、`启动.mjs`、`platform.lock.json`，不写 `../../` 越界引用（`check.mjs` 静态扫描）。
- `contracts/` 只允许声明文件；运行数据写 `.data/`，不提交。
- 不改 `frontend/dist/`、`backend/dist/`；不引入第三方依赖；不跳过测试换绿灯。
- `backend/policy.ts` 必须保持后端强制，不能只靠前端隐藏按钮。

## 验证与交付

- 交付前至少运行：`node build.mjs`、`node check.mjs`、`node --test tests/*.test.mjs`。
- 交付说明包含：改了什么、为什么、影响模块、测试命令与退出码、未测范围、是否改契约、风险与回滚。