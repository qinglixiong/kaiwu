# shared-types

> 消费侧：public · 种类：contracts · 版本：0.2.0 · 来源：`platform/public/contracts/shared-types`

## 职责

提供技术中立、可跨前后端消费的共享类型和协议常量。只表达声明、标识符规则和纯校验不变量；业务实现和存储逻辑由各产品/适配器负责。

## 契约面

- `contract.d.ts`、`manifest.json`、`version.json` 和 `tests/` 是公开契约面；
- `src/*.ts` 是内部实现，不得被消费者私有导入；
- `ErrorCode`、`ApiOk`、`ApiErrorBody`、`DataSource`、`Record` 等类型；
- `data/error-codes.json`、`data/entity-id.schema.json` 和 `contract.json`；
- `isValidEntityId`、`assertEntityId`、`isErrorCode`、`assertErrorCode`；
- `toErrorEnvelope`、`isErrorEnvelope`、`assertErrorEnvelope`、`ERROR_CODE_META`。

## 统一错误模型（0.2.0 起）

错误只有一份形状：`ErrorEnvelope = { ok: false, error: { code, message, category, httpStatus, retryable, details?, traceId? } }`。
`code` 是稳定机器码，人读文案在 `message`；`category / httpStatus / retryable` **一律由 `ERROR_CODE_META` 派生**，任何适配器（HTTP、IPC、文件、云函数）都不得自己编一套状态码映射。`details` 只放字段级问题（`path` + `message`），不放堆栈或内部实现细节；`traceId` 由调用链首端生成并逐层透传。

| code | category | httpStatus | retryable | 典型场景 |
|---|---|---|---|---|
| UNAUTHORIZED | auth | 401 | 否 | 未登录/令牌失效 |
| FORBIDDEN | auth | 403 | 否 | 已登录但无权限 |
| VALIDATION_FAILED | validation | 422 | 否 | 字段内容不合法 |
| BAD_JSON | validation | 400 | 否 | 请求体不是合法 JSON |
| NOT_FOUND | not-found | 404 | 否 | 资源不存在 |
| CONFLICT | conflict | 409 | 否 | 乐观锁版本冲突（`expectVersion` 不匹配） |
| METHOD_NOT_ALLOWED | routing | 405 | 否 | 路径存在但方法不支持 |
| INTERNAL_ERROR | server | 500 | 是 | 未预期异常（幂等请求可重试） |

机器可读形状见 `data/error-envelope.schema.json`；`ApiErrorBody` 是历史名，语义等同 `ErrorEnvelope`。

历史来源包含独立迁移样例中的 `contracts/types.d.ts`、错误码和 Entity ID Schema，以及旧 D08 端口资料。旧 D08 路径仅为 provenance，不是当前架构依赖或规范来源。

## 退出与升级

产品侧删除 `assets/<cap>/` 并移除引用即可退出。源码按显式复制方式分发；升级先查看差异并保留本地修改。能力包不注册、不上报、不依赖其他能力包。测试验证契约和卸载后无残留引用。
