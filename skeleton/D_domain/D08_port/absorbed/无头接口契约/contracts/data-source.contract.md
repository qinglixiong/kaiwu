# DataSource 契约

状态：冻结
一句话：数据层的唯一契约——业务只认插座，不认 IndexedDB / HTTP / SQL / 内存。

## 接口面
- `Entity = { id: string }`
- `ListQuery = { where?: Record<string, unknown>; orderBy?: { field; direction: 'asc'|'desc' }; limit?: number; offset?: number; cursor?: string }`
- `Page<T> = { rows: T[]; nextCursor?: string }`
- `DataSource<T>.get(id) / list(query?) / save(entity, options?) / remove(id)`
- `SaveOptions = { expectVersion?: number }`：比较写（表声明了 `version` 列才生效），不匹配抛 `ConflictError`（409）
- `DataSource<T>.transaction?<R>(work: (tx: DataSource<T>) => Promise<R>): Promise<R>`（可选）
- `DataSource<T>.select?(spec: QuerySpec): Promise<QueryPage<T>>`（可选能力：结构化查询下推）
- `DataSource<T>.selectGrouped?(spec: GroupedQuerySpec): Promise<GroupedQueryPage<T>>`（可选能力：分组查询下推，组聚合 + 组键游标 + 组内排序）
- `DataSource<T>.selectKeys?(spec: KeyQuerySpec): Promise<KeyPage>`（可选能力：匹配结果 id 查询下推，只返回 id）
- `DataSource<T>.aggregate?(spec: AggregateSpec): Promise<AggregateRow[]>`（可选能力：分组聚合下推）
- `DataSource<T>.fields?: readonly string[]`（可选：可查询字段白名单）
- 查询模型见 `foundation/kernel/domain/query.ts`：`Filter`（eq/ne/in/gt/gte/lt/lte/between/like/prefix/isNull/notNull）、`MatchSpec`（多字段关键字）、`SortSpec`、键集游标、`MetricSpec`（count/countDistinct/sum/avg/min/max）；`GroupedQuerySpec`（groupBy/sort/metrics/limit 组数/cursor）与 `KeyQuerySpec`（filters/orFilters/match/limit/cursor）

## 行为条款
- `where` 只做简单等值过滤；`cursor` 游标分页优先于 `offset`。
- `transaction` 可选：内存适配器串行执行，SQL 适配器包真实事务（`RelationalSqlDataSource` 透传底层 `SqlStore.transaction`）；调用方必须判空。
- 切部署形态 = 换一个实现本接口的适配器，业务与领域代码零改动。
- 版本语义（表里有 `version` 列时）：新行落 1；普通 `save` 由库自增（不信任实体带来的旧版本）；带 `expectVersion` 走 `WHERE version = ?` 比较写，只有命中才成功，`409` 表示"别人先改了"，绝不静默覆盖。
- `select` / `selectGrouped` / `selectKeys` / `aggregate` 是可选能力：业务一律调 `querySource` / `groupedQuerySource` / `queryKeysSource` / `aggregateSource`，由内核决定"下推数据库"还是"等价内存求值"，结果里的 `engine`（`sql` | `memory`）说明实际路径，两条路径语义必须一致（`foundation/tests/query-parity.test.ts` 守）。
- 分组查询 `GroupedQuerySpec`：`groupBy` 至少 1 个字段，组间按组键升序（NULL 最小）；`sort` 只决定组内行顺序（自动追加 id 兜底）；`limit` 是每页最大**组数**（上限 1000，默认 100），同一组不可拆到两页；每组返回 `keys / count / metrics / rows`（完整组内行），`metrics` 缺省列名为 `${kind}_${field ?? 'all'}`；`cursor` 为上一页 `nextCursor`（组键值数组，与 groupBy 顺序一致，不匹配/非法直接报错）。
- 匹配键查询 `KeyQuerySpec`：只按当前过滤条件返回匹配行 `id`（按 id 升序键集游标，与表格显示排序无关），用于「选择全部结果」等不拉行数据的场景；`limit` 同样为单页 id 数量（上限 1000），`nextCursor` 按 id 游标前进。
- 聚合 `AggregateSpec` 的分组行按分组键升序返回（NULL 最小），与 `GroupedQuerySpec` 口径一致。
- 游标 = 排序键 + `id` 兜底（键集分页）：翻页不随写入漂移；排序值按 SQLite 语义比较（NULL 最小），`like` 的 `%`/`_` 按字面转义。
- `fields` 声明后，过滤/排序/关键字/分组/统计里出现未声明字段一律报错，不允许"条件写错却静默返回全集"。

## 限制
- 实体必须带字符串 `id`。
- 过滤、排序、分页的语义由内核纯函数（`compareValues` / `paginateCursor` / `paginateOffset`）统一，各适配器不得另造口径。

## 不支持
- 不提供跨集合 join、子查询、任意 SQL 片段拼装、全文检索；复杂报表写类型化 SQL（`SqlStore`，server 契约）或项目 `shared/data/queries/`。
- 不做隐式回退：适配器不支持 `select` / `selectGrouped` / `selectKeys` / `aggregate` 时由内核显式走内存等价求值，并在结果里标注 `engine`，不假装已下推。当前 `RelationalSqlDataSource`（SQL 下推，`engine='sql'`）、`HttpDataSource`（POST 到服务端查询端点，由服务端底层源决定 engine，关系源仍下推 SQL）与 `HotboxDataSource`（KV 无索引，单次扫描内存等价，`engine='memory'`）实现全部四项；其他适配器未实现的能力按此规则内存求值。

## 实现
- memory（测试/演示）· local（IndexedDB）· remote（HTTP）· kv（热铁盒云函数）· postgres / sqlite / turso（SQL JSON 行）· sql/json-data（通用 SQL 后端）——差异见各自 contract.md；`RelationalSqlDataSource` 已下推 `select` / `selectGrouped` / `selectKeys` / `aggregate`，`HttpDataSource` 通过服务端 `POST /:resource/{query,grouped,keys,aggregate}` 复用同一查询契约，`HotboxDataSource` 在适配器内单次扫描等价求值。
