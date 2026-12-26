# 商城前台（storefront）· 三目录自包含项目

> **TypeScript 验证状态**：本项目的业务源码、build.ts、server.ts、check.ts 和测试均为 TypeScript；build.ts 使用 Node 原生类型剥离生成 dist/*.mjs 运行产物，该操作不执行静态类型检查。当前 package.json 未配置独立 tsc typecheck，因此不得声称静态类型检查已通过。该项目是参考样板，不代表生产级模板；如将其提升为正式产品起点，必须补充锁定的 TypeScript 编译器、tsconfig、typecheck 命令和 clean-checkout CI。生成的 dist/*.mjs 是构建产物，不是第一方手写源码。


把旧 `projects/storefront/`（host 形态，依赖平台系统门面、根装配配置与根统一入口）重组成**完全自包含项目**：恒定 `frontend/` / `backend/` / `contracts/` 三目录（资产、测试另计），零第三方依赖，Node 24+ 一条 `node server.ts` 独立运行。前后端逻辑不共享、允许重复（AHA），只共同遵守 `contracts/` 声明。

## 一条命令独立运行

```bash
cd projects/storefront
node server.ts                                  # http://127.0.0.1:5198/（/catalog、/orders）
PORT=5299 node server.ts                        # 自选端口
STOREFRONT_BACKEND=sqlite node server.ts        # 切换到 Node 24 内置 node:sqlite
STOREFRONT_DATA_FILE=/tmp/sf.json node server.ts
```

启动前自动调用 `build.ts`（Node 24 原生 `stripTypeScriptTypes`）把 `frontend/*.ts`、`backend/*.ts` 编译到各自 `dist/*.mjs`。演示账号：`admin / admin123`（可写）、`viewer / viewer123`（只读）；读操作需会话，写操作需会话 + `x-csrf-token`。默认数据落在 `.data/storefront.json`（file）或 `.data/storefront.sqlite`（sqlite）。

## 与旧 storefront 的业务对应

| 旧 `projects/storefront/` | 现在 | 变化 |
|---|---|---|
| `server.ts` 的 `seed` + 7 个 `actions`（`products.list/save/remove`、`orders.list/save/updateStatus/remove`） | `backend/seed.ts`、`backend/service.ts`、`backend/http.ts` | 自建零依赖 `node:http` 路由与业务动作，沿用同一商品/订单样本、中文状态词表与校验文案，新增状态/关键字筛选 |
| `modules/business/catalog/pages/catalog/view.mjs` | `frontend/catalog-view-model.ts` + `frontend/catalog-render.ts` | TS 纯函数视图模型与 HTML 渲染，保留统计（总数/在售/库存告警 ≤10/在售均价）与编辑表单，新增筛选 |
| `modules/business/orders/pages/orders/view.mjs` | `frontend/orders-view-model.ts` + `frontend/orders-render.ts` | TS 纯函数，保留按创建时间倒序、状态筛选、金额汇总与状态流转 |
| `shared/ui/common.mjs`、`style.css` | `frontend/index.html` 内联样式、各 render 内部小件 | 取消共享层，逻辑重复（AHA），只共同遵守 `contracts/` |
| 平台外壳与宿主内核门面 | `frontend/app.ts`、`backend/auth.ts`、`backend/file-store.ts`、`backend/sqlite-store.ts` | 界面、登录、角色守卫、CSRF、持久化全部内化 |
| `project.json`、`docs/contracts/storefront.openapi.json`、`docs/` | `contracts/types.d.ts`、`constants.json`、`error-codes.json`、`*.schema.json` | 契约只收类型/常量/错误码/Schema，无运行时逻辑；旧文档目录删除 |
| 根装配配置的 `backends.data` 切换 | `STOREFRONT_BACKEND=file\|sqlite` + `backend/store.ts` 工厂 | 项目自带 file 与 `node:sqlite` 两适配器，业务代码零改动，保留换装实证 |
| `tests/storefront.test.ts`、`backend-switch.test.ts`、`auth-switch.test.ts` | `tests/contract.test.ts`、`e2e.test.ts`、`backend-switch.test.ts` | 契约单测、端到端冒烟、file/sqlite 逐项快照等价实证 |

## 脱离平台证据

对项目全目录执行针对四类平台/根入口字面量（系统门面、装配配置、统一启动器、平台锁文件）的 `grep -RInE` 检索，输出为空；`check.ts` 第 2 项运行时扫描同样确认 0 处禁止引用、0 个非 TS 源码：

| 能力 | 本项目做法 | 不依赖 |
|---|---|---|
| 启动 | `node server.ts` | 根统一启动器、根 `package.json` |
| 构建 | `build.ts` + `stripTypeScriptTypes` | 平台构建器、根装配配置文件 |
| 契约 | `contracts/` 纯声明 | 平台系统别名、平台契约层 |
| 持久化 | 项目自带 file / `node:sqlite` 适配器 | 平台数据系统、平台锁文件 |
| 质量门 | `node check.ts`（5 项）+ `node --test tests/*.test.ts` | 平台全量门禁 |
| 资产 | `assets/design-tokens/` 拷入并留 `.provenance.json`（versioned / contractSurface / removable 均 true） | 运行时引用平台资产桶；升级须显式同步 |

## 目录与验证

```
├── frontend/   # TS 视图模型 + 纯函数渲染 + 浏览器入口 + index.html（dist/ 为编译产物）
├── backend/    # TS node:http 接口、服务、认证守卫、file/sqlite 两适配器（dist/ 为编译产物）
├── contracts/  # 仅 .d.ts / constants.json / error-codes.json / *.schema.json
├── assets/     # 拷入的 design-tokens 及 .provenance.json 出处凭证
├── tests/      # contract.test.ts / e2e.test.ts / backend-switch.test.ts
├── build.ts / server.ts / check.ts / package.json / .gitignore
```

```bash
node build.ts                 # Node 24 stripTypeScriptTypes -> dist/*.mjs
node check.ts                 # 顶层准入 / 源码边界 / 契约一致性 / assets 凭证 / 自带单测
node --test tests/*.test.ts   # 契约单测 + 端到端冒烟 + file/sqlite 换装等价测试
```

零第三方依赖、可整目录拷走独立运行；换后端只改一个环境变量，业务代码零改动，并由 `tests/backend-switch.test.ts` 给出逐项快照一致的实证。
