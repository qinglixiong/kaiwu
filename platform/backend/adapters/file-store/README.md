# file-store

> 消费侧桶 `backend` · 种类 `adapters` · 版本 `0.1.3` · 来源 `platform/backend/adapters/file-store`

## 职责

本地 JSON 文件存储适配器（一目录一数据仓，<dir>/<collection>.json 存数组），写入走临时文件+原子改名。
与 sqlite-store 同形状（list/get/save/remove/replace/read/write），零第三方依赖，仅 Node 内置 fs/path/crypto。

## 契约面

实现 `storage-port`（`platform/public/contracts/storage-port`）的 `RecordStore` 行为契约；由 `platform/public/contracts/storage-port/tests/conformance.test.ts` 用同一 Conformance Suite 对 `file-store` 与 `sqlite-store` 校验，任一适配器失败即不通过。

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现文件。

- `createJsonFileStore(options): RecordStore`
- `contract.d.ts (RecordStore / StoredRow / StoreOptions)`

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。
`tests/` 下的卸载测试以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切

- archive/legacy-platform/data/E04_persistence/src/json_file_store.mjs
