# Assembly 契约（D08 端口）

状态：冻结（Wave 0 自旧地基 foundation/kernel/ports/assembly.contract.md 迁移）
一句话：装配根交给模块的能力包；模块用它造领域服务，不认识具体适配器。

## 接口面
- `AssemblyContext = { source<T>(collection: string): DataSource<T>; ids: IdGenerator; clock: Clock; logger?: Logger }`
- `RemoteReadCacheRule = { ttlMs: number; staleMs?: number }`
- `RemoteCachePolicy = { reads?: Record<string, Rule>; writes?: Record<string, readonly string[] | '*'>; bypass?: readonly string[] }`

## 行为条款
- 模块经 source(集合名) 取数据源，实现由装配根按部署/配置选，模块不认识。
- RemoteCachePolicy 由项目声明、通用实现消费：未列入 reads 的方法不缓存；writes 成功后失效对应读资源，'*' 清空全部；bypass 名单内的方法永不缓存。
- 具体实体类型由模块在自己的装配里收窄，内核不认识业务类型。

## 限制
- ttlMs / staleMs 单位毫秒；bypass 名单仅作策略完整性与审计，不参与缓存。

## 不支持
- 不向模块暴露部署开关、适配器实例、环境变量。

## 实现
- 迁移源：foundation/kernel/ports/assembly.ts（形状唯一定义）；装配发生在 foundation/kernel/compose/。
- 新实现落点：C_application/C05_composition_root（Wave 1，唯一允许认识所有层、只接线不写规则）。