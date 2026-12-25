> **参考项目声明（ADR-0071）**：本目录是 Kaiwu 平台仓库中的参考/演示/验证项目，不自动代表独立商业产品。本文记录的是该样板当前代码的局部事实，不是新产品模板或全平台规范。不要复制本文件、旧 MJS 命令、三目录结构或旧 System/Layer 声明作为新产品起点。新商业产品使用 platform/tools/create-product.mjs，在平台仓库之外生成独立项目。存量样板按实际变更逐步迁移；TypeScript-first / ESM-first 适用于新增和重构的长期业务逻辑，简单 MJS 工具入口可保留。

---

> **TypeScript 验证状态**：本项目的业务源码主要为 TypeScript；当前 build.mjs 使用 Node stripTypeScriptTypes 生成运行产物，但该操作不执行静态类型检查。当前 package.json 尚未配置 tsc typecheck 与本地 TypeScript 依赖，因此不得声称 TypeScript 类型检查已通过。纳入下一批迁移时，补充本地锁定的 TypeScript 编译器、tsconfig、typecheck 命令和 clean-checkout CI。MJS 的 build/server/check/test 入口可作为薄工具保留。

# AGENTS.md · storefront（商城前台）

> 项目级 AI 入口。进入本项目先读本文件；跨项目/平台规则只在触发时再读根 `AGENTS.md`。

## 项目定位

- 一句话：三目录自包含的商城前台参考项目——商品目录、订单管理、角色权限与本地持久化。
- 不做什么：不依赖平台运行时、根装配配置或根统一启动器；不引入第三方依赖。
- 运行形态：独立 Node HTTP 服务，`node server.mjs` 一条命令启动。

## 常用命令

| 用途 | 命令 | 说明 |
|---|---|---|
| 构建 | `node build.mjs` | 用 Node 原生 `stripTypeScriptTypes` 把 `frontend/*.ts`、`backend/*.ts` 编译到各自 `dist/` |
| 检查 | `node check.mjs` | 项目级质量门（顶层准入、源码边界、契约一致性、assets 凭证、自带单测）；走本地 `assets/project-gate/`，整目录拷离主仓可执行 |
| 测试 | `node --test tests/*.test.mjs` | `contract.test.mjs`、`e2e.test.mjs`、`backend-switch.test.mjs`，共 6 项子测试 |
| 启动 | `node server.mjs` | 默认 `http://127.0.0.1:5198/`（`/catalog`、`/orders`） |

环境变量：`PORT`（默认 5198）、`HOST`、`STOREFRONT_BACKEND=file|sqlite`、`STOREFRONT_DATA_FILE`、`STOREFRONT_SESSION_SECRET`。演示账号：`admin / admin123`（可写）、`viewer / viewer123`（只读）；写操作需会话 + `x-csrf-token`。

## 目录与模块地图

| 路径 | 职责 | 备注 |
|---|---|---|
| `frontend/app.ts` | 浏览器入口、路由、请求与 CSRF | 编译到 `frontend/dist/` |
| `frontend/catalog-view-model.ts` / `catalog-render.ts` | 商品目录视图模型与 HTML 渲染 | 纯函数 |
| `frontend/orders-view-model.ts` / `orders-render.ts` | 订单视图模型与 HTML 渲染 | 纯函数 |
| `frontend/index.html` | 页面骨架与内联样式 | 不引入第三方样式库 |
| `backend/http.ts` | `node:http` 路由、静态文件、会话/CSRF、错误处理 | 应用层入口 |
| `backend/service.ts` | 商品/订单业务用例与权限判定 | 应用/领域规则 |
| `backend/auth.ts` | 登录、会话、角色守卫 | 适配器 + 用例 |
| `backend/file-store.ts` / `sqlite-store.ts` / `store.ts` | `file` 与 `node:sqlite` 存储适配器及工厂 | `STOREFRONT_BACKEND` 切换，业务零改动 |
| `backend/validation.ts` / `errors.ts` | 输入校验与错误码 | 规则保持纯函数 |
| `backend/seed.ts` | 种子数据 | 数据落在 `.data/`（已 gitignore） |
| `contracts/` | 契约声明：`types.d.ts`、`constants.json`、`error-codes.json`、`product/order/order-status/login/entity-id.schema.json`、`telemetry.json` | 只放声明，不放运行时逻辑 |
| `assets/design-tokens/` | 从平台令牌资产复制安装的 `design-tokens` 能力包 | 带 `manifest.json`、`version.json`、`.provenance.json`、`.capability.json`、自带 `tests/` |
| `assets/project-gate/` | 项目级自包含质量门能力包 | 随包冻结准入定义与资产清单，供 `check.mjs` 本地导入 |
| `tests/` | 契约、端到端、file/sqlite 换装等价测试 | 可脱离主仓运行（已验证 6/6 通过） |
| `data/seed.json` | 初始样本数据 | 运行数据写 `.data/` |

`frontend/dist/`、`backend/dist/` 是构建产物，勿手改；改 `.ts` 源码后重跑 `node build.mjs`。

## 能力与依赖

- 第三方依赖：无（`dependencies` / `devDependencies` 均为空，零 `node_modules`）。
- 复制资产：`assets/design-tokens/` 与 `assets/project-gate/`，升级用 `node ../../platform/tools/copy-asset.mjs --upgrade projects/storefront <资产>` 先审查再 `--apply`。
- 平台依赖：运行时与构建零依赖；`check.mjs` 只引用项目内 `assets/project-gate/`，不读取平台源码。

## 关键契约

| 契约 | 位置 | 消费方 |
|---|---|---|
| 商品/订单/登录/状态 Schema | `contracts/*.schema.json` | 后端校验、前端视图、测试 |
| 实体 ID 规则 | `contracts/entity-id.schema.json` | `backend/validation.ts`、测试 |
| 错误码 | `contracts/error-codes.json` | `backend/errors.ts`、前端提示 |
| 业务常量 | `contracts/constants.json` | 前后端/测试 |
| 类型声明 | `contracts/types.d.ts` | 前端与后端类型 |

## 常见任务路线

- 加/改接口：先改 `contracts/`（Schema/常量/类型）→ `backend/service.ts` → `backend/http.ts` → `frontend/app.ts` 与视图 → 补 `tests/`。
- 加字段：改 Schema、`backend/types.d.ts`、`backend/validation.ts`、存储适配器（file/sqlite）、视图模型与测试。
- 换存储后端：只改 `STOREFRONT_BACKEND` 或存储工厂；业务代码零改动；跑 `tests/backend-switch.test.mjs` 验证 file/sqlite 快照一致。
- 升级设计令牌：从来源复制 → 更新 `.provenance.json`/`manifest.json` → 跑资产自带测试与项目测试。

## 约束与禁区

- 不读取根 `package.json`、`shell.config.mjs`、`启动.mjs`、`platform.lock.json`，不写 `#platform` 门面或 `../../` 越界引用（`check.mjs` 有静态扫描）。
- `contracts/` 只允许声明文件；运行时逻辑放 `backend/`/`frontend/`。
- 不改 `frontend/dist/`、`backend/dist/` 与 `.data/`。
- 不引入第三方依赖；不把测试改成跳过/删除来换绿灯。

## 验证与交付

- 交付前至少运行：`node build.mjs`、`node check.mjs`、`node --test tests/*.test.mjs`（或说明未跑原因）。
- 交付说明包含：改了什么、为什么、影响模块、测试命令与退出码、未测范围、是否改契约、风险与回滚。