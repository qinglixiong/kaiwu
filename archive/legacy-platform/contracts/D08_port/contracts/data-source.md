# DataSource 契约（D08 端口）

状态：冻结（Wave 0 自旧地基 foundation/kernel/ports/data-source.contract.md 迁移）
一句话：数据层的唯一契约——业务只认插座，不认 IndexedDB / HTTP / SQL / 内存。

## 接口面
- `Entity = { id: string }`
- `ListQuery = { where?: Record<string, unknown>; orderBy?: { field; direction: 'asc'|'desc' }; limit?: number; offset?: number; cursor?: string }`
- `Page<T> = { rows: T[]; nextCursor?: string }`
- `DataSource<T>.get(id) / list(query?) / save(entity, options?) / remove(id)`
- `SaveOptions = { expectVersion?: number }`：比较写（表声明了 version 列才生效），不匹配抛 ConflictError（409）
- `DataSource<T>.transaction?<R>(work: (tx: DataSource<T>) => Promise<R>): Promise<R>`（可选）
- `DataSource<T>.select?(spec: QuerySpec): Promise<QueryPage<T>>`（可选：结构化查询下推）
- `DataSource<T>.selectGrouped?(spec: GroupedQuerySpec): Promise<GroupedQueryPage<T>>`（可选：分组查询下推）
- `DataSource<T>.selectKeys?(spec: KeyQuerySpec): Promise<KeyPage>`（可选：匹配结果 id 查询下推）
- `DataSource<T>.aggregate?(spec: AggregateSpec): Promise<AggregateRow[]>`（可选：分组聚合下推）
- `DataSource<T>.fields?: readonly string[]`（可选：可查询字段白名单）
- 查询模型：Filter（eq/ne/in/gt/gte/lt/lte/between/like/prefix/isNull/notNull）、MatchSpec（多字段关键字）、SortSpec、键集游标、MetricSpec（count/countDistinct/sum/avg/min/max）；GroupedQuerySpec（groupBy/sort/metrics/limit 组数/cursor）；KeyQuerySpec（filters/orFilters/match/limit/cursor）

## 安全能力声明（S71B 安全轴，详表见 `security-projection.md`）

数据源适配器必须与查询/事务能力并列声明 `security` 能力（缺声明视为 L0；字段是**事实描述与风险告知素材**，不做价值判断、不做门禁）：

- `rowSecurity`: `none | native-rls | external-policy`
- `credentialScope`: `db-wide | db-per-tenant | per-user-token | service-only`
- `tenantIsolation`: `none | per-database | per-row`
- `directFromBrowser`: `allowed-with-user-token | readonly-public-only | forbidden`
- `authIntegration`: `none` 或具体信任链（如 `postgrest-jwt` / `baas-auth`）

Turso 标 `rowSecurity: none`、`credentialScope: db-wide|db-per-tenant`、`directFromBrowser: readonly-public-only|forbidden`；**数据端口技术中立**：端口是 `DocumentStore`（业务语言），`local-collection` 与 `http-document-store` 是它的本地/HTTP 适配器，HTTP/SQL 不出现在端口名。Turso/MySQL HTTP Data API/OSS/REST 属外部服务①类（HTTP 请求-响应）；在 `network.outbound=true` 的静态浏览器与 G1–G6 共用同一 HTTP 适配器（`tier-independent`），不按档换、不在“能不能跑”设限；数据端能力只说明是否有 RLS/用户级令牌。静态直连 + 用户令牌 + RLS 是 L2 一等公民（Supabase 官方模型：publishable key 可公开，service/secret key 仅服务端）；无 RLS/特权密钥进客户端时生成风险告知 + 平台升级选项（短时用户令牌/OIDC+PKCE/代理函数/列加密/allowlist/换 L2 库）由使用人决定；只有离线（`network.outbound=false`）或本机数据才用 `local-collection` + `local-policy` + outbox/数据包交换。②/③类（浏览器长连接/入站 webhook/原生 TCP/常驻消费）按 `realtime.duplex`/`network.inbound`/`compute.background` 判定，不等于①②类通用。能力字段语义、平台派生授权模型、R1–R5 与风险告知见 [`security-projection.md`](./security-projection.md)，数据端分级 L0–L3 同见该契约 §一。

