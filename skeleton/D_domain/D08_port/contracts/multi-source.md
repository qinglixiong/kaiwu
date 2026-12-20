# 多源组合契约（D08 端口 · StoreRegistry / 路由 / 专用端口形状）

状态：冻结（Wave 0+ 治理拍板；行业对标见 skeleton/J_governance/J02_docs/多源数据架构对标标准.md，来源 Fowler/Cockburn/AWS/Django/SQLAlchemy）
一句话：一个应用组合多种数据库/存储/持久化（多源并存），业务只认端口与路由；换存储、加存储，业务零改动。

## 接口面
- `StoreRegistry`：命名 store 集合，项目声明启用哪些。`StoreDescriptor = { name; kind: 'primary'|'cache'|'search'|'event'|'object'|'archive'|'replica'; engine; capabilities }`。
- `AssemblyContext.source<T>(collection: string, hint?: RouteHint): DataSource<T>`：按路由表为集合/聚合选 store；hint 含读写意图与租户。
- 路由表（单一事实源）：`{ collection|aggregate → storeName; readStore?; writeStore?; tenantKey? }`，投影生成，不手写副本。
- 专用端口形状（现在冻形状，实现分批；均以领域类型表达，不碰技术类型）：
  - `Cache`（E03）：`get(key) / set(key, value, ttlMs) / invalidate(key|pattern)`
  - `ReadModel`（E05）：`query(spec): Promise<Page>`（为查询预算的结构，CQRS 读侧）
  - `EventStore`（E06）：`append(streamId, events, expectVersion?) / read(streamId, fromVersion?)`（只存事件）
  - `SearchIndex`（E07）：`index(doc) / search(query): Promise<Hits> / remove(id)`
  - `ObjectStorage`（F05）：`put(key, bytes, meta) / get(key) / signedUrl(key, ttlMs) / remove(key)`

## 行为条款
- 业务/领域只经端口取数据，禁 import 具体 store 或引擎；换引擎=换适配器，路由表改一处。
- 按集合/聚合绑定 store（同 SQLAlchemy bind key / Django router）；读写可分离（readStore/writeStore）。
- 多租户：路由含 tenantKey，数据按租户隔离；跨租户访问拒绝。
- 跨库约束：allow_relation 式（跨 store 关系默认禁止，显式声明才许）；allow_migrate 式（迁移按 store 路由，表结构归项目 schema 注册表）。
- 可选能力判空：单 store 项目只启用 primary，其余端口不实现，调用方判空，不强制。
- 加一种存储=注册一个 store + 实现对应端口 + 路由表加一行；业务代码零改动（变更演练守）。

## 限制
- store 名在注册表内唯一；路由表是唯一源，其余是投影。
- 跨源一致性以最终一致为主（见 consistency 契约）；不承诺跨库强一致事务。
- 实体必须带字符串 id；过滤/排序/分页口径沿用 DataSource 契约内核纯函数。

## 不支持
- 业务直连存储；跨库分布式强一致事务；隐式跨 store join（跨 store 查询走 ReadModel 或应用层组合）。

## 实现
- 迁移源：旧地基 Assembly.source(集合)、ServiceAdapter 多实例（生产库+归档库+多对象存储）、RemoteCachePolicy。
- 新实现落点：E01 仓储（按聚合绑 store）、E03 缓存、E04 持久化（多实例）、E05 读模型、E06 事件存储、E07 搜索、E09 复制、F05 对象存储；路由与接线在 C05；跨源一致性在 C03/F01/H06（见 consistency）。Wave 1 先落 primary+cache+object 三源样板，其余按需插适配器。