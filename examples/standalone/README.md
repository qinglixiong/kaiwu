# 独立待办应用最小样例（standalone）

> **身份：最小独立运行验证样例，不是产品模板或生产应用。** 用于证明一个小型产品可以拥有自己的 UI、HTTP 入口、契约和本地持久化，而不依赖 Kaiwu 平台仓库运行。

## 本地运行

当前 `package.json` 声明 Node `>=24.0.0`，只适用于该样例。

```bash
cd examples/standalone
npm run build
npm run check
npm test
npm start
```

默认地址 `http://127.0.0.1:5199/`。可用 `PORT` 和 `STANDALONE_DATA_FILE` 覆盖端口和本地数据文件。

## 结构

- `frontend/`：TypeScript 视图模型、渲染和浏览器入口；
- `backend/`：TypeScript HTTP、待办用例和本地 JSON 存储；
- `contracts/`：类型、常量、错误和待办 Schema；
- `assets/`：可选的显式复制能力资产；
- `tests/`：当前 `.mjs` 单元和端到端测试。

## 当前工程限制

当前无 `tsconfig.json` 和本地 TypeScript 编译器依赖；Node 原生 `stripTypeScriptTypes` 不执行静态类型检查。`build.mjs`、`server.mjs`、`check.mjs` 和 `.mjs` 测试是存量第一方 MJS，需按 ADR-0073 迁移。样例仅使用本地 JSON 文件，不提供身份认证、权限、备份或生产级数据保护。

## 设计约束

本项目用于证明脱离平台运行，不用于证明某个三目录结构适用于所有产品。新产品应按业务边界选择目录；跨模块契约清晰，Domain/Application 不依赖具体 HTTP、文件系统或供应商实现。
