# Logger 契约

状态：冻结
一句话：业务只依赖"能记日志"，输出渠道归适配器。

## 接口面
- `Logger.info(message: string, fields?: Record<string, unknown>): void`
- `Logger.warn(message: string, fields?: Record<string, unknown>): void`
- `Logger.error(message: string, fields?: Record<string, unknown>): void`

## 行为条款
- 三个级别，同步调用、不返回 Promise；失败不得抛错打断业务。
- 结构化字段走 `fields`，不往 `message` 里拼字符串。

## 限制
- `fields` 值须可 JSON 序列化。

## 不支持
- 不提供日志级别配置、采样、传输重试——这些归适配器与运行时。
- 凭据（token / password / API Key）不得写入日志，无例外。

## 实现
- `foundation/kernel/defaults/logger.ts`（默认件）。
