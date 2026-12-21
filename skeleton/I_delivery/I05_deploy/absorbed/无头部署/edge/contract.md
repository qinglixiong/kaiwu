# edge 部署契约

状态：演进中
一句话：边缘运行时部署——ServerApiFactory 装进边缘函数入口。

## 行为条款
- `server/entry.ts` 为边缘入口；`build/vite.server.config.ts` 打包服务端部分。
- API 动作与 full-server / hotbox 共用同一动作分发语义（ServerApiFactory 契约）。

## 限制
- 受边缘运行时约束：无长驻内存、无本地文件系统、无 node:sqlite。

## 不支持
- 不支持 WebSocket、本地 SQLite 文件库；数据请用 remote 数据源或托管 SQL。

## 实现
- `foundation/deploys/edge/{build,server}`。
