# Contract Suite 契约（D08 端口 · 契约套件导出约定）

状态：新增（S65-CONTRACT）
一句话：一个端口一套可复用契约测试套件；适配器实现复用同一套件证明接缝一致；套件只住测试侧，不进 src 依赖。

## 导出约定
- 套件导出 `define<Port>ContractTests(config)`；config 按端口收窄，至少含：
  - `name`：套件实例名（适配器标识）；
  - `createAdapter`（E04 现状为 `createSource`）：工厂，返回 `{ adapter | source, close? }`；
  - `expectedEngine?`：期望引擎标识（持久化端口用）；
  - `supports?`：可选能力声明（如 `{ transaction: true, versioned: true }`）。
- 套件内部用 `node:test` 的 `describe` / `it` 组织；每个用例 `finally` 释放资源（关闭连接/句柄）。
- 非法输入必须 `reject` 并带明确消息；套件不吞错、不挂跳过。
- 可选能力判空：未实现的能力不挂对应方法/标志；调用方判空，套件不强制每个适配器实现全部能力。
- 套件不含拓扑/载体选择与适配器实例组合逻辑；宿主能力兼容性按 `deployment.md` 第三段由规则计算（`provides ⊇ requires` 与 COMBO 组合规则）。

## 样例（参照 E04 持久化套件）
```js
defineDataSourceContractTests({
  name: 'sqlite',
  expectedEngine: 'sql',
  supports: { transaction: true, versioned: true },
  createSource: async () => ({ source: createSqliteDataSource({ table: contractTable }), close: () => {} }),
})
```

## 失败语义
- CRUD：`save` / `get` / `list` / `remove` 与缺失返回 `null` 不符 → 红。
- 查询/聚合/分组/键查询：与内核纯函数逐行、逐组、逐指标不一致 → 红；游标翻页走完与一次取全不一致 → 红。
- 非法输入：未报错或报错消息不符 → 红。
- 事务：声明有事务能力则回滚/提交/事务内可见性不符 → 红；无事务能力不得挂 `transaction` 方法，调用方判空。
- 版本语义：新行版本 1；`expectVersion` 不匹配须冲突错误（409 / `ConflictError`），不得静默覆盖。
- 套件红即接缝不兼容；不得靠放宽断言、跳过用例或挂豁免换绿；未实现能力如实判空。

## 与既有套件的关系
- E04 `platform/data/E04_persistence/tests/contract-suite.mjs` 是 DataSource 套件实现（仓储 E01 复用）。
- 本文件是 D08 端口套件的导出约定；其他端口（clock / id / logger / auth / mail 等）套件按本约定落，失败语义与 E04 对齐。
