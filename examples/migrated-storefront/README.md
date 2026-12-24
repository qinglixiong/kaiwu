# 商城前台 · 独立迁移版（migrated-storefront）

把旧 `projects/storefront/`（host 运行形态，依赖平台系统门面、根装配配置与根启动入口）按 16 条新口径迁成**完全自包含项目**：恒定前端 / 后端 / 契约三目录（资产、测试另计），零第三方依赖，Node 24+ 一条 `node server.mjs` 独立运行。

## 一条命令独立运行

```bash
cd examples/migrated-storefront
node server.mjs                                  # http://127.0.0.1:5198/（/catalog、/orders）
PORT=5300 node server.mjs                        # 自选端口
STOREFRONT_BACKEND=sqlite node server.mjs        # 切换到 Node 24 内置 node:sqlite
STOREFRONT_DATA_FILE=/tmp/sf.json node server.mjs
```

启动前自动调用 `build.mjs`（Node 24 原生 `stripTypeScriptTypes`）把 `frontend/*.ts`、`backend/*.ts` 编译到各自 `dist/*.mjs`。演示账号：`admin / admin123`（可写）、`viewer / viewer123`（只读）；写操作需会话 + `x-csrf-token`。默认数据落在 `.data/storefront.json`（file）或 `.data/storefront.sqlite`（sqlite）。

## 与旧 storefront 的对应关系

| 旧 `projects/storefront/` | 本迁移项目 | 变化 |
|---|---|---|
| `server.mjs`（`seed` + `actions`，`compositionRoot`） | `backend/service.ts` + `backend/http.ts` + `backend/seed.ts` | 自建 `node:http` 路由与业务动作，保留原 7 个动作语义与种子数据 |
| `modules/business/catalog/pages/catalog/view.mjs` | `frontend/catalog-view-model.ts` + `frontend/catalog-render.ts` | TS 纯函数视图模型与 HTML 渲染，保留统计/库存告警/编辑表单，新增筛选 |
| `modules/business/orders/pages/orders/view.mjs` | `frontend/orders-view-model.ts` + `frontend/orders-render.ts` | TS 纯函数，保留排序、状态筛选、金额汇总与状态流转 |
| `shared/ui/common.mjs`、`style.css` | `frontend/index.html` 内联样式、各 render 内部小件 | 取消共享层，逻辑重复（AHA），只共同遵守 `contracts/` |
| 平台外壳与宿主内核门面 | `frontend/app.ts`、`backend/auth.ts`、`backend/file-store.ts`、`backend/sqlite-store.ts` | 界面/登录/CSRF/持久化全部内化，取消平台外壳与宿主内核 |
| `project.json`、`docs/contracts/storefront.openapi.json` | `contracts/types.d.ts`、`constants.json`、`error-codes.json`、`*.schema.json` | 契约收声明（类型/常量/错误码/校验规则），无运行时逻辑 |
| 根装配配置的 `backends.data` 切换 | `STOREFRONT_BACKEND=file\|sqlite` + `backend/store.ts` 工厂 | 项目自带 file 与 node:sqlite 两适配器，业务代码零改动 |
| `tests/storefront.test.mjs`、`backend-switch.test.mjs`、`auth-switch.test.mjs` | `tests/contract.test.mjs`、`e2e.test.mjs`、`backend-switch.test.mjs` | 项目级契约单测、端到端冒烟、换装等价实证 |

## 脱离平台的证据

全目录（含 README 与门禁脚本）对平台系统门面、根装配配置、根启动入口、平台锁文件四类字面量均零命中；`check.mjs` 第 2 项也以运行时扫描确认 0 处禁止引用与 0 个非 TS 源码：

对项目全目录执行 `grep -RInE` 检索上述四类平台/根入口字面量，输出为空；`check.mjs` 第 2 项同步以运行时扫描守界。

| 能力 | 本迁移项目做法 | 不依赖 |
|---|---|---|
| 启动 | `node server.mjs` | 根统一启动器、根 `package.json` |
| 构建 | `build.mjs` + `stripTypeScriptTypes` | 平台构建器、根装配配置文件 |
| 契约 | `contracts/` 纯声明 | 平台系统别名、平台契约层 |
| 持久化 | 项目自带 file / `node:sqlite` 适配器 | 平台 E04 数据系统、平台锁文件 |
| 质量门 | `node check.mjs`（5 项）+ `npm test` | 平台全量门禁 |
| 资产 | `assets/design-tokens/` 由 `platform/tools/copy-asset.mjs` 拷源码并留 `.provenance.json`（versioned / contractSurface / removable 均 true） | 运行时引用平台资产桶；升级须显式同步 |

## 目录与验证

```
├── frontend/   # TS 视图模型 + 纯函数渲染 + 浏览器入口 + index.html（dist/ 为编译产物）
├── backend/    # TS node:http 接口、服务、认证守卫、file/sqlite 两适配器（dist/ 为编译产物）
├── contracts/  # 仅 .d.ts / constants.json / error-codes.json / *.schema.json
├── assets/     # 拷入的 design-tokens 及 .provenance.json 出处凭证
├── tests/      # contract.test.mjs / e2e.test.mjs / backend-switch.test.mjs
├── build.mjs / server.mjs / check.mjs / package.json
```

```bash
npm run build   # TS -> .mjs
npm run check   # 顶层准入 / 源码边界 / 契约一致性 / assets 凭证 / 自带单测
npm test        # 契约单测 + 端到端冒烟 + file/sqlite 换装等价测试（自动清理临时进程与数据）
```

## 迁移代价与收益

- **代价**：内化登录/CSRF、HTTP 路由、文件与 SQLite 适配器、前端 HTML 渲染与事件层；原平台宿主提供的多项目同壳切换、统一账号管理与审计外框不再自带，需项目自行扩展（非本轮范围）。
- **收益**：目录从 `project.json`/`modules`/`shared` 收敛为恒定三目录；源码 TS 化、无共享层、契约集中声明；零第三方依赖、可整目录拷走独立运行；换后端只改一个环境变量，业务代码零改动，并由 `tests/backend-switch.test.mjs` 给出逐项快照一致的实证。
