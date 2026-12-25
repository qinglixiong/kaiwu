# shared-types

> 消费侧桶 `public` · 种类 `contracts` · 版本 `0.1.0` · 来源 `platform/public/contracts/shared-types`

## 职责

技术中立共享类型与协议常量契约：只放声明与纯校验不变量，前后端各自实现逻辑、只共同遵守本声明。
竖切自独立迁移样板的 contracts/types.d.ts、error-codes.json、entity-id.schema.json 与 D08 端口声明。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现文件。

- `contract.d.ts (ErrorCode / ApiOk / ApiErrorBody / DataSource / Record 类型面)`
- `data/error-codes.json + data/entity-id.schema.json + contract.json`
- `isValidEntityId / assertEntityId / isErrorCode / assertErrorCode`

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。
`tests/` 下的卸载测试以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切

- examples/migrated-storefront/contracts/types.d.ts
- examples/migrated-storefront/contracts/error-codes.json
- examples/migrated-storefront/contracts/entity-id.schema.json
- archive/legacy-platform/contracts/D08_port/contracts/data-source.md
