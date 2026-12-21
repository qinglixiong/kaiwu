# turso 数据适配器契约

状态：冻结
一句话：Turso / libSQL HTTP 适配器：官方 Hrana v2 pipeline（POST /v2/pipeline）执行 SQL；不装驱动。

## 接口面
- `createTursoSql({ url, token, table, fetch? })` → `JsonSqlDataSource` 薄绑定。
- `SqlStore.transaction`：Hrana v2 `baton` 事务会话（BEGIN → 串行语句 → COMMIT/ROLLBACK + close）。

## 行为条款
- `data.ts` = Hrana HTTP 执行器 + JSON 行 DataSource；与 sqlite/sql 系同一套 SQL 可互换。
- 不输出 URL / token；凭据由调用方从本地私有环境注入，不进日志、不进 Git。
- `fetch` 可注入替身供测试。
- 事务内语句经同一 baton 串行提交，回调抛错发送 ROLLBACK 并关闭 baton；不泄漏连接。

## 限制
- 走 HTTP 管线，逐请求计费延迟高于本地 SQLite；适合线上库。

## 不支持
- 不装 @libsql/client 之外的驱动；不做离线缓存。

## 实现
- `foundation/backends/turso/{data,http}.ts`。
