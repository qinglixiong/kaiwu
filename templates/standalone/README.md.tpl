# {{title}}（{{id}}）

独立 TypeScript-first ESM 项目模板。业务源码使用 TypeScript；MJS 仅作为 Node 宿主、构建和检查的薄入口。项目不依赖 Kaiwu 平台私有源码或 workspace 路径。

## 环境

- Node.js >=22.6（本模板是 Node 服务模板；Node 仅作为该产品的运行时与开发工具链，不影响其他运行时产品）
- npm
- TypeScript 7.1.2（本地 devDependency，版本锁定）

## 快速开始

```bash
npm install
npm run typecheck
npm run build
npm test
npm start
```

默认服务地址：`http://127.0.0.1:5199/`，可通过 `HOST` / `PORT` 覆盖。

> 运行时说明：Kaiwu 平台核心不强制 Node.js 生产运行时；如产品面向 Cloudflare Workers、浏览器或其他运行时，应选择/扩展对应模板，而不是把本模板当作唯一基线。

## 目录

- `frontend/`：浏览器端 TypeScript 逻辑
- `backend/`：服务端 TypeScript 路由与应用逻辑
- `contracts/`：机器可读契约和类型声明
- `tests/`：契约和端到端测试
- `assets/`：可选的 provenance-tracked 能力资产
- `build.mjs` / `server.mjs` / `check.mjs`：薄工具入口

## 类型与构建边界

- `npm run typecheck` 使用项目本地 `tsc --noEmit`；Node 执行 TS 的 type stripping 不会检查类型。
- `npm run build` 先类型检查，再把源码生成 ESM 运行产物。
- 前端与后端按运行环境分离，不混用 DOM / Node / Worker 全局类型。
- 生成产物位于 `frontend/dist`、`backend/dist`，不手动编辑。

## 独立性

将本目录复制到任意独立仓库后，执行上述安装、类型检查、构建、测试和启动命令即可。不得引用 Kaiwu 仓库私有路径。
