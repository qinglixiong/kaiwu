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
- `assets/`：当前模板随附 `project-gate 0.1.3` 迁移期兼容资产（不是长期必选能力）
- `build.ts` / `server.ts` / `check.ts`：TypeScript 工具入口

## 类型与构建边界

- `npm run typecheck` 使用项目本地 `tsc --noEmit`；Node 执行 TS 的 type stripping 不会检查类型。
- `npm run build` 先类型检查，再把源码生成 ESM 运行产物。
- 前端与后端按运行环境分离，不混用 DOM / Node / Worker 全局类型。
- 生成产物位于 `frontend/dist`、`backend/dist`，不手动编辑。

## 独立性

将本目录复制到任意独立仓库后，执行上述安装、类型检查、构建、测试和启动命令即可。不得引用 Kaiwu 仓库私有路径。

## 当前迁移提示

当前模板仍随附 `assets/project-gate/`，其冻结准入数据包含固定目录规则，与平台 ADR-0075 的自适应项目结构目标尚未完全收敛。该副本是已知迁移债务，不代表产品必须长期采用；平台完成消费者迁移后会从新模板移除。产品团队不要基于它新增固定目录门禁或扩展平台耦合。该副本内部 README 是冻结的旧说明，仍含 `0.1.2` 横幅和旧 `--force` 示例；包版本以 `manifest.json` / `version.json` 为准，不要照抄旧升级命令。需要升级时应从 Kaiwu 平台仓库执行 `node kaiwu.ts capability diff <项目> project-gate` 审查差异，再执行 `node kaiwu.ts capability upgrade <项目> project-gate --apply`。
