# E02 查询与ORM映射层 · 层内结构标准

> 层码 `E02` · 被驱动侧适配器（外圈） · 唯一事实源：`governance/J02_docs/层内结构/data/E02.json`（本文由生成器产出，勿手改）；通用口径见 [`层内结构通用范式.md`](../%E5%B1%82%E5%86%85%E7%BB%93%E6%9E%84%E9%80%9A%E7%94%A8%E8%8C%83%E5%BC%8F.md)。
> 上位：`governance/J02_docs/分层标准.md` §三（E02 职责）、§四 依赖规则；契约锚：`contracts/D08_port/contracts/data-source.md`（只读）、`contracts/D08_port/contracts/multi-source.md`（只读）。
> 迁移源：`foundation/kernel/domain/relational.ts`（defineTable / tableCreateSql / RelationalSqlDataSource 的映射与版本写入部分）＋ `foundation/kernel/domain/query.ts`（SQL 编译部分）；迁移时不照抄，按本文标准升级。

## 一、对象与边界

- 对象：**对象 ↔ 表/列/查询** 的映射规则——表声明（`defineTable`）、实体与行的编码解码（`createMapper`）、DDL 生成（建表/补列），以及把与存储无关的 `QuerySpec / AggregateSpec / GroupedQuerySpec / KeyQuerySpec` 编译成带方言差异的 SQL 语句与参数。
- 交付物：`src/table.mjs`（表声明与 DDL）、`src/mapper.mjs`（实体↔行映射与字段白名单）、`src/sql-compiler.mjs`（SQL 编译）、`src/index.mjs`（出口）＋ `tests/orm.test.mjs`。
- 消费者：E04 持久化（SQL 系适配器用映射与编译下推查询）、E08 迁移（用表声明生成 DDL）；业务/领域不直接依赖本层。
- 不管：驱动连接与事务（E04）、迁移版本账本与多 store 路由（E08）、过滤/排序/游标的内存语义（D04 查询内核是唯一口径，本层只做 SQL 翻译）、业务规则（D_domain）。

## 二、权威来源（一手）

- Martin Fowler《P of EAA》Data Mapper（对象与表解耦、映射层独立）：https://martinfowler.com/eaaCatalog/dataMapper.html
- SQLAlchemy 2.0 ORM 文档（Table Metadata / Column 类型 / 版本列乐观锁）：https://docs.sqlalchemy.org/en/20/orm/versioning.html
- Django 5.2 Multiple databases（router / allow_migrate、表结构归项目 schema 注册表）：https://docs.djangoproject.com/en/5.2/topics/db/multi-db/
- SQLite 3 文档：ON CONFLICT（https://www.sqlite.org/lang_conflict.html）、RETURNING（https://www.sqlite.org/lang_returning.html）
- PostgreSQL 17 文档：INSERT ON CONFLICT（https://www.postgresql.org/docs/17/sql-insert.html）、RETURNING（https://www.postgresql.org/docs/17/dml-returning.html）、比较函数 IS [NOT] DISTINCT FROM（https://www.postgresql.org/docs/17/functions-comparison.html）
- OWASP SQL Injection Prevention Cheat Sheet（标识符白名单＋参数化查询）：https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html

## 三、14 维覆盖

> 现状证据（迁移前）：E02 仅层卡（无实现）；旧地基 `foundation/kernel/domain/query.ts` 有 SQL 编译雏形、`foundation/kernel/domain/relational.ts` 有 schema 驱动映射雏形，但未按新标准分层，且 `eq null` / `notLike null` 与内存语义有偏差。

