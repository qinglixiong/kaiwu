# shared-types

> 消费侧：public · 种类：contracts · 版本：0.1.0 · 来源：`platform/public/contracts/shared-types`

## 职责

提供技术中立、可跨前后端消费的共享类型和协议常量。只表达声明、标识符规则和纯校验不变量；业务实现和存储逻辑由各产品/适配器负责。

## 契约面

- `contract.d.ts`、`manifest.json`、`version.json` 和 `tests/` 是公开契约面；
- `src/*.ts` 是内部实现，不得被消费者私有导入；
- `ErrorCode`、`ApiOk`、`ApiErrorBody`、`DataSource`、`Record` 等类型；
- `data/error-codes.json`、`data/entity-id.schema.json` 和 `contract.json`；
- `isValidEntityId`、`assertEntityId`、`isErrorCode`、`assertErrorCode`。

历史来源包含独立迁移样例中的 `contracts/types.d.ts`、错误码和 Entity ID Schema，以及旧 D08 端口资料。旧 D08 路径仅为 provenance，不是当前架构依赖或规范来源。

## 退出与升级

产品侧删除 `assets/<cap>/` 并移除引用即可退出。源码按显式复制方式分发；升级先查看差异并保留本地修改。能力包不注册、不上报、不依赖其他能力包。测试验证契约和卸载后无残留引用。
