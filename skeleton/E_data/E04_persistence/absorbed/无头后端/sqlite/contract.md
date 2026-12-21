# sqlite 数据适配器契约

状态：冻结
一句话：SQLite 系适配器组（node:sqlite 直执行，零新增依赖）：DataSource / KV / SqlStore 三件。

## 行为条款
- `data.ts`：DataSource，一行一实体（id 主键，data 存 JSON），组合根注入文件路径与表名。
- `kv.ts`：实现热铁盒 `HotboxDatabase` 形状（get/listKeys 异步，set/delete 同步），供 full-server 复用与云函数同一套动作分发。
- `sql-store.ts`：SqlStore 直执行，标准 SQL 语义，语句逐条落地；与 Turso 适配器同一套 SQL 可互换。
- `SqlStore.transaction`：`BEGIN IMMEDIATE` / 成功 `COMMIT` / 抛错 `ROLLBACK`；嵌套调用复用当前事务，只有最外层提交或回滚。

## 限制
- 仅 Node 环境（`node:sqlite`）；本地文件库，路径由组合根注入。

## 不支持
- 不支持远程访问本文件库；并发写靠单进程语义。

## 实现
- `foundation/backends/sqlite/{data,kv,sql-store}.ts`。
