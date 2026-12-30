# contract-helpers

> 消费侧：public · 种类：test-suites · 版本：0.1.0 · 来源：`platform/public/test-suites/contract-helpers`

## 职责

可复用的一致性契约断言套件，供适配器和产品测试复用。重点验证 Adapter 形状、CRUD/非法输入语义和能力卸载后的依赖清理。它是测试期工具，不进入产品运行时依赖。

## 契约面

- `contract.d.ts`、`manifest.json`、`version.json` 和 `tests/`；
- `assertStoreContract(config): ContractResult`；
- `assertStoreShape(adapter): string[]`；
- `assertUninstallClean(files, capability): boolean`；
- `defineStoreContractTests` 测试约定。

历史来源为旧 E04 DataSource 契约套件和 D08 contract-suite 文档；这些路径只作 provenance，不是当前架构标准。

## 当前工程状态

内部实现为 TypeScript。若现有测试或自动化仍包含第一方 MJS 文件，按 TypeScript 源码政策 ADR-0073（`platform/governance/decisions/adr/ADR-0073-TypeScript统一第一方源码与运行时解耦.md`）迁移；不得新增 MJS 测试源码。测试调用方应显式选择需要的契约，不要把所有测试套件强制应用于不相关模块。

## 退出

产品侧删除 `assets/<cap>/` 并移除测试引用即可退出；显式升级，不覆盖本地测试修改。