## 数据契约与同步状态（S71C 架构对齐）
- 实体数据契约统一带 `id / userId / tenantId / version / syncState`（`pending | synced | conflict`，可选但推荐）与必要的同步游标/冲突策略声明；数据契约是单一源，由平台生成远端迁移、本地集合结构/索引与 RLS 编译。
- 跨 store 不假设强一致：跨源只走 outbox / 读模型 / 补偿；延迟效果（意图+outbox）由平台执行器按档位补做，数据端口只提供读写/事务/版本语义与降级语义（`accepted_pending / queued / readonly`）。
- 授权策略统一由一套 DSL 声明，由 `local-policy / server-policy / db-rls-policy / baas-policy` 四处求值（`authorize` 同接口），数据端口不绑裁决点；可移植/降级语义见 [`runtime-portability.md`](./runtime-portability.md) §0-C.9。

## 行为条款
- where 只做简单等值过滤；cursor 游标分页优先于 offset。
- transaction 可选：内存适配器串行执行，SQL 适配器包真实事务；调用方必须判空。
- 切部署形态 = 换一个实现本接口的适配器，业务与领域代码零改动。
- 版本语义（表里有 version 列时）：新行落 1；普通 save 由库自增（不信任实体带来的旧版本）；带 expectVersion 走 WHERE version = ? 比较写，只有命中才成功，409 表示"别人先改了"，绝不静默覆盖。
- select/selectGrouped/selectKeys/aggregate 是可选能力：业务一律调 querySource/groupedQuerySource/queryKeysSource/aggregateSource，由内核决定"下推数据库"还是"等价内存求值"，结果里的 engine（sql | memory）说明实际路径，两条路径语义必须一致（契约测试守）。
- 分组查询：groupBy 至少 1 个字段，组间按组键升序（NULL 最小）；sort 只决定组内行顺序（自动追加 id 兜底）；limit 是每页最大组数（上限 1000，默认 100），同一组不可拆到两页；每组返回 keys/count/metrics/rows，metrics 缺省列名 `${kind}_${field ?? 'all'}`；cursor 为上一页 nextCursor（组键值数组，与 groupBy 顺序一致，不匹配/非法直接报错）。
- 匹配键查询：只按当前过滤条件返回匹配行 id（按 id 升序键集游标，与显示排序无关）；limit 为单页 id 数量（上限 1000），nextCursor 按 id 游标前进。
- 聚合分组行按分组键升序返回（NULL 最小），与分组查询口径一致。
- 游标 = 排序键 + id 兜底（键集分页）：翻页不随写入漂移；排序值按 SQLite 语义比较（NULL 最小），like 的 %/_ 按字面转义。
- fields 声明后，过滤/排序/关键字/分组/统计里出现未声明字段一律报错，不允许"条件写错却静默返回全集"。

## 限制
- 实体必须带字符串 id。
- 过滤、排序、分页的语义由内核纯函数（compareValues / paginateCursor / paginateOffset）统一，各适配器不得另造口径。

## 不支持
- 不提供跨集合 join、子查询、任意 SQL 片段拼装、全文检索；复杂报表写类型化 SQL（SqlStore，见 B07 server 契约）或项目查询目录。
- 不做隐式回退：适配器不支持可选查询能力时由内核显式走内存等价求值并标注 engine，不假装已下推。

## 实现
- 迁移源：foundation/kernel/ports/data-source.ts + kernel/domain/query.ts（纯函数口径）；适配器 memory/local/remote/kv/postgres/sql/sqlite/turso（各 contract.md）。
- 新实现落点：data/E01_repository（仓储抽象）、E02_orm（映射）、E04_persistence（驱动适配，换库只换这层）；内核纯函数落 D_domain（Wave 1）。查询下推与内存等价两条路径必须跑一致性契约测试（I03）。