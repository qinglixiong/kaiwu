# Server 契约（B07 协议与契约 · 服务端标准入口）

状态：冻结（Wave 0 自旧地基 foundation/kernel/ports/server.contract.md 迁移；既有形状冻结）
一句话：服务端标准入口——装配根用统一参数装配各项目 API；零 IO、零业务。一个产品只有一个访问地址。

## 接口面
- `NormalizedRequest = { method; action; query; headers; cookies; body }`
- `ApiResult = { status: number; body: unknown; text?; cookies?: ApiCookie[]; headers?: Record<string, string> }`
- `KeyValueStore.get(key): Promise<string|null> / set(key, value): void / delete(key): void / listKeys(): Promise<string[]>`
- `SqlStore.exec(text, params?): Promise<Record<string, unknown>[]>`
- `SqlStore.batch(statements): Promise<void>`
- `SqlStore.transaction?<R>(work: (tx: SqlStore) => Promise<R>): Promise<R>`（可选）
- `ServerApiFactory(deps: { bootstrap; db: KeyValueStore; source: SourceFactory; env }) => (req: NormalizedRequest) => Promise<ApiResult>`

## 行为条款
- action 是唯一路由键；页面、/api/*、/api/auth/*、AI 动作都是同一后端服务里的普通路由，不是另一扇门。
- 会话（人，Cookie）与令牌（AI）只是同一套接口的两种认证方式，不另开端口或服务。
- SqlStore：只提供连接与执行，不拥有任何表——DDL 与表结构归项目 schema 注册表，适配器只负责把 SQL 送到具体数据库。
- exec 返回 SELECT 的行（对象数组）；非查询语句返回空数组。
- batch 逐条落地，失败即抛；用于幂等 DDL 与迁移。
- transaction 可选：一组读写同一事务，回调抛错自动回滚；不支持的适配器不实现，调用方必须判空。
- headers（如公开只读接口的 Cache-Control）由项目/应用壳声明，部署层负责落地。
- 响应统一经 planApiResponse 写回：安全头、业务头、默认 no-store、公开只读 ETag/304、x-request-id（合法传入透传否则生成）。
- 前端深链刷新回退入口 index.html；/api* 与带扩展名的缺失静态文件仍 404。
- 声明 Content-Length 且超过 1MB 的请求直接 413，不把超大请求体读进内存。

## 限制
- KeyValueStore 的值是字符串；env 是部署平台注入的本地私有 env，项目按自己的键前缀取管理凭据。
- 独立运行 / 前后端分离后端默认端口 18090（FULL_SERVER_PORT，可用 PORT 覆盖）；开发入口端口取 shell.config.mjs dev.port（本仓默认 5180）。
- 端口被外来程序占用时报错拒绝，绝不杀外来进程；.local/ 本地私有凭据与运行状态永不入库。

## 不支持
- 不提供 WebSocket、文件上传流、定时任务（调度归 C04）。
- 不默认多端口启动；一个产品只有一个访问地址。

## 实现
- 迁移源：foundation/kernel/ports/server.ts；部署形态 full-server（Node + SQLite/Turso）、hotbox（云函数 + KV）、edge（边缘运行时）、static（纯静态无服务端），动作分发语义各形态一致。
- 新实现落点：B05_api_gateway（入口路由/限流，机动层）+ C_application/C05_composition_root（装配）+ I_delivery/I05_deploy（六形态清单）；SqlStore/KV 驱动适配落 E_data/E04_persistence 与 F07（Wave 1）。