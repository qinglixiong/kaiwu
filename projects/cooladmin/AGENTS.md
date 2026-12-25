> **参考项目声明（ADR-0071）**：本目录是 Kaiwu 平台仓库中的参考/演示/验证项目，不自动代表独立商业产品。本文记录的是该样板当前代码的局部事实，不是新产品模板或全平台规范。不要复制本文件、旧 MJS 命令、三目录结构或旧 System/Layer 声明作为新产品起点。新商业产品使用 platform/tools/create-product.mjs，在平台仓库之外生成独立项目。存量样板按实际变更逐步迁移；TypeScript-first / ESM-first 适用于新增和重构的长期业务逻辑，简单 MJS 工具入口可保留。

---

# AGENTS.md · cooladmin（CoolAdmin 内化版）

> 项目级 AI 入口。进入本项目先读本文件；跨项目/平台规则只在触发时再读根 `AGENTS.md`。

## 项目定位

- 一句话：三目录自包含的 CoolAdmin 内化后台——40+ 原生 `/admin-api/*` 路由、验证码登录、权限菜单树、仪表盘与业务示例。
- 不做什么：不依赖平台运行时、根装配配置或根统一启动器；不引入第三方依赖。
- 运行形态：独立 Node HTTP 服务，`node server.mjs` 一条命令启动。

## 常用命令

| 用途 | 命令 | 说明 |
|---|---|---|
| 构建 | `node build.mjs` | 编译 `frontend/*.ts`、`backend/*.ts` 到各自 `dist/` |
| 检查 | `node check.mjs` | 项目级质量门，走本地 `assets/project-gate/` |
| 测试 | `node --test tests/*.test.mjs` | 三角色权限单测与独立服务端到端冒烟 |
| 启动 | `node server.mjs` | 默认 `http://127.0.0.1:5205/` |

演示账号 `admin` / `operation` / `user`，口令均为 `123456`；登录需验证码（`/admin-api/base/open/captcha`）。数据落 `.data/cooladmin.json`。

## 目录与模块地图

| 路径 | 职责 | 备注 |
|---|---|---|
| `frontend/app.ts` | 验证码登录、权限菜单树、仪表盘与业务视图 | |
| `frontend/view-model.ts` / `render.ts` | 视图模型与 HTML 渲染 | 纯函数 |
| `backend/data.ts` / `seed.ts` | 领域数据与种子 | |
| `backend/permission.ts` | `isAdminRole` / `isSuperRole` / `collectPerms` / `visibleMenus` / `buildMenuTree` | 内化权限套 |
| `backend/routes-system.ts` / `routes-business.ts` | 系统与业务路由 | 应用层 |
| `backend/server-shared.ts` / `http.ts` | 鉴权、验证码、权限强制与统一分发 | 应用层入口 |
| `contracts/` | 常量、错误码、Schema、类型声明 | 只放声明 |
| `assets/design-tokens/`、`assets/project-gate/` | 平台复制资产 | 带 `.provenance.json` |

## 能力与依赖

- 第三方依赖：无。
- 复制资产：`design-tokens` 与 `project-gate`；升级先差异审查再 `--apply`。
- 平台依赖：运行时、构建、项目检查零平台依赖。

## 关键契约

| 契约 | 位置 | 消费方 |
|---|---|---|
| 路由/角色/权限常量 | `contracts/constants.json` | 路由分发、权限计算、前端菜单 |
| 错误码 | `contracts/error-codes.json` | 统一错误响应 |
| 请求体 Schema | `contracts/*.schema.json` | 后端校验 |
| 类型声明 | `contracts/types.d.ts` | 前后端共享声明 |

## 常见任务路线

- 加原生路由：先确认 `contracts/` → 在 `routes-system.ts` 或 `routes-business.ts` 注册 → `server-shared.ts` 鉴权强制 → 前端与测试。
- 改权限：从 `backend/permission.ts` 起改，保持纯函数并补三角色反例。
- 改验证码/登录：动 `backend/server-shared.ts` 与前端登录流程，跑端到端。

## 约束与禁区

- 不读取根装配文件或 `../../` 越界引用（`check.mjs` 扫描）。
- `contracts/` 只放声明；运行数据写 `.data/`，不提交。
- 不改 `dist/`；不引入第三方依赖；不跳过测试换绿灯。
- 原生 `/admin-api/*` 路由兼容性是外部契约，改动必须同步测试与 README。

## 验证与交付

- 交付前至少运行：`node build.mjs`、`node check.mjs`、`node --test tests/*.test.mjs`。
- 交付说明包含：改了什么、为什么、影响模块、测试命令与退出码、未测范围、是否改契约、风险与回滚。