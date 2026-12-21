# Server 契约

状态：演进中（007 新增 SqlStore；2026-12-18 增可选 transaction；既有形状冻结）
一句话：地基服务端标准入口——部署组合根用统一参数装配各项目 API；零 IO、零业务。

## 接口面
- `NormalizedRequest = { method; action; query; headers; cookies; body }`
- `ApiResult = { status: number; body: unknown; text?; cookies?: ApiCookie[]; headers?: Record<string, string> }`
- `KeyValueStore.get(key): Promise<string|null> / set(key, value): void / delete(key): void / listKeys(): Promise<string[]>`
- `SqlStore.exec(text, params?): Promise<Record<string, unknown>[]>`
- `SqlStore.batch(statements): Promise<void>`
- `SqlStore.transaction?<R>(work: (tx: SqlStore) => Promise<R>): Promise<R>（可选）`
- `ServerApiFactory(deps: { bootstrap; db: KeyValueStore; source: SourceFactory; env }) => (req: NormalizedRequest) => Promise<ApiResult>`

## 行为条款
- `action` 是唯一路由键；页面、`/api/*`、`/api/auth/*`、AI 动作都是同一后端服务里的普通路由，不是另一扇门。
- `SqlStore`：地基只提供连接与执行，不拥有任何表——DDL 与表结构归项目层 schema 注册表，适配器只负责把 SQL 送到具体数据库。
- `exec` 返回 SELECT 的行（对象数组）；非查询语句返回空数组。
- `batch` 逐条落地，失败即抛；用于幂等 DDL 与迁移。
- `transaction` 可选：把一组读写放进同一事务，回调抛错自动回滚；不支持的适配器不实现，调用方必须判空。
- `headers`（如公开只读接口的 Cache-Control）由项目/应用壳声明，部署层负责落地。

## 限制
- `KeyValueStore` 的值是字符串；`env` 是部署平台注入的本地私有 env，项目按自己的键前缀取管理凭据。

## 不支持
- 不提供 WebSocket、文件上传流、定时任务。

## 实现
- 热铁盒：云函数 + 平台 KV + kv 数据适配器；full-server：Node 进程（默认端口 18090）+ SQLite/Turso；edge：边缘运行时。动作分发语义各形态一致。
