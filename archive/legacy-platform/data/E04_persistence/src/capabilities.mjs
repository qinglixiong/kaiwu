/**
 * E04 持久化引擎层 · 适配器能力声明注册表（单一事实源）
 *
 * 层内标准：governance/J02_docs/层内结构/E04_持久化引擎层层内结构标准.md
 * 契约锚（只读）：contracts/D08_port/contracts/data-source.md（DataSource 端口与可选能力）、
 *   contracts/B07_contract/contracts/server.md（SqlStore 形状）、remote-wire.md（HTTP wire）。
 *
 * 口径：
 *  - shape 区分端口形状：`data-source`＝实现 D08 DataSource 端口；`sql-store`＝实现 B07 SqlStore；
 *    `collection-store`＝集合级 CRUD（list/get/save/remove/replace，不经 DataSource 端口）。
 *  - engine 标注查询求值路径：`sql`＝下推关系库；`memory`＝适配器内 D04 内存等价求值（不伪称下推）；
 *    `remote`＝结构化查询 spec 透传服务端查询端点，由服务端求值。
 *  - pushdown 与 engine 对齐：`none`＝不挂可选查询方法（由内核显式走内存求值）；`sql`＝SQL 下推；
 *    `in-memory`＝同方法走 D04 内核内存求值；`passthrough`＝spec 透传远端。
 *  - writable / transaction / versionedWrites 为 `true` 表示提供；`false` 表示不提供
 *    （调用方判空，绝不假装原子）；`'conditional'` 表示依赖注入项或表声明条件（见 notes）。
 *  - tags 与部署特性矩阵 v2（kaiwu.deploy-matrix/2）tags 口径一致：`writable` 可写；
 *    `transaction` 提供本地事务；`versionedWrites` 提供版本比较写（expectVersion / 409）；
 *    其余为角色标签：`durable` 持久化、`browser-local` 浏览器本地。条件能力（conditional）不打标签，
 *    由布尔字段与 notes 说明条件，不在 tags 里冒充可用。
 *  - status：`implemented`＝代码路径已实现并由契约套件覆盖；`planned`＝缺驱动/缺凭据，
 *    测试侧必须显式 skip（不得静默跳过），待驱动就位后补契约覆盖。
 *  - integrationTest：`builtin`＝内置驱动随运行时就位；`fake`＝测试替身演练（协议/方言路径到代码）；
 *    `planned`＝真实联网集成测试待 CI 凭据/环境。
 */

/** 端口与形状枚举（冻结，供门禁/测试对照）。 */
export const ADAPTER_SHAPES = Object.freeze(['data-source', 'sql-store', 'collection-store']);
export const PUSHDOWN_MODES = Object.freeze(['none', 'sql', 'in-memory', 'passthrough']);
export const ENGINES = Object.freeze(['sql', 'memory', 'remote']);

/** 矩阵 v2 口径的核心能力标签（供测试对照；角色标签见各条 tags）。 */
export const CORE_TAGS = Object.freeze(['writable', 'transaction', 'versionedWrites']);

/**
 * 各适配器能力声明。字段：
 * @property {string} id 适配器标识（与本表键一致）
 * @property {string} label 人类可读名称
 * @property {typeof ADAPTER_SHAPES[number]} shape 端口形状
 * @property {string} factory 工厂函数名（src/index.mjs 出口）
 * @property {string} [dialect] SqlStore 方言（sqlite|postgres）
 * @property {typeof ENGINES[number]} engine 查询求值路径
 * @property {typeof PUSHDOWN_MODES[number]} pushdown 可选查询下推方式
 * @property {boolean} writable 是否可写（实现 save/remove）
 * @property {boolean|'conditional'} transaction 事务能力
 * @property {boolean|'conditional'} versionedWrites 版本比较写（expectVersion / 409）
 * @property {boolean} fields 字段白名单（source.fields）
 * @property {string[]} tags 矩阵 v2 口径能力/角色标签
 * @property {string[]} capabilities 内部能力标记（transaction/pushdown/versionedWrites/fields）
 * @property {string[]} environment 运行环境约束
 * @property {'builtin'|'injected'} driver 驱动来源（内置运行时 / 注入执行器或工厂）
 * @property {'implemented'|'planned'} status 实现状态
 * @property {'builtin'|'fake'|'planned'} integrationTest 真实集成测试状态
 * @property {string} notes 边界与条件说明
 * @property {{ suite: 'data-source'|'collection-store'|'none', file: string }} contractTest 契约测试落点
 */
