# remote 数据适配器契约

状态：冻结
一句话：HTTP DataSource 实现，调用后端/云函数暴露的 REST 接口；零第三方依赖（原生 fetch）。

## 接口面
- `HttpDataSourceOptions = { baseUrl: string; resource: string; fetchImpl?: typeof fetch }`
- 路由约定：`resource` 为 `'todos'` → `/todos`、`/todos/:id`；查询端点 `POST /todos/query`（`QuerySpec`）、`/grouped`（`GroupedQuerySpec`）、`/keys`（`KeyQuerySpec`）、`/aggregate`（`AggregateSpec`）。
- `HttpDataSource` 实现 `select` / `selectGrouped` / `selectKeys` / `aggregate`，统一 POST JSON 到上述端点；错误响应 `{ error }` 的文案原样抛出（400 非法字段/游标/分组等）。

## 行为条款
- `GET /:resource` 支持 `limit/offset/cursor/where/orderBy/direction` 并交给服务端 `source.list`（`where` 为 JSON 对象，`cursor` 优先于 `offset`）。
- 查询端点在服务端调用 `querySource` / `groupedQuerySource` / `queryKeysSource` / `aggregateSource`：底层源能下推就下推（关系源返回 `engine='sql'`），否则服务端内存等价求值（`engine='memory'`）；客户端只拿结果页，不拉全量行。
- 读缓存由 `RemoteCachePolicy`（assembly 契约）声明：TTL 内直读内存缓存，过期后 `staleMs` 窗口内可作旧数据兜底并后台刷新。
- 写成功后按 `writes` 声明失效读资源；`bypass` 名单内方法永不缓存。
- `fetchImpl` 可注入替身供测试。

## 限制
- 请求/响应体可 JSON 序列化。

## 不支持
- 不支持流式响应、二进制、WebSocket。

## 实现
- `foundation/backends/remote/data.ts`；wire 协议见 `remote/wire`。
