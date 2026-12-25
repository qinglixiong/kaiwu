# 项目独立自包含最小样板（standalone todos）

一个**完全自包含**的 TypeScript 待办应用：六条目录、零第三方依赖、不经过任何平台装配即可独立运行。

## 一条命令独立运行

```bash
cd examples/standalone
node server.mjs                 # 默认 http://127.0.0.1:5199/
PORT=5300 node server.mjs       # 自选端口
STANDALONE_DATA_FILE=/tmp/todos.json node server.mjs   # 自选数据文件
```

`server.mjs` 启动前自动调用零依赖 `build.mjs`（Node 24 原生 `stripTypeScriptTypes`）把 `frontend/*.ts`、`backend/*.ts` 编译到各自 `dist/*.mjs`，随后自带静态页面服务与 `/api/*` 接口。默认数据落在 `.data/todos.json`（本地 JSON 文件持久化）。

接口：`GET /api/health`、`GET /api/todos`、`POST /api/todos`、`PATCH /api/todos/:id`、`DELETE /api/todos/:id`。

## 脱离平台的能力（证据）

| 能力 | 本样板做法 | 不依赖 |
|---|---|---|
| 启动 | `node server.mjs` 一条命令 | 根 `启动.mjs`、`shell.config.mjs` |
| 构建 | `build.mjs`，Node 24 原生类型擦除，零依赖 | 根 `package.json`、平台构建器 |
| 契约 | `contracts/*.json` + `types.d.ts` 纯声明 | `#platform/*` 别名、平台契约层 |
| 持久化 | 后端 `node:fs/promises` 原子写本地 JSON | `platform.lock.json`、平台数据系统 |
| 质量门 | `node check.mjs` + `node --test tests/*.test.mjs` | `archive/legacy-platform/quality/J06_scripts/脚本/检查全部.mjs` |

源码中不存在 `#platform/`、`shell.config`、`启动.mjs`、`platform.lock.json` 及跨出项目根的 `../..` 引用；把整个 `examples/standalone/` 目录拷到任意有 Node 24 的机器即可运行。

## 目录与职责（恒定前端 / 后端 / 契约）

```
examples/standalone/
├── frontend/    # TypeScript 视图模型（纯函数）、renderPage（纯函数）、浏览器入口、index.html
├── backend/     # TypeScript node:http 接口、JSON 文件持久化；逻辑不共享、允许重复（AHA）
├── contracts/   # 仅声明：types.d.ts、constants.json、error-codes.json、todo.schema.json
├── assets/      # 可选：从平台按 shadcn 式拷源码能力包，每包带 .provenance.json 出处凭证
├── tests/       # contract.test.mjs 单测 + e2e.test.mjs 端到端冒烟
├── build.mjs    # 零依赖 TS -> .mjs 编译脚本
├── server.mjs   # 独立启动入口（静态服务 + /api/*）
├── check.mjs    # 项目级轻量门禁
└── package.json # dev / build / test / check，零依赖
```

**不设 `shared/` 或 `modules/`**：前端与后端各自实现校验/状态逻辑，只共同遵守 `contracts/` 中的声明；平台不是必经关口，`assets/` 仅在需要时拷贝能力源码并留存 `asset/version/date/source` 凭证。

## 项目级验证

```bash
npm run build     # 或 node build.mjs
npm run check     # 或 node check.mjs：顶层准入 / 源码边界 / 契约一致性 / assets 凭证 / 单测
npm test          # 单测 + 端到端冒烟（自动清理临时数据与进程）
```

`check.mjs` 秒级完成，只查本项目，退出码 0 表示通过、1 表示失败。

## 与旧路径对比

| 旧路径 | 本样板 |
|---|---|
| `node 启动.mjs` 统一发现与装配、改 `shell.config.mjs` 剖面 | `node server.mjs` 项目自带入口与静态服务 |
| `platform.lock.json` 与 `#platform/*` 系统门面 | 无平台引用，契约只在项目 `contracts/` |
| `archive/legacy-platform/quality/J06_scripts/脚本/检查全部.mjs` 全量门禁 | `node check.mjs` 项目级五项门禁 |
| 平台按部署形态分层、逻辑共享 | 恒定前端/后端/契约三目录，逻辑重复（AHA），平台资产拷源码留凭证 |
