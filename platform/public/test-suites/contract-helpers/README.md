# contract-helpers

> 消费侧桶 `public` · 种类 `test-suites` · 版本 `0.1.0` · 来源 `platform/public/test-suites/contract-helpers`

## 职责

可复用一致性契约断言套件（竖切自 E04 DataSource 契约套件与 D08 contract-suite 约定）：断言适配器形状、CRUD 与非法输入失败语义。
只住测试侧，不进 src 运行依赖；提供 defineStoreContractTests 规范供各适配器复用，并提供卸载断言。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现文件。

- `assertStoreContract(config): ContractResult`
- `assertStoreShape(adapter): string[]`
- `assertUninstallClean(files, capability): boolean`
- `defineStoreContractTests 约定（contract.d.ts）`

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。
`tests/` 下的卸载测试以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切

- archive/legacy-platform/data/E04_persistence/tests/contract-suite.mjs
- archive/legacy-platform/contracts/D08_port/contracts/contract-suite.md
