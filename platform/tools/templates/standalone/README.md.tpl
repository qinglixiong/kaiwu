# {{title}}（{{id}}）

这是 Kaiwu 的 **Node service starter**。它提供一种可独立运行的默认起点，不是所有产品必须采用的目录结构或生产运行时。

> **模板迁移状态：** 当前生成器仍会输出第一方 `build.mjs`、`check.mjs`、`server.mjs` 和 `.mjs` 测试，并复制旧 `project-gate 0.1.2`；项目声明仍为旧 `kaiwu.product/1`。这些是迁移债务，不符合 ADR-0073/0075 的最终目标。生成项目仅作过渡验证样例，不能作为已完成的生产级通用脚手架。

## 环境

- Node.js 26 Active LTS（本模板的生产运行时和开发工具链基线）
- npm（项目本地 lockfile）
- TypeScript 7.1.2（项目本地 devDependency，版本锁定）
- ESM

## 快速开始

```bash
npm ci
npm run typecheck
npm run build
npm test
npm start
```

默认服务地址：`http://127.0.0.1:5199/`，可通过 `HOST` / `PORT` 覆盖。

## 结构

本模板提供一个便于理解的前后端分离默认结构：

- `frontend/`：浏览器端逻辑和视图模型
- `backend/`：Node 应用用例和 HTTP Delivery
- `contracts/`：本模板需要的公开契约
- `tests/`：TypeScript 测试
- `scripts/`：TypeScript 构建、检查和维护脚本
- `dist/`：生成的构建产物，不手动编辑

这些目录是模板默认值，不是 Kaiwu 对所有产品的强制要求。产品可根据实际模块、部署和运行时边界调整。

## 类型与构建边界

- `npm run typecheck` 执行项目本地 `tsc --noEmit`。
- `npm run build` 先执行类型检查，再生成 Node ESM 产物。
- 第一方维护源码、脚本和测试统一 TypeScript；不新增手写 JS/MJS。
- 若未来增加 Browser/Workers 目标，应为目标环境配置独立构建和类型边界，不假设其拥有完整 Node API。

## 独立性

本项目生成后属于自己的 Git 仓库和生命周期。运行时不得访问 Kaiwu 平台仓库；平台能力仅通过显式版本化交付接入。项目可独立安装、类型检查、构建、测试、运行和部署。