export const ADAPTER_CAPABILITIES = Object.freeze({
  memory: Object.freeze({
    id: 'memory',
    label: '内存（测试/演示假面，全环境可用）',
    shape: 'data-source',
    factory: 'createMemoryDataSource',
    engine: 'memory',
    pushdown: 'none',
    writable: true,
    transaction: true,
    versionedWrites: true,
    fields: true,
    tags: Object.freeze(['writable', 'transaction', 'versionedWrites']),
    capabilities: Object.freeze(['transaction', 'versionedWrites', 'fields']),
    environment: Object.freeze(['node', 'browser']),
    driver: 'builtin',
    status: 'implemented',
    integrationTest: 'builtin',
    notes: '不挂 select/selectGrouped/selectKeys/aggregate；由 D04 querySource 等显式走内存求值。版本列由表声明决定。',
    contractTest: Object.freeze({ suite: 'data-source', file: 'tests/data-source-contract.test.mjs' }),
  }),

  sql: Object.freeze({
    id: 'sql',
    label: '通用 SQL 执行器（任何 SqlStore 形状之上的关系 DataSource）',
    shape: 'data-source',
    factory: 'createSqlDataSource',
    dialect: 'sqlite',
    engine: 'sql',
    pushdown: 'sql',
    writable: true,
    transaction: 'conditional',
    versionedWrites: true,
    fields: true,
    tags: Object.freeze(['writable', 'versionedWrites']),
    capabilities: Object.freeze(['pushdown', 'versionedWrites', 'fields']),
    environment: Object.freeze(['node', 'browser']),
    driver: 'injected',
    status: 'implemented',
    integrationTest: 'fake',
    notes: '事务随底层 SqlStore：提供 transaction 则包真实事务，不提供不得假装原子；方言缺省 sqlite，可由执行器或参数覆盖。',
    contractTest: Object.freeze({ suite: 'data-source', file: 'tests/data-source-contract.test.mjs' }),
  }),

  sqlite: Object.freeze({
    id: 'sqlite',
    label: 'SQLite（node:sqlite，零第三方依赖）',
    shape: 'sql-store',
    factory: 'createSqliteStore',
    dialect: 'sqlite',
    engine: 'sql',
    pushdown: 'sql',
    writable: true,
    transaction: true,
    versionedWrites: true,
    fields: true,
    tags: Object.freeze(['writable', 'transaction', 'versionedWrites']),
    capabilities: Object.freeze(['transaction', 'pushdown', 'versionedWrites', 'fields']),
    environment: Object.freeze(['node']),
    driver: 'builtin',
    status: 'implemented',
    integrationTest: 'builtin',
    notes: 'B07 SqlStore（exec/batch/transaction）；经 createSqlDataSource 包成 DataSource。BEGIN IMMEDIATE / COMMIT / ROLLBACK，嵌套复用最外层。',
    contractTest: Object.freeze({ suite: 'data-source', file: 'tests/data-source-contract.test.mjs' }),
  }),

  sqlite_file: Object.freeze({
    id: 'sqlite_file',
    label: 'SQLite 文件存储（node:sqlite，集合级 CRUD）',
    shape: 'collection-store',
    factory: 'createSqliteFileStore',
    dialect: 'sqlite',
    engine: 'sql',
    pushdown: 'none',
    writable: true,
    transaction: 'conditional',
    versionedWrites: false,
    fields: false,
    tags: Object.freeze(['writable', 'durable']),
    capabilities: Object.freeze([]),
    environment: Object.freeze(['node']),
    driver: 'builtin',
    status: 'implemented',
    integrationTest: 'builtin',
    notes: '集合级 list/get/save/remove/replace（不经 DataSource 端口）；replace 整批 BEGIN/COMMIT 整体写入，单条 save 无事务；不做版本比较写。供 C05 按 shell.config backends.data 切换。',
    contractTest: Object.freeze({ suite: 'collection-store', file: 'tests/sql-adapters.test.mjs' }),
  }),

  json_file: Object.freeze({
    id: 'json_file',
    label: 'JSON 文件存储（Node 内置 fs，集合级 CRUD）',
    shape: 'collection-store',
    factory: 'createJsonFileStore',
    engine: 'memory',
    pushdown: 'none',
    writable: true,
    transaction: false,
    versionedWrites: false,
    fields: false,
    tags: Object.freeze(['writable', 'durable']),
    capabilities: Object.freeze([]),
    environment: Object.freeze(['node']),
    driver: 'builtin',
    status: 'implemented',
    integrationTest: 'builtin',
    notes: '一个目录一个仓：<dir>/<collection>.json 存数组；写入走临时文件＋原子改名。集合级 CRUD，不经 DataSource 端口。',
    contractTest: Object.freeze({ suite: 'collection-store', file: 'tests/sql-adapters.test.mjs' }),
  }),

  postgres: Object.freeze({
    id: 'postgres',
    label: 'Postgres 驱动（query/transact 注入，? → $n）',
    shape: 'sql-store',
    factory: 'createPostgresStore',
    dialect: 'postgres',
    engine: 'sql',
    pushdown: 'sql',
    writable: true,
    transaction: 'conditional',
    versionedWrites: true,
    fields: true,
    tags: Object.freeze(['writable', 'versionedWrites']),
    capabilities: Object.freeze(['pushdown', 'versionedWrites', 'fields']),
    environment: Object.freeze(['node']),
    driver: 'injected',
    status: 'implemented',
    integrationTest: 'planned',
    notes: '事务仅当注入 transact 时提供；SQL 统一写 ?，驱动在单引号字符串之外翻 $n。真实联网集成测试待 CI 凭据（现行以方言替身演练到代码路径）。',
    contractTest: Object.freeze({ suite: 'data-source', file: 'tests/data-source-contract.test.mjs' }),
  }),

  turso: Object.freeze({
    id: 'turso',
    label: 'Turso / libSQL（Hrana v2 HTTP 管线，baton 事务）',
    shape: 'sql-store',
    factory: 'createTursoStore',
    dialect: 'sqlite',
    engine: 'sql',
    pushdown: 'sql',
    writable: true,
    transaction: true,
    versionedWrites: true,
    fields: true,
    tags: Object.freeze(['writable', 'transaction', 'versionedWrites']),
    capabilities: Object.freeze(['transaction', 'pushdown', 'versionedWrites', 'fields']),
    environment: Object.freeze(['node']),
    driver: 'injected',
    status: 'implemented',
    integrationTest: 'planned',
    notes: '官方 Hrana v2 pipeline，不装驱动；事务走同一 baton（BEGIN/COMMIT/ROLLBACK）。token 仅注入请求头，不进异常文案。真实联网集成测试待 CI 凭据。',
    contractTest: Object.freeze({ suite: 'data-source', file: 'tests/data-source-contract.test.mjs' }),
  }),

  kv: Object.freeze({
    id: 'kv',
    label: '热铁盒 KV（云函数 Database 形状注入）',
    shape: 'data-source',
    factory: 'createKvDataSource',
    engine: 'memory',
    pushdown: 'in-memory',
    writable: true,
    transaction: false,
    versionedWrites: 'conditional',
    fields: true,
    tags: Object.freeze(['writable']),
    capabilities: Object.freeze(['versionedWrites', 'fields']),
    environment: Object.freeze(['host-runtime']),
    driver: 'injected',
    status: 'implemented',
    integrationTest: 'fake',
    notes: 'KV 无服务端索引：单次批量读取后在适配器内按 D04 内核等价求值（engine=memory，不伪称下推）；无事务。版本列由表声明决定。',
    contractTest: Object.freeze({ suite: 'data-source', file: 'tests/data-source-contract.test.mjs' }),
  }),

  local: Object.freeze({
    id: 'local',
    label: '本地 IndexedDB（浏览器原生 API，零 Dexie；工厂可注入）',
    shape: 'data-source',
    factory: 'createLocalDataSource',
    factoryOption: 'indexedDB',
    engine: 'memory',
    pushdown: 'in-memory',
    writable: true,
    transaction: false,
    versionedWrites: 'conditional',
    fields: true,
    tags: Object.freeze(['writable', 'browser-local']),
    capabilities: Object.freeze(['versionedWrites', 'fields']),
    environment: Object.freeze(['browser']),
    driver: 'injected',
    status: 'implemented',
    integrationTest: 'fake',
    notes: '工厂经 indexedDB 选项注入（内部 idbFactory）；Node 无 IndexedDB 时显式报错，不静默退化到内存。无 IndexedDB 事务，调用方判空。版本列由表声明决定。',
    contractTest: Object.freeze({ suite: 'data-source', file: 'tests/data-source-contract.test.mjs' }),
  }),

  remote: Object.freeze({
    id: 'remote',
    label: 'HTTP 远端（B07 remote-wire：REST＋查询端点＋If-Match）',
    shape: 'data-source',
    factory: 'createHttpDataSource',
    engine: 'remote',
    pushdown: 'passthrough',
    writable: true,
    transaction: false,
    versionedWrites: 'conditional',
    fields: false,
    tags: Object.freeze(['writable']),
    capabilities: Object.freeze([]),
    environment: Object.freeze(['node', 'browser']),
    driver: 'injected',
    status: 'implemented',
    integrationTest: 'fake',
    notes: 'select/selectGrouped/selectKeys/aggregate 把 spec 透传服务端对应查询端点；不声明 fields（服务端守白名单）。无跨请求事务。expectVersion 经 If-Match 头透传（RFC 9110）；服务端未支持时忽略该头，保持旧语义。',
    contractTest: Object.freeze({ suite: 'data-source', file: 'tests/data-source-contract.test.mjs' }),
  }),
});

/** 适配器标识（冻结，按上表顺序）。 */
export const ADAPTER_IDS = Object.freeze(Object.keys(ADAPTER_CAPABILITIES));

/** 取单个适配器能力声明；未登记标识直接报错（不隐式回退 unknown）。 */
export function getCapability(id) {
  const entry = ADAPTER_CAPABILITIES[id];
  if (!entry) throw new ReferenceError(`未登记的适配器能力声明：${String(id)}（已知：${ADAPTER_IDS.join(', ')}）`);
  return entry;
}

/** 按形状 / 状态过滤能力声明（返回浅拷贝数组）。 */
export function listCapabilities({ shape, status } = {}) {
  return ADAPTER_IDS.map(getCapability).filter((entry) => {
    if (shape && entry.shape !== shape) return false;
    if (status && entry.status !== status) return false;
    return true;
  });
}
