# postgres 数据适配器契约

状态：冻结
一句话：PostgreSQL DataSource 实现；一行一实体，id 主键，data JSONB/TEXT。

## 行为条款
- 驱动不进地基：组合根注入 `query(text, params)`，本适配器只生成 SQL 与映射。
- 表名经 `safeName` 白名单校验（`^[A-Za-z_][A-Za-z0-9_]*$`）。

## 限制
- 依赖调用方提供可用 Postgres 连接；连接池归注入方。

## 不支持
- 不自带迁移（DDL 经 SqlStore.batch 幂等执行）；不认识业务表结构。

## 实现
- `foundation/backends/postgres/data.ts`。
