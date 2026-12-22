# Remote Wire 契约（B07 协议与契约 · REST 数据 wire）

状态：冻结（Wave 0 自旧地基 foundation/backends/remote/contract.md 的接口面与 wire 条款迁移）
一句话：HTTP 数据访问的 wire 协议——端侧只认路由与 JSON 形状，不认底层存储。

## 接口面
- `HttpDataSourceOptions = { baseUrl: string; resource: string; fetchImpl?: typeof fetch }`
- 路由约定：resource 为 'todos' → /todos、/todos/:id；查询端点 POST /todos/query（QuerySpec）、/grouped（GroupedQuerySpec）、/keys（KeyQuerySpec）、/aggregate（AggregateSpec）。
- 错误响应形状 `{ error }`，文案原样抛出（400 非法字段/游标/分组等）。
- 查询模型与 DataSource 契约一致（QuerySpec/GroupedQuerySpec/KeyQuerySpec/AggregateSpec，见 D08 data-source）。

## 行为条款
- GET /:resource 支持 limit/offset/cursor/where/orderBy/direction 并交给服务端 source.list（where 为 JSON 对象，cursor 优先于 offset）。
- 查询端点在服务端调用 querySource/groupedQuerySource/queryKeysSource/aggregateSource：底层源能下推就下推（关系源 engine='sql'），否则服务端内存等价求值（engine='memory'）；客户端只拿结果页，不拉全量行。
- 读缓存由 RemoteCachePolicy（D08 assembly 契约）声明：TTL 内直读内存缓存，过期后 staleMs 窗口内可作旧数据兜底并后台刷新。
- 写成功后按 writes 声明失效读资源；bypass 名单内方法永不缓存。
- fetchImpl 可注入替身供测试。

## 限制
- 请求/响应体可 JSON 序列化。
- 零第三方依赖（原生 fetch）。

## 不支持
- 不支持流式响应、二进制、WebSocket。

## 实现
- 迁移源：foundation/backends/remote/data.ts（wire 协议见 remote/wire）。
- 新实现落点：client-runtime/A06_data_access（端侧 client）+ contracts/B07_contract（DTO/schema）+ data/E04_persistence（服务端查询端点底层源）；Wave 1 端侧对 B07 契约先用 mock，契约测试守缝（I03）。