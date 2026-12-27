# web-store

> 消费侧桶 `backend` · 种类 `adapters` · 版本 `0.1.0` · 来源 `platform/backend/adapters/web-store`

## 职责

浏览器宿主存储适配器：实现与 `file-store` / `sqlite-store` 同一份 `RecordStore` 行为契约，
底层用 Web Storage（`window.localStorage`）。零第三方依赖、零 `node:*` 依赖，可直接打包进页面。

## 契约面

实现 `storage-port`（`platform/public/contracts/storage-port`）的 `RecordStore`；由同一套 Conformance Suite 校验：

- Node 侧（内存 Web Storage 替身）：浏览器宿主环境适配 + 全量检查
- 浏览器侧（真实 Chrome + `localStorage`）：同一份套件实跑，证明双宿主行为一致

对外只暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/`。

- `createWebStorageStore({ dir, storage, seed?, now? }): RecordStore`
- `contract.d.ts (RecordStore / StoredRow / StoreOptions / WebStorageLike)`

## 与 file-store 的差别

| 维度 | file-store | web-store |
|---|---|---|
| `dir` 含义 | 真实目录 | 键前缀（`<dir>/<collection>`） |
| 持久化介质 | JSON 文件 + 原子改名 | Web Storage 单键 JSON |
| 宿主 | Node | 浏览器（同构时也可用于 Node 测试） |
| 容量与事务 | 受文件系统约束 | 受浏览器配额约束，无事务 |

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。

## 来源竖切

- `platform/backend/adapters/file-store`（同一行为契约的宿主差异实现）
- `platform/public/contracts/storage-port`（conformance 套件 + 浏览器宿主环境）
