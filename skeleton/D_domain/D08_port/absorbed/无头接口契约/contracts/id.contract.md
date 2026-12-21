# Id 契约

状态：冻结
一句话：业务只依赖"拿到合法 ID"，生成算法归适配器。

## 接口面
- `IdGenerator.newId(): string`（`Id = string`，见 data-source 契约）

## 行为条款
- 业务/领域代码不得自行拼 ID 或依赖 ID 的内部格式（可排序性、前缀等）。
- ID 全局唯一性由适配器保证。

## 限制
- 返回值必须是字符串。

## 不支持
- 不提供批量取 ID、ID 反解、命名空间隔离。

## 实现
- `foundation/kernel/defaults/id.ts`（默认件）。