| # | 维度 | 行业最优形态 | 本项目现状 | 线位（目标） | 差距 | 代价 | 本轮做不做 |
|---|---|---|---|---|---|---|---|
| 1 | 理念与目标 | 对象与表解耦，映射集中一层；换表结构/换方言只改声明 | 仅层卡＋旧地基雏形 | 行业线 | 无声明式映射与方言编译落点 | 中 | 做 |
| 2 | 结构与边界 | 表声明 / 映射 / SQL 编译三件事一层；不碰驱动与事务 | 无 | 行业线 | — | 小 | 做 |
| 3 | 契约与接口 | `defineTable` → `createMapper`（toRow/fromRow/resolver）→ `compile*`；与 D08 查询模型同形，不造第二套查询 DSL | D08 查询模型已冻 | 行业线 | 缺编译实现 | 中 | 做 |
| 4 | 命名与术语 | 字段 camelCase、列 snake_case 可显式声明；沿用契约术语 QuerySpec/Filter/Grouped… | 旧地基混合 | 行业线 | 独立术语 | 小 | 做 |
| 5 | 单一真源 | 内存语义只在 D04 `query-kernel.mjs`；本层只做 SQL 翻译；表声明是建表/补列/查询列白名单唯一源 | 编译与内存混在旧 query.ts | 行业线 | 拆清边界 | 小 | 做 |
| 6 | 代码书写 | 零依赖 ESM；标识符白名单校验；SQL 标识符不可参数化、一律白名单，值一律参数化 | 无 | 行业线 | — | 小 | 做 |
| 7 | 测试与验收 | 声明校验、映射往返（bool/json/int/null）、DDL、方言差异（NULL 安全比较/占位符）、与内存路径 parity 由 E04 契约测试复验 | 无 | 行业线 | 统一入口登记需共享源提案 | 小 | 做 |
| 8 | 可访问性与合规 | 不适用（服务端数据映射，无 UI） | — | 不适用 | — | — | 不适用 |
| 9 | 性能与体积 | 编译为纯字符串拼装 O(条件数)；查询下推在数据库内过滤/排序/分页，不拉全量行 | 旧地基靠 LIMIT n+1 判下一页 | 行业线 | — | 小 | 做 |
| 10 | 安全与权限 | 表名/列名/统计别名 `^[A-Za-z_][A-Za-z0-9_]*$` 白名单；值全部 `?` 参数化；未声明字段直接报 QueryError，不静默返回全集 | 旧地基已有雏形 | 行业线 | 补齐空值语义 | 小 | 做 |
| 11 | 文档与上手 | 层内标准＋测试即用法 | 新写 | 行业线 | — | 无 | 做 |
| 12 | 治理与演进 | 新列 = 表声明加一行 + 迁移加一步；新方言 = 编译选项加一处；不手改 D04 内核 | 无 | 行业线 | 复杂报表 SQL（SqlStore 手写）不在本层 | 中 | 本轮不做复杂报表 |
| 13 | 生态与工具链 | 编译产物直接供任何「执行 SQL 并返回行」的驱动（node:sqlite / Postgres / Turso Hrana / 测试替身） | 无 | 行业线 | ORM 级关系加载/工作单元不在此（不在 E02 契约） | 大 | 本轮不做 |
| 14 | 多端与可移植 | 同一份 QuerySpec 在 sqlite 与 postgres 方言下语义一致（NULL 安全比较、LIKE 转义、键集游标一致） | 旧 compile 仅 SQLite 语法（`IS ?`） | 行业线 | Postgres 方言差异 | 小 | 做 |

三条线：**合格**＝表声明可建表、实体能存取、查询翻译不拼字符串值；**行业**＝声明式映射＋列白名单＋方言一致的查询下推（SQLite/Postgres）＋NULL 安全比较与内存路径逐行一致；**更好**＝编译结果带 AST/计划并被门禁自动与内存内核跑全量 parity＋按方言生成 explain 预算告警（代价：引入规划器与基准数据，本轮不做，交 I03/S5 parity）。

## 四、层内结构（目录约定）

```
data/E02_orm/
├── README.md                 # 层卡（生成物，不手改）
├── src/
│   ├── index.mjs             # 统一出口
│   ├── table.mjs             # MappingError / defineTable / tableCreateSql / tableAddColumnSql / hasVersionColumn / isTableDefinition
│   ├── mapper.mjs            # createMapper：encode/decode/toRow/fromRow/resolver/fields
│   └── sql-compiler.mjs      # compileQuerySelect / compileAggregateSelect / compileGroupedSelect / compileKeySelect + 片段函数
└── tests/orm.test.mjs
```

规则：
- **表声明一次**：`defineTable({ collection?, schema: { table, primaryKey?, columns, ddl? }, jsonFields?, boolFields?, intFields? })`；表名/列名/集合名必须匹配 `^[A-Za-z_][A-Za-z0-9_]*$`，字段名与列名各自唯一。
- **列类型只允许 `TEXT | INTEGER`**（布尔存 0/1、JSON 存文本、时间戳存毫秒整数），与 SQLite/Postgres 共通；`INTEGER` 列解码统一转数字。
- **映射往返**：`undefined → NULL`；`null/undefined` 解码回 `undefined`（缺省字段不写入实体）；布尔解码 `1/true → true`。
- **版本列**：列里有 `version` 即声明了乐观锁（`hasVersionColumn`），编码为整数；是否启用由 E04 按 `hasVersionColumn` 决定。
- **SQL 编译**：所有标识符过白名单；所有值走 `?` 占位符（Postgres 驱动在 E04 把 `?` 翻成 `$n`）；方言差异集中在 `nullSafeEq / nullSafeNe / notLike`：`eq/ne` 对 NULL 与内存内核同义；`notLike` 对 NULL 行返回真（与内存一致）。
- **未声明字段**：编译阶段 `resolveField` 查不到即抛 `QueryError('字段不支持查询：x')`，绝不静默丢条件。
- **DDL 只做加法**：`tableCreateSql` 幂等建表；`tableAddColumnSql` 只补缺列（何时补、是否允许由 E08 迁移层决定）。

## 五、检查与验收

- 本层单测：`node --test data/E02_orm/tests/orm.test.mjs`
- 依赖方向与内核纯性：`node governance/J03_rules/门禁/检查依赖方向.mjs`（统一入口自动覆盖本层）

## 六、完整性声明

- 覆盖 14 维；排除：关系加载/级联（E02 契约不做 join 与子查询）、复杂报表 SQL（走 SqlStore 手写）、迁移账本（E08）、驱动连接与事务（E04）。
- 前提：内存语义唯一源是 D04 `query-kernel.mjs`；SQL 方言只承诺 SQLite 系（SQLite/libSQL）与 PostgreSQL 两种。
