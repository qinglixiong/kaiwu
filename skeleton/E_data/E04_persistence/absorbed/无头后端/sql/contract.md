# sql 通用数据适配器契约

状态：冻结
一句话：把任意"执行一行一 JSON 的 SQL"后端统一成 DataSource 端口；后端只负责执行，不认识业务。

## 接口面
- `SqlQuery = (text: string, params?: readonly unknown[]) => Promise<unknown[]>`
- `safeTableName(name)`：表名必须匹配 `^[A-Za-z_][A-Za-z0-9_]*$`，否则抛错。

## 行为条款
- 一行一实体：id 主键，实体整体存 JSON。
- 过滤、排序、分页沿用内核纯函数；SQL 只做存取。
- 表名白名单校验先行，杜绝注入表名。

## 限制
- 参数化查询；表名经 `safeTableName` 校验。

## 不支持
- 不做 ORM、不做 schema 迁移（DDL 归项目层，经 SqlStore.batch）。

## 实现
- `foundation/backends/sql/json-data.ts`；postgres / sqlite / turso 适配器复用本实现。
