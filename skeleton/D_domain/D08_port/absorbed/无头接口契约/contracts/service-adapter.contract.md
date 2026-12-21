# ServiceAdapter 契约

状态：冻结（机制冻结；能力枚举可增，增一类改 `SERVICE_CAPABILITIES` 一处）
一句话：地基只定义"能力 → 适配器 → 配置字段声明"的形状；目录由生成器汇总，不进数据库。

## 接口面
- `SERVICE_CAPABILITIES` 固定枚举 6 类：`mail`（邮件）/ `sms`（短信）/ `database`（数据库）/ `storage`（对象存储）/ `deploy`（部署）/ `credential`（通用凭据）
- `AdapterDescriptor = { capability; key; name; description; fields: AdapterField[] }`（不含函数，给界面表单与接口）
- `AdapterField = { key; label; type: 'text'|'secret'|'select'|'switch'|'number'; required; placeholder?; options?; defaultValue?; help? }`
- `AdapterCatalog.descriptors() / has(key) / capabilityOf(key) / create(key, config)`
- `ServiceAdapterSpec = { capability; key; name; description?; fields; create(config) }`

## 行为条款
- 每个适配器在约定位置导出 `adapterSpec`，由生成器汇总为 `foundation/backends/adapters.generated.ts`；与代码一一对应，不做仅数据库登记的假上架。
- `create(key, config)` 对未在册 key 直接抛错。
- 界面按 `fields` 自动渲染配置表单；`secret` 类型值走凭据流程，不进日志、不进 Git。
- 服务实例按项目登记（驾驶舱项目子表），目录本身只读。

## 限制
- `key` 在能力内唯一；一个项目可同时用多个实例（如生产库 + 归档库 + 多个对象存储）。

## 不支持
- 目录不做版本管理、不做运行时健康探测（实例状态归驾驶舱）。

## 实现
- 形状由 `foundation/kernel/ports/service-adapter.ts` 唯一定义；目录见 `foundation/backends/adapters.generated.ts`。
