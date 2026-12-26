# {{title}}（{{id}}）

独立 TypeScript-first ESM 项目模板。第一方手写源码（包括业务、构建、启动、检查和测试入口）统一使用 TypeScript；生成的 JavaScript/MJS 仅作为运行产物，不是手写源码。项目不依赖 Kaiwu 平台私有源码或 workspace 路径。

## 环境

- Node.js >=26（本模板是 Node 服务模板；只约束采用此模板的产品，不约束其他运行时产品）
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

> 运行时说明：Kaiwu 平台核心不强制 Node.js 生产运行时；本模板仅面向选择 Node ESM 服务的产品。如产品面向 Cloudflare Workers、浏览器或其他运行时，应选择/扩展对应模板，而不是把本模板当作唯一基线。

## 目录

- `frontend/`：浏览器端 TypeScript 逻辑
- `backend/`：服务端 TypeScript 路由与应用逻辑
- `contracts/`：机器可读契约和类型声明
- `tests/`：契约和端到端测试
- `assets/`：当前模板使用 `project-gate 0.2.0` 自适应产品准入资产；它验证声明、运行目标、能力副本与安全边界，不规定产品目录布局
- `build.ts` / `server.ts` / `check.ts`：TypeScript 工具入口

## 类型与构建边界

- `npm run typecheck` 使用项目本地 `tsc --noEmit`；Node 执行 TS 的 type stripping 不会检查类型。
- `npm run build` 先类型检查，再把源码生成 ESM 运行产物。
- 前端与后端按运行环境分离，不混用 DOM / Node / Worker 全局类型。
- 生成产物位于 `frontend/dist`、`backend/dist`，不手动编辑。

## 独立性

将本目录复制到任意独立仓库后，执行上述安装、类型检查、构建、测试和启动命令即可。不得引用 Kaiwu 仓库私有路径。

## 产品准入\n\n`project.config.json` 使用 `kaiwu.product/2` 声明产品身份、运行目标、命令、契约和能力依赖。`npm run check` 通过本地 `assets/project-gate/` 验证声明与安全边界；该检查器不要求产品采用固定目录。能力资产安装后由产品仓库独立拥有，升级前必须审查差异。\n