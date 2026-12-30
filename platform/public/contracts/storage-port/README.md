# storage-port

> Consumer: public · Kind: contracts · Version: 0.2.0

Storage Port 的公共行为契约与共享 Conformance Suite。适配器（如 `file-store`、`sqlite-store`）实现 `RecordStore` 结构面，并由同一套 suite 验证行为一致。

## 契约面

- `contract.d.ts`：`StoredRow`、`StoreOptions`、`RecordStore`、`RecordStoreFactory`。
- `src/conformance.ts`：纯编排的 `runStoragePortConformance(adapter, environment)`，覆盖 CRUD、seed、时间戳、防御性拷贝、replace/write 别名、持久化、非法集合名、非数组输入与 seed 不被修改。
- `src/node.ts`：Node 宿主环境（临时目录，`runNodeStoragePortConformance`）。
- `src/browser.ts`：浏览器宿主环境（键前缀代替目录，`runBrowserStoragePortConformance`）。
  两个宿主共用同一份 suite —— 这是「同一能力换宿主不改行为」的可验证形式。
- `src/index.ts`：公共导出。

## 行为约定

- 集合名必须匹配 `^[a-z0-9][a-z0-9_-]*$`，非法名称（路径穿越、大写、斜杠、空名、空白）必须抛错。
- `save` 在缺少 `id` 时生成非空 ID；更新保留 `createdAt` 并刷新 `updatedAt`。
- `list/get/save` 返回值不得因顶层字段修改而改变已存数据；`replace/write` 拒绝非数组。
- 同一 `dir` 重建 store 后数据仍可读；seed 只在集合无数据时生效，且不修改调用方传入的 seed。

## 双宿主

| 宿主 | 隔离空间 | 环境适配 | 已知实现 |
|---|---|---|---|
| Node | 真实临时目录 | `createNodeConformanceEnvironment` | `file-store`、`sqlite-store` |
| 浏览器 | Web Storage 键前缀 | `createBrowserConformanceEnvironment` | `web-store` |

浏览器里没有同步文件 IO，所以宿主的“目录”退化为 key 前缀（`<dir>/<collection>`）；
需要大容量或事务语义时应换异步 Port（IndexedDB），不在此契约内硬塞。

## 边界

本包只定义 Port 与 Conformance，不实现持久化、事务调度、迁移或备份；不绑定具体存储引擎或云厂商。

## 统一适配器工厂导出（`StorageAdapterFactory` / `createStore`）

所有存储适配器包的运行时公开入口（`src/index.ts`）统一导出 `createStore`（类型别名 `StorageAdapterFactory`）：
`(options?: StoreOptions, environment?: StorageAdapterEnvironment) => RecordStore`。

- `file-store` / `sqlite-store`：`createStore({ dir })`，`dir` 省略时默认 `.kaiwu-store`；
- `web-store`：`createStore({ dir }, { webStorage })`（亦兼容首参 `options.storage` 与浏览器 `globalThis.localStorage`），未提供可用 Web Storage 时显式抛错、绝不静默丢持久化。

消费方（如受控骨架 `storage.ts`）只写 `import { createStore } from '<适配器锚点>'`，不再需要按实现 id 猜测 `createJsonFileStore` 等导出名映射。

