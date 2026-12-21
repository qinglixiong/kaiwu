# kv 数据适配器契约

状态：冻结
一句话：热铁盒 KV 数据适配器，实现 DataSource 端口，跑在热铁盒云函数里。

## 行为条款
- 实体一律 `JSON.stringify` 存值；`keyPart` 把非法键字符（如冒号）转成 `-`。
- 平台语义照单全收：`get` / `listKeys` 异步，`set` / `delete` 同步。
- 过滤、排序、分页复用内核纯函数，与其它适配器同口径。
- `select` / `selectGrouped` / `selectKeys` / `aggregate` 已实现：受 KV 无服务端索引约束，每次查询单次批量读取（`getMany` 或分批 `get`）后在适配器内按内核等价求值，结果 `engine` 为 `memory`，不伪称数据库下推；需要按页返回时只回传结果页，不把全量行交给上层。

## 限制（源自热铁盒平台，docs.retiehe.com/host/database.html）
- 值是字符串，≤ 65535 字符——超限实体必须在领域层拆分。
- 键名只允许 ASCII 字母 / 数字 / `_` / `-`，区分大小写。
- `getMany?` 为可选批量读优化；运行时未实现时退回并行 `get`。

## 不支持
- 不支持事务（`transaction` 未实现，调用方判空）；查询不走服务端 SQL 索引，性能边界取决于集合规模，大表统计应改用关系型数据源。

## 实现
- `foundation/backends/kv/data.ts`；`HotboxDatabase` 是平台注入的实例形状。
