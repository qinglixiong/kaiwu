# 验收台布局样例（console）

> **身份：历史架构验证/演示项目，不是 Kaiwu 当前治理入口，也不是生产管理控制台。** 该项目用于展示静态布局切片、目录元数据、文档正文和本地笔记的独立呈现方式。

## 当前保留能力

- 六个静态布局切片；
- 目录树只展示元数据，不内嵌完整文件正文；
- 文档树展示项目内置的样例 Markdown 内容；
- 本地笔记 API 与 JSON 持久化；
- 自带静态服务，不依赖平台运行时。

项目内嵌的治理文档正文是样例数据快照，不是当前权威规范。当前 Kaiwu 文档以 `platform/governance/` 的现行 owner 文档为准。

## 本地运行

当前 `package.json` 声明 Node `>=24.0.0`，只适用于本样例。

```bash
cd projects/console
npm run build
npm run check
npm test
npm start
```

默认地址 `http://127.0.0.1:5204/`。本地笔记数据写入 `.data/`。

## 代码地图

- `frontend/`：TypeScript 页面入口、视图模型、HTML 渲染；
- `backend/`：TypeScript HTTP、静态资源、文档/目录种子数据和本地笔记存储；
- `contracts/`：切片、接口和错误声明；
- `out/`：旧派生站点遗留产物，不是当前源码入口，不应手工修改；
- `tests/`：当前 `.mjs` 契约和端到端测试。

## 当前工程限制

本项目没有 `tsconfig.json` 和本地 TypeScript 编译器依赖；当前构建转译不等于静态类型检查。`build.mjs`、`check.mjs`、`server.mjs` 和 `.mjs` 测试属于存量第一方 MJS，需按 ADR-0073 迁移。项目不具备生产级账号、权限、备份或多用户协作保障。

## 修改约束

目录树与文档正文继续分离；不要把整份仓库文档塞入目录元数据。若更新内嵌文档样例，必须明确它是样例快照并避免复制已过期的规范作为当前指令。
