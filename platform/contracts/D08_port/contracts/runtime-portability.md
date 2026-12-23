# 运行时与可移植契约（D08 端口 · 执行模型差异、开发期可移植红线、可转/需换/不可转与三形态验证）

状态：新增（S71B-PORTABLE；2026-12-23 用户要求补齐“为什么能转、常驻开发也必须守什么规矩、平台怎么保证转得过去”全链条）。本契约是开发期可移植红线的唯一正本；不改变 `ADR-0055` 的 `proposed` 状态，不改运行时业务代码（平台侧入口生成器/垫片/函数模式模拟接线归执行卡 S77，静态门禁与三形态契约测试在本批落地）。

配套契约与文件：
- [`build-delivery.md`](./build-delivery.md)：一次构建一个制品、分段/指纹/锁与构建投影（轴 A）。
- [`delivery-runtime-matrix.md`](./delivery-runtime-matrix.md)：交付包 × 运行位置 × 部署单元/同源会话/外部数据位置（轴 A/B/C 与 9 场景）。
- [`deployment.md`](./deployment.md)：五拓扑 × 六载体 provides/limits 与适配器兼容性判定。
- 规则：`platform/governance/J03_rules/规则清单.md` 的 `R-PORT-01`～`R-PORT-03`；静态门禁 `platform/governance/J03_rules/门禁/检查可移植红线.mjs` 与基线 `platform/governance/J03_rules/门禁/可移植红线基线.json`；三形态契约测试 `platform/contracts/D08_port/tests/runtime-portability-contract.test.mjs`。
- 特性：`PT-01-06`、`PT-01-07`、`PT-07-02`、`PT-07-03`、`PT-09-13`、`PT-09-14`、`PT-16-10`、`PT-16-11`（见 `platform/governance/J04_skills/技能/项目特性/references/特性库.md`）。

一句话：**开发只写开发契约（业务/端口使用/策略声明/测试，不写形态、不写裁决点、不写 fallback）；构建选场景与保留范围；平台按**降级实现阶梯**为每个用例在目标档合成可执行实现（本地集合/local-realm/local-policy/本机队列/outbox/数据包交换/进程内 rpc 等），**默认不裁剪任何模块/用例、页面入口全保留**，任何档位 0 人工改码交付。只有物理上不存在任何降级实现，或用户显式选择只要部分模块时才裁剪；报告给出功能 × 档位降级实现表（实现方式+保真度+用户可见变化）与平台缺口（缺降级配方），不推给项目改业务。**

---

## 0.0 六个概念咬合与能力画像（具名 Capability Profile；G0–G6 是 Tier Preset 预设组合）

> 定稿模型：**语义内核一份、运行实现任选**。开发契约只锁“不变的东西”（语义/端口/状态机/策略/测试），平台只换“会变的东西”（适配器/画像/求解/生成/glue）；两者靠命名端口、能力坐标系与投影求解器咬合。

| 概念 | 是什么 | 谁拥有 |
|---|---|---|
| **语义内核 Core** | 领域规则、用例、视图模型、数据模型、声明式策略、页面；纯、确定性、可测 | 项目 |
| **端口契约 Port** | 只用业务语言命名的外部依赖接口（`DocumentStore`/`KeyValueStore`/`BlobStore`/`IdentityProvider`/`PolicyDecisionPoint`/`Notifier`/`Clock`/`JobQueue`/`Scheduler`/`SearchIndex`/`RealtimeChannel`/`RpcEndpoint`/`AuditLog`/`PaymentGateway`/`MailGateway`）+ 降级语义（`accepted_pending` / `queued` / `readonly`）；端口名不得出现 HTTP/SQL/DB/WebSocket 等技术词（Cockburn Ports & Adapters 强一致） | 平台定义，项目使用 |
| **适配器 Adapter** | 某端口在某环境/引擎下的实现（本地适配器或 HTTP 适配器、浏览器长连接客户端适配器等）；声明依赖能力画像键、保真度（`exact / local-equivalent / deferred / approximated`）、限制与风险告知素材；HTTP 只是适配器协议 | 平台提供，项目不写 |
| **档位画像 Capability Profile** | 目标环境的具名能力键（Capability Profile：`compute.*`/`storage.*`/`network.*`/`realtime.duplex`/`secrets` 等，数值字段为数字或 `null` 未实测）+ 信任模型 + 限制 + 垫片 + 配置生成器；G0–G6 是 Tier Preset 预设组合 | 平台定义 |
| **投影求解 Projection** | 构建期适配器投影（Composition Root Projection）：读清单 + 用例需求 + 画像 → 为每个端口实例选适配器、生成 composition root 与适配器清单、合成延迟执行器/入口/状态组件、产报告；**平台不重写业务代码**，业务核心 0 改动 | 平台 |
| **延迟效果 Deferred Effect** | 事务性 Outbox（Transactional Outbox）：用例不假设外部动作瞬时完成，写意图/状态 + outbox（at-least-once）；稳定 ID 幂等消费、仅按聚合保序、重试/死信/对账，上线/导入数据包后由同步适配器补做 | 开发按契约写，平台生成执行器 |

**能力画像（Capability Profile：档位不是名字，而是一组具名能力键；G0–G6 是 Tier Preset 预设组合；求解器按能力键匹配）**：

| 具名能力键 | 取值（从低到高；数值为数字或 `null` 未实测） | 影响什么 |
|---|---|---|
| `compute.location` | `client` / `edge` / `request-server` / `resident-server` | 哪些计算能跑、延迟 |
| `compute.background` | `false` / `true`（是否有后台与定时/长任务） | worker、cron、长任务、连接池 |
| `compute.cpuMs` | 数字（毫秒）或 `null`；`Infinity` 仅本机可表达为 `null`+`compute.background=true` | 单请求/单任务 CPU 预算 |
| `compute.memoryMb` | 数字（MB）或 `null` | 内存上限 |
| `compute.wallClockSec` | 数字（秒）或 `null`（无限制由宿主约束） | 单请求/单次执行墙钟 |
| `storage.persistent` | `false` / `true` | 是否可持久化、有无本地盘/SQLite |
| `storage.quota` | 数字（字节）或 `null` | 本地存储配额/对象大小上限 |
| `storage.itemMaxBytes` | 数字（字节）或 `null`（如 KV 单值上限） | 单条记录/单文件最大长度 |
| `network.outbound` | `false` / `true`（HTTP(S) 请求-响应可出站；`false`=离线档） | 外部 HTTP 适配器可用性、邮件/支付/远程 DB |
| `network.inbound` | `false` / `true`（能否被外部回调/webhook 访问） | webhook、外部触发、SSR/常驻入口 |
| `network.outboundConcurrency` | 数字或 `null`（同时出站连接数） | 批量调用/并发上限 |
| `network.subrequests` | 数字或 `null`（单次执行子请求配额） | 批处理拆分策略 |
| `realtime.duplex` | `none` / `client-websocket` / `client-sse` / `server-duplex` | 长连接能力（决定②类外部服务可用性） |
| `secrets` | `false` / `true`（能否注入服务端密钥/Secret） | 密钥放哪、信任模型、风险告知 |
| `collab.crossDevice` | `none` / `package` / `eventual` / `realtime` | 多端、多店、推送、冲突策略 |
| `integrations.external` | `none` / `deferred` / `realtime` | 支付、开票、短信、AI 等真实服务保真度 |
| `trust.model` | `device-owner` / `shared` / `database-rls` / `platform-key` | 谁能裁决、本机责任边界 |
| `artifact.maxBytes` | 数字（字节）或 `null` | 包体/产物体积上限 |
| `render.host` | `csr` / `ssg` / `ssr` | 页面渲染与首屏 |
| `browser` | `false` / `true` | 是否在浏览器宿主执行 |

> 命名对齐行业：Capability Profile（具名能力声明）、Tier Preset（G0–G6 预设组合）、Compute/Storage/Network 分域键、`realtime.duplex`、`secrets`。旧 C1–C9 编号仅作为历史编号，不再作为契约字段。**画像为数字/布尔/null，不允许文字 `unknown` 进入契约值**（探针未测即 `null`，不得当 `provides`）。

**G0–G6 是 Tier Preset 预设组合**（每个预设是一组具名能力键的取值，不是契约本身）：G0：`compute.location=client`、`compute.background=false`、`storage.persistent=true`（IndexedDB/OPFS）、`network.outbound=false`（离线）或按画像可为 `true`、`realtime.duplex=none`、`secrets=false`、`trust.model=device-owner`、`render.host=csr`；G1：`compute.location=client`、`network.outbound=true`、`realtime.duplex` 依画像（`client-websocket`/`client-sse` 或 `none`）、`network.inbound=false`、`secrets=false`（公开配置+用户令牌）、`trust.model=database-rls`（有 RLS）或 `shared`（有服务端/API 裁决）；外部 HTTP 请求-响应服务（DB/Auth/Storage/REST，不限于 BaaS）在联网档共用一套 HTTP 适配器；G2 边缘：`compute.location=edge`、`compute.memoryMb`/`cpuMs` 数值紧、`storage.persistent=false`、`network.outbound=true`、`network.inbound=true`、`realtime.duplex` 依平台；G3 函数：`compute.location=request-server`、`compute.background=false`（或外部 tick）、`storage.persistent=false`、`network.outbound=true`、`network.inbound=true`、`secrets=true`；G4 常驻：`compute.location=resident-server`、`compute.background=true`、`network.inbound=true`、`realtime.duplex=server-duplex`、`secrets=true`；G5＝G4+静态与 API 两包两部署单元；G6 单进程同源，可带本机盘 SQLite、进程内 worker、Cookie 会话、SSR。**功能能不能保留取决于该端口在所有能力画像下有无适配器实现或降级实现，与档位名字无关。**

**自由的定义与物理边界**：可自由选交付档/目标平台、数据引擎、身份与裁决实现、客户端子集、单进程或多服务、显式保留范围；不能改业务语义与物理事实（离线不能实时扣款/跨机即时同步、无中不能生有远端数据、无硬件不能打印）；本机信任模型不防设备所有者。0 人工改码成立条件：① 遵守 [`development-contract.md`](./development-contract.md) 开发契约 12 条；② 目标档每个所需端口有实现或延迟实现（没有=平台缺口，平台补）；③ 使用人接受报告里的保真度差异。**裁剪仅两种情况：物理无任何实现/无硬件，或用户显式选择只要部分模块。**

---

## 零、运行阶梯模型（T0–T3）、最低等级归置与用例能力元数据

### 0.1 四级运行阶梯

| 等级 | 名称 | 包含什么 | 典型载体 | 能力边界 |
|---|---|---|---|---|
| **T0** | 端侧（浏览器/静态） | 页面渲染、交互状态、IndexedDB 本地存储、端侧计算、离线队列、静态资源 | 浏览器 / 静态托管 / PWA / 桌面壳（方向） | 无服务端进程；数据本机或直连受权外部服务；受端侧算力/存储配额/网络约束 |
| **T1** | 请求级服务端 | 无状态请求处理、单请求有界计算、短事务、外部端口调用、写 outbox、`/health`、`/tick` 处理器 | 云函数（热铁盒 `.node.js` 等 serverless）/ 边缘函数 | 请求级生命周期、多实例并发、冷启动、超时/内存/请求体上限、无持久盘/无端口/可能无定时、受限 API |
| **T2** | 常驻服务 | 长连接/WebSocket/SSE 流式长响应、本地盘/本地 SQLite、后台循环/worker、重 CPU/内存、进程态、原生二进制、目标平台缺 API 时的 Node 运行时 | 本机/VM/容器/PaaS 常驻进程 | 进程可长驻并监听端口；仍须遵守开发期红线（业务不依赖单实例内存/本地盘作为跨实例正确性） |
| **T3** | 专用外部服务与作业 | 远端 SQL、缓存、KV/对象存储、队列、搜索、邮件/支付/AI 网关、定时触发器、外置 worker | 托管数据库/缓存/对象存储/消息队列/SaaS/调度器 | 独立于本项目构建包的外部能力；通过端口适配器访问；不计入项目交付包数量（可能另计部署单元/外部服务） |

### 0.2 归置规则（按最低等级放，向上兼容）

1. **能 T0 不放 T1**：有界筛选/排序/分页/合计/校验/小数据视图优先端侧计算；只有需要跨用户共享、权限裁决、密钥、持久化、跨设备同步或超端侧阈值才上移。
2. **能 T1 不做 T2**：请求级无状态能完成的业务放云函数/边缘；不要为了“以后可能用”引入常驻进程、端口、后台线程或本地盘。
3. **能托管不自建**：能由 T3 托管服务（远端库/对象存储/队列/定时/AI 网关）承接的不要自建运维服务；项目只接端口。
4. **向上兼容**：低等级代码可在高等级运行（T0/T1 的业务逻辑同样可跑在 T2），但高等级能力不能倒灌进低等级；升 T2/T3 的触发必须是能力需求，不是开发便利。
5. **事务不自动等于 T2**：单库短事务由远端数据库在数据库内部裁决（事务协调留在 T1 + T3 数据库，通过请求级连接/事务适配器执行），**不因为用了 transaction 就要求常驻进程**；只有跨多步长事务会话、需要进程态协调/长连接/本地盘等才触发 T2 或外置 Saga 编排。
6. **升 T2 的真正触发**：长连接/WebSocket/流式长响应；本地盘/本地 SQLite 作为业务必需；常驻循环/后台 worker；超过目标平台 CPU/内存/时长上限的重计算；必须保留的进程态；原生二进制依赖；目标平台缺所需 API（如热铁盒无 crypto/Buffer/TextEncoder/setTimeout）且无法用垫片/替代满足。

### 0.3 用例元数据：开发只写业务语义，平台派生运行/安全字段（单一源）

开发只写业务契约：`id`、`uses`（命名端口实例）、`permission`、`scope`、事务单 store、幂等、一致性模式（按需）。用例清单仍是单一事实源（构建与测试同读），但**不再要求开发填写 `minTier/requires/authzModel/credentialExposure/fallback`**——这些由平台按 `uses` + 操作语义 + 目标档/数据端/策略文件推导并写回派生清单。

| 字段 | 谁写 | 说明 |
|---|---|---|
| `id` | **开发** | 用例唯一标识（如 `report.monthly.close`） |
| `uses` | **开发** | 命名端口实例清单（`store:orders`、`file:receipts`、`integration:pay`、`queue:events`、`policy:backoffice`） |
| `permission` / `scope` | **开发** | 业务权限点与数据范围语义（own/tenant/role/public） |
| `transaction` | **开发** | 仅 `single-store`（跨 store 只能在 `consistency` 声明 `outbox/read-model/compensation`） |
| `idempotent` / `consistency` | **开发**（按需） | 幂等语义与一致性模式；不写运行档位或裁决点 |
| `delivery` / `idempotencyKey` / `ordering` / `conflictPolicy` | **开发**（按需，两栏中的业务语义栏） | 交付语义（`at-most-once` / `at-least-once` / `exactly-once-effect`）、幂等键来源（业务 ID/客户端生成 UUID/命令 ID）、保序维度（`none` / `per-aggregate` / `per-tenant`）、冲突策略五选一（`LWW` / `field-merge` / `server-rule` / `manual` / `CRDT`）；语义冲突必须由服务端/权威端校验；平台据此生成 outbox 执行器与冲突处理，不写运行档位 |
| `minTier` | **平台派生** | 从 `uses` 类别 + 操作语义（写/事务/文件/定时/长任务/实时）推导所需运行等级 T0–T3 |
| `requires` | **平台派生** | 端口实例所需能力并集（storeKinds/auth/files/scheduling/streaming/idempotency/transaction/maxDuration/maxPayload/runtimeApis） |
| `authzModel` | **平台派生** | 按目标档 + 数据端：G0 → `local-policy`；G3/G4/G6 → `server-policy`；G1 RLS → `db-rls-policy`；公开只读 → `token-scope` |
| `tenantKey` / `credentialExposure` / `audit` | **平台派生** | 从数据契约/策略文件/目标档推导；`service-key` 永不进客户端产物 |
| `fallback` / 降级实现配方 | **平台目录默认（不写进用例）** | 按端口类别选降级实现配方（§0-C.6）：外部集成→`ledger-pending-sync`/`outbox-notify`；搜索→`local-index`；定时→`on-open-catchup`；队列→`local-job-queue`；实时→`broadcast`+`on-open refresh`+`data-package`；文件→`opfs`；等。默认不裁功能 |

开发写的一个用例（无形态、无安全裁决点、无 fallback）：

```json
{
  "id": "order.create",
  "uses": ["store:orders", "integration:pay"],
  "permission": "order.create",
  "scope": "tenant",
  "transaction": "single-store",
  "idempotent": true
}
```

平台派生（G4）：`uses` → `minTier:T1?`/`requires`、`store:orders→Postgres`、`integration:pay→真实适配器`、`policy→server-policy`；G0 单机版：`store:orders→local-collection`、`integration:pay→ledger-pending-sync`（本地记账+待同步指令）、`policy→local-policy`、`session→local-realm`；所有用例与页面入口保留，只改变实现方式与保真度；仅当用户显式选择保留范围不含 `orders` 时才范围裁剪并生成门控。

### 0.4 构建期汇总与平台处理（不报开发者错；不设改码清单）

- 构建读取派生清单（开发字段 + 平台补齐的 `minTier/requires`），汇总 `maxTier = max(minTier)` 与能力并集，与目标画像 `provides/limits` 比对。事务只合并到数据库能力；`transaction` 不自动升 T2。
- **平台自动处理（降级实现优先）**：对每个用例在目标档选择降级实现配方（§0-C.6）——本地集合/本地事务/串行、`local-realm + local-policy`、记账待同步、发件箱通知、本地索引、本机作业队列、打开时补算、进程内 rpc、本机广播+数据包交换等；**保留功能与页面入口**，页面用平台统一“待同步/离线”状态组件展示保真度变化。仅当物理上无任何配方，或用户显式选择只要部分模块时才裁剪该用例/模块并生成门控。
- **平台缺口**：目标档某端口/安全适配器在目录中既无降级实现配方也无替代（物理不可能）→ 输出“平台缺口：缺降级配方（端口 X 在档位 Y）”，进平台待办补配方/适配器；不改业务代码、不要求开发者改。
- 项目级 `sharing` 语义（`local | shared | multi-tenant`）与 `offline` 用于选择降级实现配方并标注“单机版”（共享/多租户出 G0 时按 `tenantId` 本机分区 + 数据包导出/导入/离线合并，**模块与页面入口全部保留**）；这是实现方式与保真度差异，不是安全否决，也不是默认裁剪。
- **外部①类 HTTP 适配器不按档换**：`http-document-store/http-identity-provider/http-blob-store/http-notifier/http-rest` 等只要求目标画像 `network.outbound=true`，在 G1–G6 与静态浏览器共用同一适配器；**不在“用了哪个远程 API”上设限**。只有离线档（`network.outbound=false`）才为本地执行选 `local-collection`/`local-job-queue`/`outbox` + 延迟效果；②类浏览器长连接看 `realtime.duplex`，③类入站/原生协议/常驻消费需服务端承载；静态直连远程 DB/API 可运行，安全分级只用于告知与平台选择裁决方式（见 `security-projection.md`）。
- 目标画像未实测能力标 `unknown`，不得当作 `provides`。派生安全字段与授权模型同 [`security-projection.md`](./security-projection.md) §二/§三。

### 0.0.1 外部服务三分法、端口技术中立与可移植判定

**端口不绑定技术**：端口只用业务语言命名（`DocumentStore`/`KeyValueStore`/`BlobStore`/`IdentityProvider`/`PolicyDecisionPoint`/`Notifier`/`Clock`/`JobQueue`/`Scheduler`/`SearchIndex`/`RealtimeChannel`/`RpcEndpoint`/`AuditLog`/`PaymentGateway`/`MailGateway`）；HTTP、SQL、WebSocket 都是**适配器协议**，不是端口。同一端口可以同时有本地适配器（`local-collection`/`local-realm`/`local-policy`/`local-index`/`local-job-queue`/`opfs`）与 HTTP 适配器（`http-document-store`/`http-identity-provider`/`http-blob-store`/`http-notifier`/`http-rest`），由构建期适配器投影按画像选择。

**外部服务三分法（修正“外部服务都能跑”的过头表述）**：

| 类别 | 包括 | 前置条件 | 哪些档可用 |
|---|---|---|---|
| **① HTTP(S) 请求-响应** | Turso SQL over HTTP、MySQL/Postgres HTTP Data API、Supabase/PostgREST、OSS/对象存储签名直传 API、OIDC/Auth API、邮件/短信 HTTP API、任意 REST | `network.outbound=true` + CORS 允许 + 鉴权方式匹配（Bearer/用户令牌/签名 URL） | **全联网档通用（`tier-independent`）**：静态浏览器、G1–G6 共用同一套 HTTP 适配器；离线档（`network.outbound=false`）才改本地适配器 + outbox/数据包 |
| **② 浏览器原生长连接客户端** | WebSocket 客户端、SSE 客户端（浏览器原生可发起） | `network.outbound=true` + `realtime.duplex` 含客户端长连接（`client-websocket`/`client-sse`）+ 服务端支持 CORS/鉴权 | 依赖画像能力键，不是所有联网档都通用（G0 离线无；无 `realtime.duplex` 的档走轮询/`on-open refresh`/数据包） |
| **③ 需服务端承载的外部服务** | 入站 webhook、原始 TCP/SMTP/AMQP、原生数据库驱动连接、服务端长驻 WebSocket 服务、消息队列消费、常驻 worker | `compute.location` 为请求级/常驻服务端 + `network.inbound=true`（入站）/ 原生协议能力/`compute.background=true`（消费） | **不通用**：只在能承载服务端的档（G3/G4/G5/G6 或外置 worker）可用；静态浏览器/G0/G1 无服务端时走降级实现（outbox/待同步/打开补算）或外部 HTTP 网关替代 |

- **`tier-independent` 只用于①类 HTTP 适配器**：前提是目标画像 `network.outbound=true`（旧称 C4 `outboundHttp`）；不按档位编号切换，也不因“用了某个远程 API”改变。离线档（`network.outbound=false`）才需要本地适配器 + 延迟效果。
- **档位/画像只约束本地能力、网络与信任模型**：本地存储/进程生命周期/定时/长任务/长连接/后台 worker 按画像给本地适配器或降级实现（`local-collection`、`local-realm`、`local-policy`、`local-job-queue`、`on-open-catchup`、`worker`、`realtime-local`、`opfs`、`local-index`、`in-process` 等）；`network.outbound`/`network.inbound` 决定①/②/③可用性；`trust.model` 决定裁决方式。
- **迁移/可移植判定只看本地运行时依赖清单**：`node:* / bun:*`、`fs`、本地 SQLite 文件、`process.env`、原生 TCP 驱动（如 `mysql2`）、`setTimeout`/进程内定时、进程内 session、服务端 WebSocket/长连接、后台进程/worker、模块级可变状态。**不看“用了哪个远程 API”**——只依赖①类 HTTP API 的项目在所有 `network.outbound=true` 档可用；离线档才需要本地替代 + 延迟效果（outbox/数据包）。②/③类按对应能力键判定（`realtime.duplex`/`network.inbound`/`compute.background`）。
- **静态分析器**：`platform/delivery/I01_build/tools/portability-analyze.mjs`（`analyze` 命令）扫描上述本地依赖、给出迁移评分与报告，替代人肉调研；静态门禁仍以 `检查可移植红线.mjs` 为准。
- **凭据**：任何档都能用；特权令牌进客户端只出运行环境风险告知、不阻断；平台提供升级选项（短时用户令牌、OIDC+PKCE、代理函数、列加密、allowlist），见 `security-projection.md`。
- **适配器一致性测试**：每个端口有统一 conformance suite，按适配器 × 档位矩阵跑（含离线/恢复/冲突/重复投递模拟），见 §4.5 与 `platform/delivery/I01_build/tools/adapter-conformance.mjs`。

## 零-B、能力阶梯 G0–G6 与调转链路（整体交付档位；开发时不定形态，只把调转成本降到最低）

T0–T3 描述单个请求的运行等级；G0–G6 描述一个项目的整体交付档位。开发阶段不选 G 档：业务/页面/用例按本契约纯化并只依赖端口，G 档由构建投影时“换适配器 + 换目标画像 + 重新生成入口/配置”决定。档位从高到低：

| 档位 | 名称 | 运行形态 | 数据/状态 | 典型载体 |
|---|---|---|---|---|
| **G6** | 全能力一体常驻 | 单进程常驻，页面+API+认证同源 | 本机持久盘/本地 SQLite；会话在进程或本地文件 | `full-integrated`（VM/容器/本机/PaaS） |
| **G5** | 常驻分离 | 静态前端 + 常驻 API（同机反代或异机跨域） | 可仍用本机库/盘；服务端会话 | `full-separated` 两包 |
| **G4** | 常驻 + 全外置状态 | 常驻只算不存，可多实例水平复制 | 远端 DB/对象存储/缓存/队列/会话全外置 | 容器/PaaS/多机 |
| **G3** | 请求级云函数 | 静态 + 请求级无状态函数（同源热铁盒或跨域云函数） | 远端 DB/KV/对象存储；JWT 或外置会话表；`/tick` 外部触发 | 热铁盒 `.node.js` / Lambda 类 |
| **G2** | 边缘函数 | 静态 + 边缘函数（API 更窄） | HTTP 数据端；无 fs/SQLite；包体/CPU 更小 | Workers 类 |
| **G1** | 纯静态 + 任意外部 HTTP 服务（DB/Auth/Storage/API，不限于 BaaS） | 无自写后端 | 外部 HTTP DB（Turso/MySQL Data API/Supabase 等，可选 RLS）+ 外部 Auth API + 对象存储/任意 REST；可用 Supabase/Firebase/PocketBase 等 BaaS，也可自建 HTTP 服务 | 静态 + 任意外部 HTTP 后端 |
| **G0** | 纯静态本机 | 无后端、无共享库 | IndexedDB/OPFS；本机账户（local-realm）+ 本机角色（local-policy）；可单机多操作员 | `client-only` 静态/本机打开/桌面壳 |

### 0-B.1 降档链路（保留 / 换掉 / 会断 / 接缝 / 平台动作 / 0 人工改码）

| 换挡 | 零改动保留 | 必须换（适配器/画像） | 会断的能力与处置 | 依赖接缝 | 平台动作 | 平台处理（0 人工改码） |
|---|---|---|---|---|---|---|
| **G6→G5** | 全部业务/页面/库 | 部署布局拆静态包+API 包；反代同源或跨域 CORS/Bearer | SSR 若在 API 进程仍可用；Cookie 改跨域或走反代 | 页面不依赖同进程渲染；API 基址由画像注入 | 生成两包、反代/CORS、凭证模式 | **0 人工改码**（只改交付档） |
| **G5→G4** | 全部业务/页面 | 本机 SQLite/文件/会话/缓存 → 远端 DB/对象存储/外置会话缓存；进程内锁 → DB 约束/乐观锁 | 本机盘、SQLite、单实例内存、进程内锁 | 数据/文件/会话/缓存全走端口；无模块状态；写带版本/幂等键 | 选适配器、迁移脚本、连接/密钥注入、健康检查 | **0 人工改码**（换绑定+迁移） |
| **G4→G3** | 全部用例/页面/契约 | `server.mjs` → 平台生成 `handler.mjs`；连接池→无状态 HTTP/短连接；会话→JWT 或外置表；cron→`/tick`；WebSocket→外置实时/轮询 | 常驻进程、长连接、超时/内存单请求、本地盘、进程内定时、缺 Node API（热铁盒无 crypto/Buffer/timer） | 薄入口、无进程态、outbox+tick、幂等、垫片、请求有界 | 生成函数入口/垫片、自动拆批/外置触发/平台缺口清单 | **0 人工改码**（超长请求自动拆批 tick） |
| **G3→G2** | 业务/页面 | Node 垫片→Web API/平台垫片；仅 HTTP 出站；包体收紧 | Buffer/部分 crypto/Node timer/大包体/长 CPU；直连 TCP 库不行→HTTP 数据端 | 统一垫片；HTTP 数据适配器；无 TCP 驱动 | 禁引擎校验、包体/CPU 预算检查 | **0 人工改码** |
| **G3/G2→G1** | 页面/纯领域 | 自写 API→任意外部 HTTP API（DB/Auth/Storage/REST，不限于 BaaS）；认证→Auth API；授权→RLS/规则/API 裁决；文件→对象存储策略 | 服务端密钥调用、多步事务、复杂规则、第三方集成改为降级配方（云端函数/本地等价/outbox）；模型适配 RLS | 策略声明不绑裁决点；业务无“只有服务端能做”的隐含假设 | 校验数据端 L2/L3 + 每用户令牌；非 RLS 能力选降级配方/云函数；越权测试 | **0 人工改码**（降级实现，功能保留） |
| **G1→G0** | 页面/纯领域 | 远端数据→`local-collection`；Auth→`local-realm`；授权→`local-policy`；真实副作用→降级配方 | 多人共享→本机 `tenantId` 分区 + 数据包交换；实时→本机广播/打开刷新；支付/邮件/发票→记账待同步/发件箱/开票队列；**模块/功能/入口全保留** | 数据端口；预留 `userId/tenantId/version/syncState`；纯函数计算；outbox/幂等 | 生成静态包；本机适配器绑定；输出功能×档位降级实现表（方式+保真度+用户可见变化） | **0 人工改码**（降级实现，功能不消失） |

**反向升档（G0→G6）的预留要求**：实体第一天带 `id/userId/tenantId/version/createdAt/updatedAt`（可空）；数据只走端口、页面不直接调 IndexedDB；计算写成纯函数；写操作从第一天带幂等键与 outbox/任务记录；策略声明不绑裁决点（平台可切 local-policy/server-policy/db-rls-policy）；外部调用全收进端口；入口永远是平台生成的薄壳。升档只许“加适配器/加作业/加外置服务”，不得把临时状态、隐式定时或平台 API 写进业务。

### 0-B.2 关键能力 × 档位矩阵（本地能力按档变化；外部服务按①/②/③三分法）

| 能力 | G6 | G5 | G4 | G3 | G2 | G1（纯静态+外部 HTTP） | G0 |
|---|---|---|---|---|---|---|---|
| 页面渲染 | SSR/CSR | CSR(+预渲染) | CSR | CSR 静态前端 | CSR | CSR | CSR |
| 会话 | 进程/文件会话+Cookie | 服务端会话 Cookie/Bearer | 外置会话表或 JWT | JWT 或外置会话表（禁进程内） | JWT | 外部 Auth API/JWT（tier-independent） | 本机口令/无 |
| 权限裁决 | 服务端 | 服务端 | 服务端 | 云函数服务端 | 服务端或库 RLS | 库 RLS/规则/API 裁决（tier-independent） | 端侧（本机可信） |
| 业务数据 | 本地 SQLite/文件 | 本机或远端库 | 远端 DB | 远端 DB/HTTP Data API/Turso | HTTP 数据端 | ①类 HTTP DB（Turso/HTTP Data API/RLS；tier-independent） | IndexedDB（离线降级） |
| 文件 | 本地盘 | 本地盘/对象存储 | 对象存储 | 对象存储签名直传 | 对象存储 | 任意外部 file-api（tier-independent） | OPFS(小) |
| 定时 | 进程内 cron | 进程内 cron | worker/外部 cron | 外部触发 `/tick` | 外部触发 | 外部定时触发（HTTP，tier-independent）/无触发则 `on-open-catchup` | `on-open-catchup` 打开时补算+手动触发 |
| 长任务 | 进程内 worker | worker | 独立 worker/队列 | outbox+tick 分段 | outbox+tick | 触发器/外部函数 | 端侧分片（有上限） |
| 长连接 | WebSocket 进程内 | WebSocket | 独立实例/粘性 | 外置实时服务/轮询 | 平台能力 | BaaS Realtime | BroadcastChannel（同机多标签）+ 数据包交换 |
| 重 CPU | 进程内 | 进程内 | 独立 worker | 外置或拆批 | 外置或端侧 | 端侧或外置 | 端侧 WASM/Worker |
| 缓存 | 进程内存 | 进程/外置 | 外置缓存 | 外置缓存/KV | KV/HTTP 缓存 | BaaS 缓存 | 本机内存/IndexedDB |
| 外部集成（邮件/支付/AI） | 服务端 | 服务端 | 服务端 | 服务端函数 | 服务端（若可用） | ①类 HTTP API（tier-independent，需 `network.outbound`）；②/③类看 `realtime.duplex`/`network.inbound` | 离线无出站：`outbox-notify` / `ledger-pending-sync` / 本地模拟 + 待同步 |

### 0-B.3 项目类型落点与低档下限（低于下限时平台降级实现、保留功能；无配方才列平台缺口）

| 项目类型 | 历史例子 | 最舒服档 | 最低可到 | 降不下去的坎 |
|---|---|---|---|---|
| 内容官网/展示站 | TKB-官网（热铁盒+云函数+OSS+Turso） | G3 | G1（纯公开只读可 G0/G1） | 表单/密钥/支付需函数或外部服务 |
| 本机工具/设计器 | 家居户型设计站 | G0/G1 | G0 | 备份函数是可选增益 |
| 单机进销存 | 王磊进销存 | G0/G1 | G0 | 多人共享/跨设备需升 G1/G3 |
| 多租户后台 SaaS | 开发SaaS主控台 | G4/G5 | **G3** | 复杂权限、事务、密钥只能到云函数 |
| 报表/对账批处理 | 月结报表 | G6/G4 worker | **G3**（分段 tick+对象存储） | 长任务不能放 G2/G1；重 CPU 外置 |
| 聊天/实时协作 | 客服/消息 | G6/G4 | **G3+外置实时服务** | 真 WebSocket 不能在纯函数里做 |
| 电商下单/支付 | 商城前台+订单 | G4/G5 | **G3** | 金额/库存/幂等裁决、支付密钥必须服务端 |
| 内部审批表单 | 轻审批/收集 | G3/G1 | G1（BaaS RLS） | 只有简单 CRUD 可到 G1 |
| 大文件/图片处理 | 素材/相册 | G4 worker | **G3**（端侧压缩+对象存储+tick） | 重处理不能靠云函数单请求 |

> 判定口径：G0/G1 也可承载多操作员、多租户分区、外部集成等——通过“降级实现”保留功能（本机集合/local-policy/按 tenantId 分区/记账待同步/发件箱/数据包交换），只是保真度变化；默认不裁模块/用例。只有物理上无任何配方时列平台缺口，不报开发者错；用户显式选择只要部分模块时才做范围裁剪。

### 0-B.4 平台能力条款（把调转成本最低变成平台能力）

1. **端口插座库**：数据、认证、授权、文件、缓存、队列、邮件、时钟、随机、日志、配置、支付、AI 网关各端口有统一定义、契约测试与全档位降级实现目录（§0-C.6，G0–G6 每格有默认降级实现配方）；目录缺项=平台缺口（缺降级配方），不得静默降级或把功能删掉。
2. **统一 `ctx`**：`config / secrets / clock / ids / rng / logger / auth / ports` 只由平台注入；业务不自行取环境或连接。
3. **目标平台画像**：每个目标声明 Tier Preset（G0–G6 上限）、Capability Profile 具名能力键（`network.outbound/inbound`、`storage.persistent/quota`、`compute.*`、`realtime.duplex`、`secrets` 等）与数值限制（内存 MB/CPU ms/墙钟/包体/出站并发/单条存储上限）、数据端 L0–L3；未实测为 `null`。
4. **构建投影引擎**：读 traits + 开发契约并由平台派生用例 `minTier/requires` → 为每个用例在目标档求解降级实现配方（绝不默认删功能）→ 生成入口（`server.mjs`/`handler.mjs`/边缘入口/tick）与配置（API 基址、同源/跨域、CORS、Cookie/Bearer、密钥注入、路由重写、上传布局）→ 生成统一“待同步/离线”状态组件与（仅显式范围时的）门控 → 出段清单/指纹/SBOM；无配方=平台缺口。
5. **换挡影响报告（验收硬口径）**：每次切档输出**功能 × 档位降级实现表**（每个用例/功能：实现方式 + 保真度 + 用户可见变化，如“待同步”角标）+ **平台缺口（缺降级配方）** + **运行环境风险告知**；仅用户显式范围裁剪时列范围裁剪。不设“需改业务/改码清单”，也不默认出现“功能消失”。
6. **“0 人工改码”门禁（升级原换挡 diff 归零）**：同一提交不改源码可构建所有选定交付档与保留范围；构建前后 `git diff` 为空，`modules/` 与 `shared/ui/` 摘要跨档一致；只允许 `deliveries/`、适配器绑定与生成产物变化；G0 构建后保留模块全部用例均有本地可执行实现与页面入口（无“功能消失”）；降级表逐项标注实现方式与保真度；平台缺口非 0 不得声称全档位支持。
7. **全档位三形态测试 + 权限测试**：业务契约测试在每个目标档位跑（常驻/函数模拟/边缘/纯前端模拟）+ 降级实现冒烟（含待同步/打开补算/数据包交换）；G0 跑 local-policy 本机多账户测试；共享档跑 server-policy/RLS 越权回归；断言所有保留用例可执行且页面入口存在。
8. **脚手架**：只生成业务骨架 + 策略声明 + 端口调用（含 outbox/幂等）+ 能力中立页面（用平台统一“待同步/离线”状态组件，不写平台分支）+ 测试；用例元数据由平台分析填充；`deliveries/g*.json` 只命名场景与保留范围。

### 0-B.5 开发标准：目录、分层、写法与验收（S80 脚手架规范沿用）

```text
projects/<id>/
  project.json                 # 画像：id/title/systems/traits/端口与适配器声明
  modules/business/<module>/{domain,usecases,ports,policy,pages}
  adapters/<port>/<impl>.mjs   # 实现端口；不被业务 import
  deliveries/g*.json           # 交付档声明（换档只改这里/绑定/生成物）
  shared/ui/                   # 页面壳之外的通用界面
  data/  tests/  docs/
```

- **入口**：`server.mjs` 只保留平台生成的薄入口（<30 行），不放业务动作。
- **依赖方向**：入口 → 用例 → 领域/端口；适配器实现端口，业务不得 import 适配器；端口引用平台标准定义。
- **用例签名**：`run(input, ctx)` + 业务元数据（`id/uses/permission/scope/transaction/idempotent/consistency`）；`minTier/requires/authzModel/tenantKey/audit/credentialExposure/fallback` 由平台派生，开发不写。
- **写作八条**：①一处一能力、入口 <30 行；②禁形态分支与环境对象（`process.env`/`NODE_ENV`/平台判断）；③无模块级可变状态；④写操作幂等+版本+权限；⑤长任务任务记录+分段；⑥文件签名直传；⑦命名分层按本目录；⑧页面/领域纯函数，不直接碰数据/网络。
- **验收检查点**：多档 `deliveries` 与保留范围可构建；0 人工改码（源码 diff 为空）；G0 保留模块全部用例均有本地可执行实现与页面入口（无功能消失）；降级表逐项标注实现方式与保真度；门禁 0 违规；三形态+降级冒烟+本机/服务端/RLS 权限测试全绿；平台缺口（缺降级配方）为 0 才可声称全档位支持。
- **存量差距（记入 S80，不本批改代码）**：`projects/storefront/server.mjs` 现 116 行，把 `products.list`/`orders.save` 等业务动作写在入口并用 `ctx.db` 读 `data/*.json`；标准路径是业务动作迁入 `modules/business/*/usecases/`、数据读走端口适配器进 `adapters/`、入口变薄壳。S80 样板/迁移卡按此整改并保留行为测试。


## 零-C、开发契约 × 构建选择 × 平台自动化（任意档位 0 人工改码）

### 0-C.1 三方叠加与目标（S71C 修订：降级实现优先，功能不消失）

- **开发只写开发契约**：领域/用例/页面、端口使用（`uses` 命名实例）、数据契约、声明式业务策略（角色/权限/数据范围/字段脱敏）、能力中立界面、测试。开发**不思考**部署形态、云函数/常驻、授权裁决点、降级策略、目标平台，也不写平台分支；用例写“意图 + 状态机 + 端口调用 + outbox/幂等”，不假设外部同步成功或跨机即时一致；界面用平台统一的“待同步/离线”状态组件。
- **构建选场景**：选交付档（G6–G0）+ 保留范围（clients/modules/routes）+ 目标画像；`deliveries/` 只命名场景与保留范围。
- **平台自动化（降级实现合成器）**：同一功能在每档用不同方式保持可用——本地等价、本地模拟、延后执行、进程内合并、本机身份多组织、数据包交换；**默认不裁剪任何模块/用例，保留功能与页面入口**。裁剪只是极端最后手段：只有物理上不存在任何实现（无配方且无替代），或用户显式选择只要部分模块时才裁。**任何档位 0 人工改码**；做不到的记为**平台缺口：缺降级配方**（平台待办），不推给项目改业务。
- **降级六法**：

| 方法 | 做法 | G0 例子 |
|---|---|---|
| 1 就地等价 | 同算法换执行位置/存储 | 远端 SQL→`local-collection` + 纯函数查询；搜索→`local-index`；SQLite→IndexedDB 集合 |
| 2 本地模拟 | 保留单据与状态，外部效果改本机处理 | 真实支付→`ledger-pending-sync`；短信/邮件→`outbox-notify`；税控→开票队列+本地票据号占位 |
| 3 延后执行 | 先落本地 outbox/任务表，上线后补做 | 原路退款、补开发票、积分同步、审批结果上报、离线订单同步 |
| 4 进程内合并 | 多服务变同进程、常驻 worker 变端侧/空闲任务 | 服务间 rpc→`in-process`；worker→端侧 Worker 分片；cron→`on-open-catchup` |
| 5 本机身份多组织 | 多套身份/多租户在本机仍完整 | SSO/门店账号/设备令牌→`local-realm` 同角色；多门店→按 `tenantId` 分区，切换仍在 |
| 6 数据包交换 | 无网络也能跨机协作 | 多店同步→`data-package-sync`；报表汇总→数据包离线合并；备份→zip 导入/导出 |

- **平台报告（统一三类）**：**功能 × 档位实现表 + 运行环境风险告知 + 平台缺口清单**——即 `conversion-report.md` 给出功能 × 档位实现表（实现方式 + 保真度 `exact/local-equivalent/deferred/approximated` + 用户可见变化，如“待同步”角标）、运行环境风险告知、平台缺口清单（缺降级配方/实现格为空）；仅显式范围裁剪时列范围裁剪。不再有“改码清单/需改业务”，也不默认出现“功能消失”。
- **度量**：0 人工改码达成率、降级实现覆盖率（保留用例有本地实现与入口的比例）、平台缺口数、保真度变化（延后/非实时/端侧算/人工中转）。

### 0-C.1.1 开发契约 12 条（唯一正本：`development-contract.md`）

S72 前置已把开发契约由 8 条升级为 **12 条**，唯一正本迁至 [`development-contract.md`](./development-contract.md)（含每条「开发者写 / 平台派生 / 门禁查」与 **三态标注**；配套 4 份 JSON Schema 在 `platform/contracts/D08_port/schemas/`：`manifest.schema.json`、`use-case.schema.json`、`entity.schema.json`、`policy.schema.json`）。12 条：**1 核心纯净与模块边界；2 端口技术中立；3 数据契约单一源；4 用例契约定型；5 延迟效果显式声明；6 策略声明式单一源；7 界面只依赖视图模型；8 清单只写业务意图；9 配置与凭据分离；10 测试在端口层；11 可观测与隐私；12 演进与兼容**。本契约只承接运行侧投影/降级/画像；开发契约条款以 `development-contract.md` 为准，避免同一内容两处维护。所有机器检查由 `portability-analyze.mjs`（`analyze`）、`adapter-conformance.mjs`（`conformance`）、`project.mjs`（`project`）、`profile-probe.mjs`（画像探针）与测试/门禁执行。

#### 开发契约 12 条归属映射索引（防双源歧义）

> 本表只做**归属索引**，不复制条款正文。条款唯一正本＝`development-contract.md` §一 1–12；三态标注（已有机器门禁 / 仅契约文本 / 平台待建）见该文每条末尾。S71C 原 8 条历史条目按本表吸收进 12 条与本契约运行侧章节，不再单独维护第二份 8 条正文。

| 12 条（正本 §一） | 原 8 条历史索引（S71C） | 本契约归属章节（运行侧） | 对应规则与验证落点 |
|---|---|---|---|
| 1 核心纯净与模块边界 | 1 纯核心、6 模块边界 | §0-B.5、§0-C.5 | `R-ARCH-01/02`、`R-PORT-01/04`；`检查依赖方向.mjs`、`检查可移植红线.mjs`、`检查换挡diff.mjs` |
| 2 端口技术中立 | 2 命名端口实例（无全局默认） | §0-C.5、§0-C.6 | `R-PORT-02/03`；`adapter-conformance.mjs` 端口名技术词与 suiteId 校验 |
| 3 数据契约单一源 | 4 声明式策略与数据契约（数据侧） | §0-C.2、§0-C.3 | `R-PORT-02/03`；`entity.schema.json`、`validateContract` |
| 4 用例契约定型 | 3 用例＝意图＋状态机＋幂等＋权限/范围 | §0.3、§0-C.3 | `R-PORT-02/03`、`R-SEC-03`；`use-case.schema.json`、`validateContract` |
| 5 延迟效果显式声明 | 3（跨 store 仅 outbox/read-model/补偿） | §0-C.9 | `R-PORT-02/03`；`simulateOutbox`、裸 fetch 副作用扫描 |
| 6 策略声明式单一源 | 4（策略侧，同一中性 DSL） | §0-C.2、§0-C.5 | `R-PORT-02/03`、`R-SEC-03/04`；`policy.schema.json`、`validateContract` |
| 7 界面只依赖视图模型 | 5 页面只依赖视图模型与能力中立组件 | §0-B.5、§0-C.5 | `R-PORT-04`；`检查换挡diff.mjs`、`analyzeSource` 页面规则 |
| 8 清单只写业务意图 | 8 清单声明意图、不声明实现 | §0-C.2、§0-C.3、§0-C.6 | `R-PORT-02`；`manifest.schema.json`、`project.mjs` |
| 9 配置与凭据分离 | 1/8（环境/配置只经 `ctx` 注入） | §0-B.4、§0-C.5 | `R-PORT-01`、`R-SEC-03`；`检查可移植红线.mjs` R02、风险告知不阻断 |
| 10 测试在端口层 | 7 测试在端口层写 | §0-B.4、§0-C.8、§0-C.9 | `R-PORT-02`；`检查全部.mjs` R-PORT-02 测试集合 |
| 11 可观测与隐私 | —（原 8 条无独立条目；**归平台运行支撑，不进开发最小必写集**） | §0-B.4、§0-C.5 | `R-PORT-03`（人工审查）；Logger/Tracer/Metrics 适配器归平台待建 |
| 12 演进与兼容 | 3/4（版本、幂等、状态字段预留） | §0-C.2、§0-C.7、§0-C.9 | `R-PORT-02/03`；`schemaVersion` 与数据包格式约定 |

> 口径边界（与已纠正结论一致）：HTTP(S) 请求-响应类外部服务 `tier-independent`（只要求 `network.outbound`），档位只约束本地运行时依赖/网络可达/信任模型；`local-realm + local-policy` 在一本机信任模型下为一等合法；降级实现优先、功能不消失；风险告知不阻断构建；0 人工改码验收。术语统一为 Capability Profile / Tier Preset / Composition Root Projection / Portability Conformance / Graceful Degradation / Transactional Outbox / Deferred Effect。

### 0-C.2 项目清单 v2（多实例建模；无全局默认库/默认认证）

`project.json` schema v2：`clients / modules / services（模块部署分组） / stores[] / kv[] / files[] / search[] / identities[]（realm：SSO、设备令牌、会员 OTP、M2M、本机、管理员） / policies[]（RBAC、ABAC/门店范围、ownership、platform-admin、fieldMask 多模型策略文件） / integrations[] / capabilities / deliveries`。访问必须写实例名（`ctx.port('DocumentStore','orders')`、`ctx.port('KeyValueStore','redis')`），无默认库/默认认证；端口名技术中立，HTTP/SQL/WebSocket 只出现在适配器。

| 建模面 | 规则 |
|---|---|
| 多源 | 每个 store/kv/file/search/integration 有 `name/kind/engine/authority/security`；用例 `uses` 点名；事务只在一个 store 内；跨 store 仅允许 `outbox` / `read-model` / `compensation`；本地+远端混合声明 `authority`、outbox、冲突策略；跨源 join 写成用例纯函数或读模型，不写进业务 SQL |
| 多身份/多权限 | `identities[]` 各声明登录方式/令牌形态/principal/租户键来源；策略统一走 `authorize(policy, action, resource)` 同一接口，多策略文件由平台按用例 `policy` 与目标档选适配器（`local-policy` / `server-policy` / `db-rls-policy`）；服务间调用独立 `service-token`；禁 `if(role)`；字段级权限由策略 `fieldMask` 声明、序列化层裁剪 |
| 多服务 | 服务只是模块部署分组；服务间只走 `rpc` 端口，实现分 `http`（跨服务）与 `in-process`（同进程）；低档位平台自动改绑 `in-process`（模块化单体），拆合守恒；模块边界=目录边界，不 import 对方内部文件 |
| 项目级语义 | `sharing: local \| shared \| multi-tenant`、`offline: true` 是业务事实，用于选择降级实现配方并标注“单机版”（G0 按 `tenantId` 分区 + 数据包交换，功能与入口保留）；不是安全否决，也不默认裁剪 |

### 0-C.3 用例最小必写集（开发写业务语义）

| 字段 | 谁写 | 说明 |
|---|---|---|
| `id` | **开发** | 用例唯一标识 |
| `uses` | **开发** | 命名端口实例（`store:orders`、`integration:pay`、`queue:events`、`policy:backoffice`） |
| `permission` / `scope` | **开发** | 权限点与数据范围（own/tenant/role/public） |
| `transaction` | **开发**（按需） | 仅 `single-store`；跨 store 在 `consistency` 声明 `outbox \| read-model \| compensation` |
| `idempotent` / `consistency` | **开发**（按需） | 业务幂等与一致性模式；不假设外部同步成功或跨机即时一致 |
| `delivery` / `idempotencyKey` / `ordering` / `conflictPolicy` | **开发**（按需） | 交付语义、稳定幂等键、保序维度（`none`/`per-aggregate`/`per-tenant`）、冲突策略五选一（`LWW`/`field-merge`/`server-rule`/`manual`/`CRDT`）；语义冲突必须权威端校验 |
| `minTier` / `requires` | **平台派生** | 按 `uses` 类别 + 操作语义推导 |
| `authzModel` / `tenantKey` / `credentialExposure` / `audit` | **平台派生** | 按目标档 + 数据端 + 策略文件推导（见 `security-projection.md` §2.3）；凭据暴露只出风险告知，不做门禁 |
| `fallback` / 降级实现配方 | **平台目录默认** | 不写进用例；按 §0-C.6 每端口每档配方选实现（`ledger-pending-sync`、`outbox-notify`、`local-job-queue`、`on-open-catchup`、`local-index`、`opfs`、`broadcast+data-package`、`in-process`、`local-realm+local-policy`、`data-package-sync`、`local-audit` 等） |

示例：`order.create` = `{ id, uses:["store:orders","integration:pay"], permission:"order.create", scope:"tenant", transaction:"single-store", idempotent:true }`。平台在 G4 派生 `server-policy` + 远端库 + 真实支付适配器；G0 派生 `local-policy` + `local-collection` + `ledger-pending-sync`（本地记账 + 待同步指令），订单状态机与页面入口完整保留，显示“待同步”角标。

### 0-C.4 降级实现规则、裁剪边界与门控

1. 平台按 `uses` + 操作语义推导用例所需档位与端口；对目标档按 §0-C.6 目录求解每个端口实例的**降级实现配方**。
2. **默认不裁剪**：用例所需档位 > 目标档且无完整实现时，平台选择降级实现配方并保持用例/模块/页面入口；页面通过平台统一“待同步/离线”状态组件展示保真度变化（不写平台分支）。
3. **仅两种情况裁剪**：① 物理上不存在任何降级实现（无配方且无替代，如依赖不存在的硬件）→ 标“平台缺口：缺降级配方”并优先找替代配方；② 用户显式选择只要部分模块/路由 → 按保留范围裁剪并生成门控（默认置灰 + 系统说明“不在本次保留范围”）。
4. `sharing: shared/multi-tenant` 出 G0 单机版：不裁模块——本机按 `tenantId` 分区 + `local-policy` + 数据包导出/导入/离线合并（冲突规则 LWW/字段级合并/服务端规则/人工裁决/CRDT 五选一；语义冲突必须权威端校验），标注“单机版”。
5. 外部真实副作用（支付/开票/短信/邮件）：按配方保留业务闭环——支付→`ledger-pending-sync`、短信/邮件→`outbox-notify`、发票→开票队列+本地票据号占位/打印凭证；若要立即真实扣款/发送，可选含服务端与集成的更高档位。
6. 任何裁剪/门控都是平台构建产物中的声明与生成代码，不改业务源码；无配方 → 平台缺口清单，不进入改码流程。

### 0-C.5 构建期适配器投影（Composition Root Projection，S72/S77 落地）

**平台不重写业务代码**：业务核心（core/用例/页面）保持不变；平台在构建期生成 **composition root（装配根）**、适配器清单与报告，用依赖注入/条件入口/tree-shaking 在装配根绑定适配器。依赖方向由架构测试与门禁守：`core`/用例不得 import 框架、驱动、DB 客户端、HTTP 客户端或 `node:*`（`R-ARCH-02/03` + `检查可移植红线.mjs`）；只有 composition root 认识适配器。

流水线：能力图（模块/用例→端口实例→身份域→策略→集成）→ 保留范围（clients/modules/routes）→ 目标画像（Capability Profile）→ 适配器求解（`exact / local-equivalent / deferred / approximated` 保真度，默认无 `dropped`；按端口选本地/HTTP/长连接客户端适配器）→ 生成 composition root + 适配器清单 + 统一待同步/离线状态组件 +（仅显式时的）门控 → 跑业务测试 + 适配器一致性测试 + 优雅降级冒烟 + 权限测试 → 输出报告。求解硬规则：默认不裁功能；跨存储强一致不假装事务（走 Transactional Outbox/best-effort/数据包合并）；真实副作用用降级实现（`ledger-pending-sync`/`outbox-notify`/开票队列/本地模拟），可选更高档位；凭据暴露不阻断、只生成运行环境风险告知；未实测 `null` 不当 provides。

> 术语对齐行业：**Composition Root Projection（构建期适配器投影）**、**Graceful Degradation（优雅降级）**、**Transactional Outbox**；不再称“转换编译器/平台改业务代码”。

| 报告/产物 | 内容 |
|---|---|
| `adapter-manifest.json` | 每个端口实例：**选中的本地/HTTP/长连接适配器 + 能力依赖 + 保真度**、离线缓存/outbox 执行器配置、状态组件绑定；无适配器标 `平台缺口：缺降级配方` |
| `conversion-plan.json` | 每用例/端口实例：**降级实现配方 + 保真度**、功能 × 档位降级实现表（实现方式 + 用户可见变化）、页面入口映射、显式保留范围、统一状态标记 |
| `conversion-report.md` | 0 人工改码达成率、降级实现覆盖率、功能 × 档位降级实现表（实现方式+保真度+用户可见变化，如“待同步”角标）、平台缺口清单（缺降级配方）、**运行环境风险告知（risk-advisory：凭据位置/可做操作/后果/使用建议/升级选项，不阻断）**；不列“需改业务/不可用” |

**多交付档并存**：同一项目可同时有多份 `deliveries/*.json`（如总部 G4 + 门店 G0 + 会员 G3），一份源码多次构建；每份交付档独立跑投影与报告。**不输出 `change-request.md` 或“需开发改业务”清单。**

### 0-C.6 技术中立端口契约 × 适配器目录（每个端口可同时有本地与 HTTP 适配器；空=平台缺口）

**A. 端口契约目录（业务语言命名，不出现 HTTP/SQL/DB 等技术词；Cockburn 强一致）**

| 端口 | 业务语义 | 本地适配器示例 | 网络/外部适配器示例（协议在适配器层） | 必需能力键 |
|---|---|---|---|---|
| `DocumentStore` | 文档/记录读写、事务、查询 | `local-collection`（IndexedDB 集合+本地事务/串行） | `http-document-store`（HTTP DB/Data API/PostgREST） | `storage.persistent` 或 `network.outbound` |
| `KeyValueStore` | 按键存取小值/缓存 | `kv-collection`（IndexedDB） | `http-key-value-store` | `storage.persistent` 或 `network.outbound` |
| `BlobStore` | 文件/图片/附件存取 | `opfs`（OPFS/IndexedDB blob） | `http-blob-store`（对象存储签名直传） | `storage.persistent` 或 `network.outbound` |
| `IdentityProvider` | 登录、会话/令牌 | `local-realm`（本机账户+口令哈希+会话记录） | `http-identity-provider`（OIDC/JWT/Auth API） | 本地或 `network.outbound` |
| `PolicyDecisionPoint` | 权限/范围/脱敏裁决 | `local-policy`（同一策略 DSL） | `db-rls-policy`/`baas-policy`/`server-policy`/`token-scope` | 本地或 `network.outbound`/`secrets` |
| `Notifier` | 站内/短信/邮件通知 | `outbox-notify`（站内通知+待发队列） | `http-notifier`（邮件/短信 HTTP API） | `network.outbound`；③类网关需服务端 |
| `Clock` | 当前时间/定时语义 | 平台 `clock` 垫片 | —（以注入时间为主，外部时钟可选） | 无 |
| `JobQueue` | 异步任务/作业执行 | `local-job-queue`（空闲/手动/打开补跑） | `http-job-queue`（HTTP 任务 API） | 本地；外部队列消费需 `compute.background` |
| `Scheduler` | 周期/延后调度 | `on-open-catchup`（记录上次执行时间补算） | 外部调度触发（入站需 `network.inbound`） | 本地或 `compute.background`+`network.inbound` |
| `SearchIndex` | 全文/前缀/包含搜索 | `local-index` | `http-search-index` | `storage.persistent` 或 `network.outbound` |
| `RealtimeChannel` | 变更推送/订阅 | `broadcast` + `on-open refresh` + `data-package` | `client-websocket`/`client-sse` 客户端适配器；`server-duplex` 服务 | ②类看 `realtime.duplex`；③类需服务端 |
| `RpcEndpoint` | 服务间/模块间调用 | `in-process` | `http-rpc`（HTTP 请求-响应） | 本地或 `network.outbound` |
| `AuditLog` | 操作审计 | `local-audit` 集合 + 导出 | `http-audit-log` | 本地或 `network.outbound` |
| `PaymentGateway` | 收款/退款/支付状态 | `ledger-pending-sync`（本地记账+待同步指令） | `http-payment-gateway`（①类 REST） | ①类看 `network.outbound`；③类回调需服务端 |
| `MailGateway` | 邮件/短信发送 | `outbox-notify` | `http-mail-gateway` | ①类看 `network.outbound`；③类 SMTP 需服务端 |
| `BackupTransfer` | 备份/导入导出/数据包 | zip 数据包（`opfs`/File，端侧 Worker 分片） | `http-backup-transfer`（对象存储） | 本地或 `network.outbound` |

**B. 适配器 × 档位矩阵（本地能力按档给适配器/降级实现；外部服务按三分法；空=平台缺口）**

| 端口 | G0 纯静态本机 | G1 纯静态+外部①类 HTTP | G2 边缘 | G3 云函数 | G4 常驻云原生 | G6 一体常驻 |
|---|---|---|---|---|---|---|
| `DocumentStore` | `local-collection` | `local-collection` 或 `http-document-store`（①） | 同左/边缘绑定 | 服务端库或 `http-document-store` | 服务端库/本地盘 | 本地 SQLite/远端 |
| `KeyValueStore` | `kv-collection` | 本机 + `http-key-value-store`（①） | KV/HTTP | KV/HTTP | 外置缓存 | 进程/外置 |
| `BlobStore` | `opfs` | `opfs` 或 `http-blob-store`（①） | 对象存储/HTTP | 对象存储/HTTP | 对象存储 | 本地盘/对象存储 |
| `IdentityProvider` | `local-realm` | `local-realm` 或 `http-identity-provider`（①，OIDC+PKCE） | JWT/Auth API | JWT/云函数会话 | Cookie/JWT | Cookie/JWT |
| `PolicyDecisionPoint` | `local-policy` | `local-policy` 或 `db-rls-policy`/`server-policy` | `server-policy`/RLS | `server-policy`/`local-policy` | `server-policy` | `server-policy` |
| `Notifier` | `outbox-notify` | `outbox-notify` 或 `http-notifier`（①） | HTTP/`outbox-notify` | HTTP/`outbox-notify` | HTTP 网关/队列 | HTTP 网关 |
| `JobQueue` | `local-job-queue` | `local-job-queue` 或 `http-job-queue`（①） | 外置队列 + tick | outbox + `/tick` | 队列 + worker | 进程内 worker（可外置） |
| `Scheduler` | `on-open-catchup` | `on-open-catchup`（无入站，不能收外部触发） | 外部触发（②/③依画像） | 外部触发 `/tick`（③） | 外部 cron/调度器（③） | 进程内 cron |
| `SearchIndex` | `local-index` | `local-index` 或 `http-search-index`（①） | 搜索服务/`local-index` | 搜索服务/`local-index` | 搜索服务 | 本地/外部 |
| `RealtimeChannel` | `broadcast` + `on-open refresh` + `data-package` | 浏览器 WebSocket/SSE 客户端（②，要求 `realtime.duplex` 含客户端）或轮询 + 本机广播 | 平台能力/轮询 | 外置实时/轮询 | 服务端 WebSocket（③） | 进程内 WebSocket |
| `RpcEndpoint` | `in-process` | `in-process` 或 `http-rpc`（①） | 边缘绑定/`in-process` | HTTP/`in-process` | HTTP | 进程内/HTTP |
| `AuditLog` | `local-audit` | `local-audit` 或 `http-audit-log`（①） | 边缘日志/`local-audit` | 服务端日志/`local-audit` | 服务端日志 | 本地/集中日志 |
| `PaymentGateway` | `ledger-pending-sync` | `ledger-pending-sync` 或 `http-payment-gateway`（①） | HTTP/降级 | HTTP/待同步队列 | HTTP/真实网关 | HTTP/真实网关 |
| `MailGateway` | `outbox-notify` | `outbox-notify` 或 `http-mail-gateway`（①） | HTTP/降级 | HTTP/待同步队列 | SMTP/HTTP（③） | SMTP/HTTP |
| `BackupTransfer` | zip 数据包（`data-package-sync` / `opfs` / File / Worker） | 数据包或 `http-backup-transfer`（①） | 对象存储 + HTTP | 对象存储 + outbox | 快照 + 对象存储 | 快照/本地 |

**C. 外部服务三分法（适配器层协议，不是端口）**：① HTTP(S) 请求-响应（`network.outbound=true` + CORS/鉴权匹配）→ **全联网档 `tier-independent`**，静态浏览器与 G1–G6 共用同一 HTTP 适配器；② 浏览器原生长连接客户端（WebSocket/SSE）→ 需 `network.outbound=true` + `realtime.duplex` 含客户端，只在该能力可用的档；③ 入站 webhook / 原始 TCP/SMTP/AMQP / 服务端长驻 WebSocket / 消息队列消费 / 常驻 worker → 需服务端承载（`network.inbound` / `compute.background` / 原生协议），仅 G3–G6 或外置 worker，静态浏览器/G0/G1 走降级实现或外部 HTTP 网关。**不存“HTTP 服务类端口”说法：HTTP 是适配器协议；同一端口可同时有本地适配器与 HTTP 适配器。**

**规则**：每个端口在每档必须至少有一个适配器实现或优雅降级实现（`exact / local-equivalent / deferred / approximated`，不是“禁用/mock/裁剪”），并声明依赖的能力键、限制与风险告知素材；格子里空着且无替代（物理不可能）= **平台缺口：缺降级配方**（进平台待办），不得把功能删掉、也不让开发改代码；画像探针未测（`null`）按未提供处理。**Adapters declare capability and fidelity; Ports declare business capability.**

### 0-C.7 验收走查：连锁门店 SaaS（多库多身份多服务）→ G0 单机门店版（25 项功能降级实现）

构建选择：`tier:"G0"`；默认**不裁剪任何功能模块**，同一套业务用例与页面全部保留，差别只在平台绑定的降级适配器。目标：**0 人工改码**，全部功能在 G0 有本地可执行实现。

| # | 功能/用例 | 完整档 G6/G4 | G3 云函数 | G1 纯静态+外部HTTP(可选RLS) | G0 降级实现（功能保留） | 保真度/用户可见变化 |
|---|---|---|---|---|---|---|
| 1 | 员工登录/SSO | OIDC SSO + 服务端会话 | 云函数会话/JWT，SSO 回调 | BaaS Auth（可接 OIDC） | `local-realm` 本机账户（从员工表导出，同角色；本机口令哈希） | 非线上 SSO，工号/角色一致；入口保留 |
| 2 | 收银下单（含收款） | 事务写单+库存+真实支付回调 | 云函数事务+支付适配器 | BaaS 表+RLS+支付云函数 | `local-collection` 事务写单+库存；支付走 `ledger-pending-sync`（现金/扫码记账/待支付单） | 在线扣款→记账/待同步；状态机完整 |
| 3 | 退货退款 | 服务端审批+原路退 | 云函数+退款适配器 | 云函数处理敏感步骤 | 本地退款单+库存回补；原路退进待同步退款队列 | 原路退延后，状态可见（待退/待同步/已退） |
| 4 | 库存扣减/补货 | 服务端并发扣减 | 云函数+单库事务 | BaaS RLS/云函数 | 本机集合事务/串行扣减；补货单本机；多店冲突走数据包合并 | 并发规模降级，规则/人工合并保留 |
| 5 | 商品/价格管理 | 中心库 CRUD+批量导入 | 云函数 API | BaaS 表 CRUD | 本地集合 CRUD + CSV 导入导出 | 完整 |
| 6 | 会员档案/积分 | 会员库+积分账本 | 云函数+远端库 | BaaS 表+RLS | 本地会员集合+积分账本；消费积分即时生效 | 跨店合并延后（数据包/同步按规则合并） |
| 7 | 优惠券/促销 | 服务端规则引擎+事务核销 | 云函数+单库事务 | BaaS+云函数核销 | 纯函数规则本地求值 + 本机券码核销（同一份规则代码） | 核销在本机，跨店同步延后 |
| 8 | 采购/供应商 | 中心库+审批 | 云函数 API | BaaS 表 | 本地集合记录（采购单/供应商/收货） | 总部汇总靠数据包同步 |
| 9 | 日结/月结对账 | 跨库批处理 worker+只读副本 | outbox+`/tick` 分段 | BaaS 函数/触发器 | 本机纯函数对账（本店）；跨店导出数据包离线合并；日结单可打印/导出 | 跨店汇总非实时 |
| 10 | 报表/看板（销量/库存/利润） | 读模型/报表引擎 | 云函数+远端聚合 | BaaS 查询/云函数 | 端侧计算（本地集合筛选聚合、分页）；大数据 Worker 分片；跨店数据包汇总 | 非实时/规模受限；看板入口保留 |
| 11 | 审批流（折扣/退款/调价） | 服务端流程引擎+通知 | 云函数状态机 | BaaS+云函数 | 本机审批链+角色（`local-policy`）；审批结果进 outbox | 单店审批闭环完整；上报延后 |
| 12 | 通知/提醒（短信/邮件/站内） | 短信/邮件网关+推送 | 云函数集成 | BaaS 函数 | `outbox-notify`：站内通知 + 发件箱队列；本机弹窗提醒照常 | 短信/邮件上线补发；站内即时 |
| 13 | 发票/税控 | 税控接口+发票记录 | 云函数集成 | 云函数 | 开票队列 + 本地票据号占位/打印凭证 | 上线补开；记录完整 |
| 14 | 条码/扫码/打印小票 | 服务端模板+打印服务 | 云函数模板 | 前端模板 | 浏览器扫码/摄像头、本机打印 | 完整 |
| 15 | 设备绑定/门店终端 | 设备令牌+服务端注册 | 云函数签发设备令牌 | BaaS 会话 | 本机 `deviceId` + 本机账户（本机即设备） | 无需远程注册；绑定状态完整 |
| 16 | 多门店/多组织 | 中心库 tenantId+RLS/服务端 | 云函数+租户键 | BaaS RLS | 本机按 `tenantId` 分区（IndexedDB 多组织命名空间，切换/权限仍在） | 切换保留；跨组织同步用数据包 |
| 17 | 数据同步（多端/跨店） | WebSocket/轮询+中心库 | outbox+tick+中心库 | BaaS Realtime/查询 | `data-package-sync`（导出/导入数据包）+ 同机 BroadcastChannel + 有网 outbox 补传；冲突规则 LWW/字段合并/人工 | 实时→延后/人工中转 |
| 18 | 权限/角色/字段脱敏 | 服务端 authorize+策略 | 云函数 authorize | RLS+云函数 | `local-policy` 同一策略 DSL 求值（角色/范围/字段脱敏本机执行）；权限管理页照常可用 | 本机信任模型；管理页完整 |
| 19 | 审计日志 | 服务端审计表 | 云函数写审计 | BaaS 表 | `local-audit` 集合（谁在何时做了什么），可导出/可上线合并 | 本机审计，合并延后 |
| 20 | 搜索（商品/会员/订单） | 搜索索引 | 云函数/搜索服务 | BaaS 查询 | `local-index`（前缀/包含/拼音首字母） | 精度/规模降级 |
| 21 | 文件/照片（票据、商品图） | 对象存储+签名 | 对象存储签名直传 | BaaS Storage | `opfs`（OPFS/IndexedDB blob，拍照/预览/删除/打包导出） | 上线后同步对象存储 |
| 22 | 实时看板/消息推送 | WebSocket | 外置实时/轮询 | BaaS Realtime | `broadcast` + `on-open refresh` + `data-package`；页面显示最新本机快照与“待同步”标记 | 跨店实时→打开刷新/数据包 |
| 23 | 数据备份/恢复 | 对象存储快照 | 自动备份 | BaaS 导出 | 导出/导入 zip 数据包（备份/恢复完整） | 完整（文件形态） |
| 24 | 导入/导出 Excel/CSV | 服务端批处理 | 云函数分片 | 云函数 | 端侧解析/生成（小数据；大文件 Worker 分片） | 大数据更慢，功能在 |
| 25 | 定时任务（自动日结、提醒、积分过期） | cron/调度器 | 外部触发 `/tick` | BaaS 定时 | `on-open-catchup`（记录上次执行时间，打开时补算）+ 手动触发 | 依赖打开，错过补跑不漏 |

**结论（写进 conversion-report.md）**：① **降级实现**（上表逐项：实现方式 + 保真度 + 用户可见变化；G0 无一项“删掉”）；② **平台缺口**（只有真正缺降级配方的端口/能力才列，进平台待办）；③ 仅用户显式选择部分模块时才有**范围裁剪**。不存在“需开发改码”，也不默认裁功能；变化只在“实时→延后、在线扣款→记账待同步、服务端算→端侧算、中心同步→数据包交换”。

### 0-C.8 “0 人工改码”门禁（升级原换挡 diff 归零）

1. **同提交多档构建**：同一 git 提交、不改任何源码，可构建所有选定交付档与保留范围（如 G4/G3/G0 并存）。
2. **源码 diff 为空**：换档构建前后 `git diff` 为空，仅有构建产物变化；`modules/`、`shared/ui/` 等摘要跨档一致（R-PORT-04 检查）。
3. **功能不消失**：G0 构建后保留模块的所有用例均有本地可执行实现与页面入口（无“功能消失”）；降级报告/降级表逐项标注实现方式与保真度；待同步/离线状态由平台组件渲染，业务源码无平台分支。
4. **测试全绿**：业务测试 + 降级实现冒烟（待同步、打开补算、数据包交换、进程内 rpc 等）+ 权限测试（G0 跑 local-policy；G3/G4 跑 server-policy；RLS 档跑策略回归）；G0 本机多账户越权测试通过。
5. **平台缺口为空**：`conversion-report.md` 仅含降级实现/平台缺口（缺降级配方）；平台缺口为 0 才可声称“全档位支持”，非 0 进平台待办并阻断该声明（不归咎项目）。安全/凭据组合不构成门禁失败，只生成运行环境风险告知（不阻断构建/部署）。

### 0-C.9 延迟效果（Transactional Outbox / Deferred Effect 普遍机制，功能不消失，不靠逐功能特例）

1. **用例执行**：完成本地可完成的一切（校验、扣库存、写单、写策略审计），把外部动作写成**意图记录**（稳定 `idempotencyKey`、状态、重试计数、`attempt`、死信原因、payload、`aggregateId`）并落本机 outbox（与业务写同事务/本地事务）。**Outbox 语义是 at-least-once（不是 exactly-once）**：消费端必须用稳定 ID 幂等去重，重复投递只产生一次业务效果。
2. **平台生成的执行器按档位工作**：高档位立刻调用真实适配器执行意图，成功→已同步，失败/超时按策略重试（指数退避+最大重试次数）→进入死信队列/对账清单；低档位（无网络/无服务端）执行器为本地记录器，意图保持“待同步”，UI 统一状态组件显示“待同步/延后”；上线/升档/导入数据包时同步适配器 drain outbox，按幂等键补做。**仅按聚合保序**（同一 `aggregateId` 顺序处理，跨聚合可并发）。**冲突策略五选一**：LWW / 字段级合并 / 服务端规则 / 人工裁决 / CRDT；**语义冲突必须由服务端/权威端校验**（不能让客户端自行裁决金额、库存、权限等语义冲突）。**对账**：按稳定 ID/游标/版本对比本地与权威状态，差异进人工/自动修复队列。
3. **三个例子**：支付（高档实时扣款；G0 本地记账/收款单，订单进入“已付（记账）/待同步”，流程不缺环）；退款（高档实时原路退；G0 本地退款单 + 原路退挂起“待同步”，上线补做，重复回调幂等）；跨店同步（高档 WebSocket/中心库；G0 数据包导出/导入 + 同机广播，游标/冲突策略/幂等键都在数据模型里，升档即接通；按聚合保序，聚合间冲突按声明策略）。
4. **开发配合点**：领域模型要有状态/幂等/版本/聚合 ID（正常业务建模，也是可移植红线）；开发声明交付语义/幂等键/保序维度/冲突策略，不写“这是降级模式”、不写平台分支。延迟效果默认开启；本机版显示“数据截至最近同步/导入时间”与“待同步 N 条/死信 N 条/冲突 N 条”（平台统一组件，默认开启，可关）。

## 一、执行模型差异（常驻进程 vs 云函数 vs 边缘函数）

| 维度 | 常驻进程（vm / container / paas / 本机） | 云函数（serverless / 热铁盒 `.node.js` 等） | 边缘函数（edge-function） | 开发期约束 |
|---|---|---|---|---|
| 进程与生命周期 | 长驻，启动一次长期运行；可监听端口 | 请求级；实例可能复用，也可能冷启动；不保证常驻，不监听端口 | 请求级、更短生命周期；隔离更强 | 业务不得假设“进程一直活着”或自己能监听端口 |
| 状态与并发 | 单实例内存可跨请求存活（但多实例仍会分裂） | 多实例并发，内存按实例隔离；实例回收即丢 | 多实例/多地域，内存更短命 | **模块级可变状态一律禁止**；状态外置到 store/cache/queue |
| 连接池与长连接 | 可持有数据库连接池、WebSocket、SSE | 连接可能随实例销毁；长连接/流式响应不可依赖 | 通常不允许长连接/流式 | 连接与客户端只做惰性可重建单例；长连接/流式归“必须常驻或外置” |
| 定时器与后台 | `setTimeout`/`setInterval`/worker 可运行 | 请求结束即可能被冻结/销毁；定时/后台线程不可靠；部分平台无定时触发器，甚至无 `setTimeout` | 更严，基本只有单次请求窗口 | 禁止隐式定时器/后台线程/fire-and-forget；长任务/定时走 outbox + 外部触发 |
| 本地磁盘 / 本地 SQLite | 可写本地盘、可嵌 SQLite（但多实例仍共享不到） | **无持久盘**；本地 SQLite/文件不可作为业务必需；重启丢文件 | **无持久盘**，更严格 | 文件走对象存储端口；SQL 走远端库/HTTP DB 适配器；只有 KV 时调整查询模型 |
| 监听端口 / 健康检查 | 可 `listen(PORT)`，`GET /health` | 无端口；健康检查走 `/health` handler 或平台探针 | 无端口；健康检查走 handler / 平台探针 | 入口薄壳决定监听或转发；业务只提供 handler，不自己 listen |
| 冷启动 / 初始化 | 启动一次；可做有限初始化 | 冷启动频繁；模块加载应轻；客户端/连接惰性建 | 冷启动更敏感；包体与初始化越轻越好 | 模块顶层不读大文件、不建表、不探测 schema、不发起重 I/O |
| 超时 / 内存 / 请求体上限 | 受机器/容器配额与网关配置约束 | 平台有严格超时、内存、请求体/响应体上限；超时会被中断，可能重试/重复投递 | 更小超时/内存/包体；能力白名单更窄 | 写操作必须幂等；大请求拆小步/分页批处理；大文件走签名直传对象存储 |
| 运行时 API 与依赖 | Node 全量能力（含 npm/原生模块/文件/网络） | 部分平台无 npm、无 `fs`、无 `Buffer`/`TextEncoder`/`crypto`/`setTimeout`、不支持原生二进制依赖（热铁盒为既有实例） | 更严的 JS 引擎/API 白名单（可能无 Node 内置、无 npm） | 业务层禁用直接 Node API 与原生依赖；用平台垫片/ctx；确需 Node-only 显式声明 `requires.runtimeNode` → 只能常驻 |
| 日志与错误 | stdout/console 可用，但应统一 logger | 平台捕获 stdout/console 行为不一致；需统一 logger/error 抽象 | 日志能力更受限；需平台适配 | 业务不直接依赖 `console`/stdout，用 ctx.logger/ctx.error/统一错误体 |
| 配置与密钥 | 运行期环境变量/密钥管理 | 可能构建期注入函数包或运行期注入；密钥不能进前端/仓库 | 构建期注入受限；需平台适配 | 只从 ctx.config / 运行期 / 构建期注入读取；不读本地配置文件/相对路径 |

**能力声明**：目标平台或载体不提供的能力（如 `nodeSqlite`、`persistentFs`、长连接、定时、原生依赖）必须在目标平台画像/部署特性矩阵的 `limits` 中声明；构建期用全档位适配器目录校验；不兼容由平台换本地实现/降级配方（默认不裁功能），无配方才列平台缺口（见 §0-C.6）。

---

## 二、开发期可移植红线（即便当前目标是常驻后端也必须守）

> 目的：今天跑在常驻 Node 上，明天要投影到云函数/边缘时不需要重写业务。所有红线同时适用于新代码；存量代码由静态门禁基线只减不增（见第五节）。

### 2.1 统一处理器与薄入口（不碰传输层）

1. **业务代码只写统一处理器（handler）/用例（use case）**：签名只接收业务输入与注入 `ctx`，返回业务结果或统一错误；不直接操作 `req.socket`、请求/响应流、`req`/`res` 框架私有对象，不自己 `res.end()`/`res.write()`/写响应头。
2. **请求/响应、ctx 与横切能力由平台注入**：`ctx` 至少包含 `config`、`secrets`、`clock`、`ids`、`logger`、`auth`、`ports`（store/cache/queue/objectStorage/mail 等）；业务不 `new` 具体适配器，不读全局单例。
3. **入口只是薄壳**：常驻入口 `server.mjs` 只负责监听端口并把请求适配成统一请求对象；云函数入口 `handler.mjs` 只把事件转成同一请求对象并调用同一处理器；边缘入口同理。入口不放业务规则、不判断业务分支、不因平台写 `if (platform === 'hotbox')`。

### 2.2 禁止进程级可变状态（多实例安全）

1. **模块级变量不得存用户数据/会话/计数/缓存/锁**：不写 `let sessions = ...`、`const cache = new Map()` 作为正确性依赖；多实例并发时每个实例内存互不可见，单进程内存锁无法保证互斥。
2. **会话、幂等键、锁、队列、任务进度、缓存一律外置**：通过 store/cache/queue 适配器访问；进程内缓存只允许作为可失效、可丢失的性能优化，不得影响正确性，必要时用版本号/失效事件保证一致。
3. **无状态会话**：会话/令牌验签所需信息来自注入的 config/keys 或共享 store，不依赖“登录时存在这台机器内存里”。同源 Cookie 与跨域 Bearer 的选择由构建配置生成（`PT-01-05`），业务只读解析后的 `ctx.auth`。

### 2.3 禁止本地盘与本地 SQLite 作为业务必需

1. **本地文件系统**：不得把业务数据、上传文件、缓存快照、日志必需状态写到进程本地盘；上传/下载走对象存储端口（大文件用签名直传/短期 URL，见 2.8）。
2. **本地 SQLite/嵌入数据库**：仅当目标载体 `provides` 明确包含本地库且为单实例持久盘时可用；要在函数/边缘运行，必须换远端库/HTTP DB 适配器或 KV 查询模型，并在目标平台画像中声明替代。
3. **显式声明依赖**：确需本地盘/SQLite/Node-only API 的能力必须写入 `requires`（如 `requires.runtimeNode`、`requires.persistentFs`、`requires.engine: sqlite`）；目标平台没有该能力时构建期拦截，不允许静默降级。
4. **只有 KV 的平台**：把查询改成键设计（主键/二级索引/游标分页/物化读模型），或换常驻后端/外部中心库；这属于“需换适配器/查询模型”，不是业务代码里写分支。

### 2.4 禁止隐式定时器、后台线程与 fire-and-forget（长任务统一模式）

1. **请求内禁止隐式异步作业**：不依赖 `setTimeout`/`setInterval`/`setImmediate`/`new Worker`/`worker_threads` 在响应返回后继续干活；不写“发出去不管”的 fire-and-forget 写库/发信/调外部 API。
2. **长任务/定时/批处理统一模式**：
   - 业务请求只写**任务记录/outbox**（与主业务写在同一事务，或通过 store 的原子操作保证一致），然后立即返回任务 id；
   - 由外部触发（平台 cron/外部调度器/定时访问 `/tick` 处理器）调用**同一业务代码**执行任务；
   - 任务执行必须：**幂等键/唯一约束**、**租约（lease）或去重抢占**、**可重试与退避**、**进度外置**（不存实例内存）、**分段批处理**（每批有上限，失败可续跑）；
   - `tick` 处理器与普通请求共用同一处理器/用例与上下文注入，不写第二套业务逻辑。
3. **本地开发**：用 dev runner 模拟外部触发（定时调用 `/tick` 或任务处理器），不依赖真实平台定时器；开发期直接调 handler，便于单测。
4. **部署期**：平台 cron/调度器、队列、worker 属于外置重活/外部服务（见第四节），不放进请求处理链；无定时能力的平台必须外置调度（或显式换平台/换常驻）。

### 2.5 幂等、重试与超时

1. **写操作必须幂等**：客户端/调用方传幂等键或服务端生成幂等键，持久化唯一约束；重复投递返回同一结果或安全冲突，不重复扣款/重复建单/重复发信。
2. **乐观锁/版本号**：更新使用版本号（`expectVersion`/version）或条件写，冲突返回 409 语义错误，禁止无版本覆盖。
3. **超时中断可恢复**：函数会被平台超时中断；大请求拆成小步/分页批处理，记录检查点，失败可续跑；不在单请求里做全量循环/全表扫描/大文件处理。
4. **重试安全**：重试前检查幂等记录/任务状态；外部调用带超时与有限重试；失败写日志与可观察错误码，不吞异常。

### 2.6 冷启动与初始化

1. **模块加载保持轻**：模块顶层不读大文件、不建表、不探测 schema、不连外部服务、不预热大缓存；连接/客户端用**惰性单例**，只允许可重建对象（如连接池、HTTP client、logger），且不持有请求级用户数据。
2. **迁移/建表独立执行**：数据库迁移、建表、种子数据由独立部署步骤或显式迁移命令执行；不假设每次启动自动跑迁移，不在每个请求里探测/建表。
3. **健康检查**：常驻模式可监听端口并提供 `/health`；函数/边缘模式走 `/health` handler（或平台探针调用同一 handler），业务不得自己 `listen`。健康检查返回依赖就绪状态但不写业务状态。

### 2.7 运行时 API 白名单与平台垫片

1. **业务层禁止直接依赖**：`node:*`（`fs`、`path`、`child_process`、`net`、`worker_threads`、`http`、`https`、`os`、`stream`、`crypto`、`buffer`、`sqlite` 等）、直接 `process.env`、原生二进制依赖（`.node`/`binding.gyp`/node-gyp 包）、平台专有对象。业务层需要的能力一律走 `ctx`/`ports`/平台垫片。
2. **平台垫片统一提供**：hash/编码/随机/时间/timer/env/Buffer/TextEncoder 等用跨平台垫片或 `ctx`（`ctx.clock.now()`、`ctx.ids.newId()`、`ctx.crypto.*`、`ctx.env.get()`、`ctx.timer.*`）；确需 Node-only 能力时显式声明 `requires.runtimeNode` → 只能投影到常驻后端，构建期拦截其他目标并给替代建议。
3. **热铁盒既有实例**：已知部分平台无 npm/`crypto`/`Buffer`/`TextEncoder`/`setTimeout`；这些能力不得在业务层直接调用；需要时用平台垫片（或外置到支持的服务）；目标画像 `limits` 未核实前不得声称支持。
4. **日志/错误/响应统一抽象**：业务用 `ctx.logger`（结构化字段：requestId、用户/租户、操作）、统一错误体与错误码；不直接依赖 `console`/stdout、不把堆栈/密钥返回客户端。
5. **配置与密钥**：只从 `ctx.config` / 运行期注入 / 构建期注入读取；不读本地配置文件、不用相对路径定位配置；密钥不进前端、不进仓库、不进日志；客户端只持公开配置。

### 2.8 上传与大文件

1. **函数请求体与时长受限**：不要让大文件穿过函数/边缘请求体；上传使用**签名直传对象存储**（服务端只签发短期凭证/URL），下载走对象存储 URL 或短时签名。
2. 小文件（头像/小 JSON）如必须经后端，须声明大小上限并在超限时返回明确 4xx；不把大文件读进内存或写本地盘再转发。

### 2.9 多租户、权限、会话解析

1. **统一服务层/纯中间件链**：身份解析、租户/数据范围、权限判定（`ctx.can`/`ctx.require` 语义）放在同一纯业务服务层/中间件链，不依赖某个平台网关的私有请求头或常驻内存会话。
2. **最终裁决在服务端或数据库**：浏览器只做体验隐藏；服务端/数据库按同一契约裁决；密钥、签名、token 校验等安全动作在服务端完成。
3. **可替换载体**：换成同源 Cookie 或跨域 Bearer、换云函数或常驻，业务只读 `ctx.auth`，不自己解析 Cookie/Authorization 的差异（由入口/平台适配层归一）。

### 2.10 开发期自检问题（写卡/评审必答）

- 这段业务能否在“每次全新模块实例 + 无本地盘 + 无端口 + 有超时”的函数模拟里跑通？
- 有没有模块级可变状态、内存锁、隐式定时器、fire-and-forget？
- 有没有直接 `fs`/`path`/`crypto`/`Buffer`/`process.env`/`console`/原生依赖？
- 写操作是否有幂等键/唯一约束/版本号？大请求是否拆步可续跑？
- 迁移是否独立执行？健康检查是否走 handler？大文件是否签名直传？
- 如果目标平台不提供某项能力，是换适配器、外置服务，还是必须常驻？

---

## 三、可转 / 需换 / 不可转三张清单与平台动作

| 类别 | 典型能力 | 判定 | 平台动作 |
|---|---|---|---|
| **直接转**（同一业务代码可投常驻/云函数/边缘） | 无状态 CRUD/查询/校验；请求内纯计算/格式化；鉴权后的业务规则；通过端口调用外部服务；幂等写；分页查询；读配置/密钥；返回 JSON/HTML 页面片段 | 不含本地盘、长连接、隐式定时器、进程级状态；依赖都走 ctx/ports | 构建投影 + 薄入口 + 目标配置生成；三形态契约测试通过 |
| **需换适配器/查询模型**（业务语义不变，换实现） | SQLite → 远端库/HTTP DB/KV；本地 fs → 对象存储端口；本地缓存 → 外置 cache/KV；Cookie 会话 → Bearer/无状态令牌；进程内队列 → 外置队列/outbox；单实例锁 → 分布式锁/唯一约束；`node:crypto`/`Buffer` → 平台垫片；查询改为键值/索引/物化读模型 | 目标平台无原能力，但存在等价端口/模型 | 构建期按全档位适配器目录自动选实现/本地替代/降级配方；无配方列平台缺口；适配器实现归平台按端口补 |
| **必须常驻或外置服务**（不能投影到纯云函数/边缘） | 跨多步强事务（需要长事务会话）；长任务/批处理/大文件处理；长连接/WebSocket/SSE 流式长响应；定时/worker/后台线程；重 CPU/原生依赖；本地盘/本地 SQLite 作为必需；需要常驻端口 | 与“请求级短命无状态”根本冲突 | 平台优先选降级配方（outbox+`/tick` 分段、端侧 Worker 分片、`in-process`、`on-open-catchup`、数据包交换），功能保留；可选更高档位；无配方才列平台缺口 |

### 复杂系统拆分配方（可移植轻接口核心 + 外置重活）

**配方**：把系统拆成两层，而不是把整个系统塞进云函数。

1. **可移植轻接口核心**：请求级、无状态、薄入口的业务 API/页面渲染（可投影常驻/云函数/边缘）；只做校验、权限裁决、短事务、读写端口、写 outbox/任务记录。
2. **外置重活**：worker / 队列 / 定时触发器 / 批处理服务 / 对象存储 / 外部数据库；由核心写任务记录或 outbox，外置 runner 用同一业务用例执行，带幂等键、租约、重试、进度外置。
3. **同步链短，异步链长**：同步接口尽快返回任务 id；长任务、导入导出、报表、发信、大文件处理走异步链，可重试可续跑。

**行业对标**：Transactional Outbox、Queue-Centric Workflow / Background Job、Saga/Compensation、Idempotent Consumer、Stateless Service / Twelve-Factor Process、Function-as-a-Service Execution Model、Edge Runtime Limits、Ports & Adapters。

---

## 三-B、各层可移植规则（A–H）与行业对标

> 目标：不只业务层守红线，呈现/契约/用例/数据/作业/信任/交付/设计系统各层都给出可移植边界，保证同一份代码能跨运行等级与交付档投影。

| 层 | 可移植规则（必须 / 禁止） | 对应特性 |
|---|---|---|
| **A 呈现 / 客户端运行时（A01–A10）** | 状态本地（A03）、计算端侧优先（A05）、数据访问只走 A06（不直接 fetch/IndexedDB 散落各页面）、客户端路由与壳单内核（A01/A08 共用页面模型）、**SSR-safe 页面**：服务端渲染路径不访问 `window`/`document`，输出确定（不依赖当前时间/随机/请求外状态），水合前后结构一致；设计令牌/无头组件/壳契约与运行等级无关；a11y/WCAG 2.2（键盘/焦点/对比度/ARIA APG）；图标外置（显式图标表）、CSS 静态哈希并按壳/按页拆 | PT-11-01/02/03/05/07/08/09/10、PT-01-01/03 |
| **B 契约 / API 层** | 统一 `Request`/`Response` 与 `ctx`；边界输入校验（schema/白名单）；统一错误模型与稳定错误码、5xx 脱敏；requestId 贯穿；幂等中间键（`Idempotency-Key`）；CORS/Cookie/Bearer 由目标画像配置生成，业务/路由不写死域名、凭据策略或平台分支 | PT-01-02/05/06、PT-05-04、PT-16-09 |
| **C 用例 / 领域层** | 纯函数/纯用例：只接收输入与 `ctx`；clock/ids/rng/logger/config/secrets 全部注入；无模块级可变状态；无隐式定时器/后台线程；副作用只经端口（store/cache/queue/objectStorage/mail/external）；显式声明事务边界（单库短事务 vs Saga）与幂等键 | PT-01-06/07、PT-07-01/02/03、PT-15-10 |
| **D 适配器 / 数据层** | 数据契约唯一源；适配器能力声明 `query/filter/sort/group/join/transaction/atomic/migration`；客户端计算与服务端下推用同一查询契约互证（边界可回放）；游标分页（Keyset）；乐观锁/版本号；租户键贯穿；离线 outbox + 同步 + 显式冲突策略（不静默 LWW）；迁移是独立部署步骤，幂等、可回滚/前滚，不每请求探测 schema | PT-03-01/02/05、PT-04-01/02、PT-06-01、PT-07-03 |
| **E 作业 / 后台** | 事务性 outbox 与主业务写在同一事务；幂等消费（唯一约束/去重表）；租约/可见性超时（lease/visibility timeout）；重试退避 + 死信/失败记录；进度外置；分段批处理可续跑；外部触发（`/tick` 或队列）调用同一业务用例；常驻 worker 与函数 tick 共用同一套代码，不写两套业务 | PT-07-01/02/03、PT-09-14、PT-16-10 |
| **F 信任层** | 认证、授权、审计在纯业务服务层/中间件链统一执行；密钥只在服务端或构建期注入（不进前端/仓库/日志）；浏览器直连中心库/外部服务时靠 RLS/短期令牌/最小权限 scope；权限判定不依赖平台网关私有头或常驻内存会话 | PT-05-01/02/03/04、PT-06-01、PT-14-01 |
| **G 交付层** | **delivery profile（交付档）× target profile（目标画像）**：provides/limits + 入口契约 + 放置方式 + 配置生成器 + 平台垫片 + 探针 + 冒烟。投影流水线：解析交付档与保留范围 → 平台派生用例 `minTier/requires` → 全档位降级实现目录求解（默认不裁）→ 生成入口/目标配置/降级适配器绑定/统一待同步组件/（仅显式时）门控 → 出段清单与内容指纹 → 跑三形态+降级实现冒烟+权限测试 → 出功能×档位降级实现表、平台缺口与风险告知。 | PT-01-04/05、PT-02-04、PT-09-11/12/13/14/15/16、PT-16-09/11 |
| **H 设计系统与壳** | 令牌四层（原始 → 语义 → 组件 → 主题覆盖，主题只覆盖语义层，与 A10 三档一致）；无头内核 + 多宿主薄绑定；壳契约与运行等级解耦（CSR/SSR/水合共用同一 VNode 页面模型）；壳/组件不绑定部署形态或平台 API；响应式只重排不丢功能 | PT-11-05/06/07/08/09、PT-01-03 |

**开发期强制配合**：
1. **用例元数据单一源**：开发只写业务语义（`id/uses/permission/scope/transaction/idempotent/consistency`）；平台派生 `minTier/requires/authzModel/tenantKey/audit/credentialExposure` 并写回派生清单，构建与测试同读；不得构建脚本/测试/文档各手写一套。
2. **静态门禁**：业务层禁 `node:*`/`fs`/`child_process`/`process.env`/原生依赖/顶层重 I/O/模块级可变状态（基线只减不增）/隐式定时器（R-PORT-01）。
3. **同一套业务契约测试跑三形态**：**T0 浏览器**（浏览器沙箱，无 Node 全局，数据走本机适配器）、**T1 函数模拟**（每次冷启动隔离模块实例 + 无本地盘 + 无端口 + 并发实例 + 重复投递 + 超时中断 + 重试）、**T2 常驻**（进程基准）；另加边缘更严模拟（可选与 T1 同组）。dev 可切函数模式模拟提前暴露耦合。
4. **构建期平台自动处理**：能替换就自动替换、不能保留就自动裁剪并生成门控；目录缺口列平台缺口（进平台待办），不静默降级、不报开发者改。

### 行业对标名称（写清叫法与差距，不自创术语）

Ports & Adapters（六边形架构）、Clean Architecture / Onion Architecture、DDD Bounded Context、C4 Model、Twelve-Factor App（Config/Admin Processes/Stateless Processes）、AWS Well-Architected Serverless Lens（无状态、有界事件驱动、幂等）、Transactional Outbox / Idempotent Consumer / Saga / CQRS、Local-first Software、Jamstack / Islands / Progressive Enhancement、multi-target build（Nitro / Hono runtime presets / Next.js export/standalone / Serverless 多 provider / Cloudflare-Vercel adapters）、capability manifest、fitness functions、Policy as Code、W3C Design Tokens、WCAG 2.2、WAI-ARIA Authoring Practices（APG）、ADR。

## 四、固定规则如何保证转得过去（平台机制 + 测试 + 门禁）

### 4.1 统一运行契约（请求 / 响应 / ctx / 错误 / 日志 / 健康）

- **请求**：统一请求对象（方法、路径、头、查询、解析后的体、requestId、原始上下文引用不暴露给业务）；入口层负责把平台事件/HTTP 请求归一。
- **响应**：统一结果/错误体（状态码、头、JSON/文本/流仅常驻允许时显式声明）；入口层负责写回平台响应。
- **ctx**：`config/secrets/clock/ids/logger/auth/ports/requestId` 由平台注入；业务不自行构造全局上下文。
- **错误**：稳定字符串错误码；5xx 对外脱敏；错误形状与 `contracts/B07_contract/contracts/action-errors.md` 对齐。
- **日志**：结构化日志经 ctx.logger；不直接 console/stdout；带 requestId 与必要业务字段，密钥/PII 脱敏。
- **健康**：`/health` 处理器返回就绪/依赖状态；常驻入口监听端口转发，函数/边缘入口调用同一 handler，不要求业务自己 listen。

### 4.2 入口生成器与薄入口

- 平台负责生成/投影三个入口薄壳：`server.mjs`（常驻监听端口）↔ `handler.mjs`（云函数事件转发）↔ 边缘入口（边缘事件转发）；它们调用同一业务处理器。
- 入口只做传输协议适配与 ctx 注入；禁止放业务分支；同一后端业务换入口不改业务文件。
- 入口生成器与目标平台画像配置生成器归 S77 实现；本契约固定生成物形状与约束。

### 4.3 平台垫片

- 垫片提供跨运行时的最小能力：时间（`clock`）、ID（`ids`）、随机/哈希/编码（`crypto/encoding`）、环境（`env/timer`）、Base64/字节（替代直接 `Buffer`/`TextEncoder`）、日志与错误适配。
- 垫片在常驻下可直通 Node 能力，在函数/边缘下切到平台可用实现；缺 API 由平台垫片/本地实现/降级配方补齐，功能保留；无配方才列平台缺口；业务代码不感知差异。
- 垫片实现归 S77；本批先固定契约与静态规则，确保新代码不新增直接 Node API 依赖。

### 4.4 目标平台画像（Capability Profile）与探针实测

- 目标平台画像字段：`capabilityProfile`（具名能力键，见 §0.0）、`trustModel`、`provides`（由数值/布尔能力派生，`null` 不得当 provides）、`limits`（全部数值化：`compute.cpuMs`/`compute.memoryMb`/`compute.wallClockSec`/`artifact.maxBytes`/`network.outboundConcurrency`/`network.subrequests`/`storage.quota`/`storage.itemMaxBytes`，未实测 `null`）、`entry`、`placement`、`configGenerator`、`probe`（探针回填结果）。**不允许用文字 `unknown` 作为契约值**；未测即 `null` 并进探针待办。
- **探针脚本**：`platform/delivery/I01_build/tools/profile-probe.mjs` 以数值探针实测回填（可注入 mock 运行时做单测）。热铁盒已有事实：KV 单值上限 **65535 字符**（已折字节数需按 UTF-8 实测）、FAQ 已说明支持 WebSocket（服务端承载属③类）；其余内存/CPU/墙钟/包体/出站 HTTP 与并发/超时/WebSocket 实测待跑探针，未测前一律 `null`，不靠猜。参考行业量级：Cloudflare Workers 128 MB 内存、CPU 默认 30 s 可配到 5 min、同时出站连接 6、单次调用子请求配额（以官方文档为准，落画像作为量级参考，不作为本项目契约值）。
- 目标画像未实测字段为 `null`，构建期求解读 `capabilityProfile/provides/limits`，能力不匹配时平台优先选降级实现/延迟实现（本机集合、outbox、数据包、端侧分片）或更高档位；无适配器格列平台缺口，不报开发者错。
- 画像 schema 数值字段与部署矩阵对齐归 S72；真实探针回填归 S77/S80（热铁盒探针报告写入 `platform/governance/J02_docs/` 对应画像文档）。

### 4.5 三形态业务契约测试矩阵

**同一套业务契约测试**必须能分别跑在三种运行形态替身，验证同一业务处理器行为一致：

| 形态 | 模拟方式 | 必须模拟的约束 |
|---|---|---|
| 常驻（resident） | 进程内直接调用统一处理器，或本地监听端口 | 允许长连接/本地盘/连接池；作为基准行为 |
| 函数模拟（function simulation） | **每次调用冷启动**：隔离模块实例（清缓存/新实例加载，不保留模块级变量）、无本地盘（fs 访问即报错或空虚拟盘）、无监听端口、请求级 ctx；并发多个实例 | 重复投递、超时中断、多实例并发、重试、冷启动初始化（模块顶层重 I/O 应暴露为失败/告警） |
| 边缘模拟（edge simulation） | 更严的执行限制：禁用 Node 内置/原生依赖、无本地盘、无定时器/长连接、更小请求体与超时、仅垫片 API | 与函数模拟相同负例，外加禁用 API 的报错与降级实现/平台缺口判定 |

**必须覆盖的负例**：
1. 重复投递：同一幂等键两次请求只产生一次业务效果（返回一致结果/冲突不重复写）；
2. 超时中断：处理器被超时中止后，已写任务记录/检查点可续跑，不产生半成品；
3. 多实例并发：两个隔离实例同时抢同一任务/写同一版本，租约/唯一约束/乐观锁生效，不双写；
4. 重试：失败后可重试且结果一致，无重复副作用；
5. 状态外置：模块级变量在隔离实例间不共享，正确性不依赖进程内缓存；
6. 冷启动：模块顶层无重 I/O/建表/探测 schema；连接惰性创建。

**开发期开关**：dev 模式可切“函数模式模拟”（无盘/无端口/隔离实例/请求级 ctx），让开发时提前暴露耦合；`/tick` 处理器可由 dev runner 定时触发模拟平台 cron。真实 dev 开关与模拟器接线归 S77/S80。

**落地状态（诚实口径）**：本批已建契约级三形态测试 `platform/contracts/D08_port/tests/runtime-portability-contract.test.mjs`（用一个最小可移植用例跑常驻/函数模拟/边缘模拟 + 幂等/超时/并发/重试负例）；真实宿主入口生成器、平台垫片、dev 函数模式模拟器尚未接线，归 S77。

### 4.5.1 端口适配器一致性套件（Adapter Conformance）× 档位矩阵

- **每个端口一套 conformance suite**（`DocumentStore`/`KeyValueStore`/`BlobStore`/`IdentityProvider`/`PolicyDecisionPoint`/`Notifier`/`Clock`/`JobQueue`/`RealtimeChannel`/`RpcEndpoint`/`AuditLog` 等），同一套断言跑每个适配器（本地适配器、HTTP 适配器、浏览器长连接客户端适配器、进程内适配器）；断言只依赖端口业务语义，不依赖 HTTP/SQL 细节。
- **必须跑矩阵**：适配器 × Tier Preset（G0–G6）× 能力开关（`network.outbound`/`network.inbound`/`realtime.duplex`/`compute.background`），并模拟 **离线/恢复/冲突/重复投递**：
  - 离线：`network.outbound=false` 时写操作落 outbox/本地状态，读按本机集合/缓存，返回 `accepted_pending`/`queued` 语义；
  - 恢复：恢复后 drain outbox（at-least-once），按稳定幂等键去重，仅按聚合保序，失败进重试/死信/对账；
  - 冲突：五种策略（LWW/字段级合并/服务端规则/人工裁决/CRDT）各有用例，语义冲突由权威端判定；
  - 重复投递：同一幂等键重复执行只产生一次业务效果。
- **契约测试（Pact 式）**：HTTP 适配器对①类服务在所有 `network.outbound=true` 档跑同一套；②/③类按能力键跑或断言“不在该档提供”→ 应选降级实现。
- **落地脚本**：`platform/delivery/I01_build/tools/adapter-conformance.mjs`（参考适配器 + 套件运行器 + 矩阵），测试 `platform/delivery/I01_build/tools/tests/port-adapter-conformance.test.mjs`；真实适配器接线归 S77/S80。

### 4.5.2 可移植性静态分析器（`analyze`，替代人肉调研）

- 脚本：`platform/delivery/I01_build/tools/portability-analyze.mjs`（`--json` 输出机器报告，`--md` 输出可读报告，默认扫描给定路径）。
- 扫描本地运行时依赖：`node:*`/`bun:*`、`fs`、本地 SQLite 文件、`process.env`、原生 TCP 驱动（`mysql2`/`pg`/`mysql` 等）、`setTimeout`/`setInterval`、进程内 session、服务端 WebSocket/`http.createServer`/监听端口、后台 `worker_threads`/子进程、模块级可变状态；**不因使用远程 HTTP API 扣分**。
- 输出：按文件/规则的命中清单、阻断项（需服务端承载或改适配器）、迁移评分（0–100，越高越可移植）、建议目标档集合（G0/G1/G3/G4）与仍需人工确认项。②/③类能力单独标注（`realtime.duplex`/`network.inbound`/`compute.background`）。
- 对 10 个本机项目重跑 `analyze` 并与手判对照，差分修正规则；测试 `platform/delivery/I01_build/tools/tests/portability-analyzer.test.mjs`。真实业务项目的打分报告归 S77/S80 输出。

### 4.6 门禁规则

| 规则 | 机器可判部分（静态门禁） | 人工审查部分（评审清单） |
|---|---|---|
| `R-PORT-01` 开发期可移植红线 + 迁移分析 | 静态门禁扫项目业务源码：禁用 `node:*`/`fs`/`path`/`child_process`/`net`/`worker_threads`/`http`/`https`/`os`/`stream`/`crypto`/`buffer`/`sqlite` 直引；禁 `process.env`；禁本地盘读写 API；禁隐式定时器/Worker；禁直接 `req.socket`/`res.end`/`res.write`；模块顶层 `let/var` 与状态型 `new Map/Set` 基线只减不增；禁原生依赖；`portability-analyze.mjs` 按本地依赖清单输出迁移评分报告（不因远程 HTTP API 扣分） | 模块级可变语义、顶层重 I/O、锁/队列/进度外置、事务边界、幂等键/交付语义/保序/冲突策略、端口技术中立、依赖方向（core 不 import 框架/驱动/DB/HTTP 客户端，R-ARCH-02/03） |
| `R-PORT-02` 三形态契约测试 + 适配器一致性矩阵 | 同一业务契约测试跑常驻/函数模拟/边缘模拟（含重复投递、超时、并发、重试负例）；每端口 adapter conformance × 每档矩阵跑离线/恢复/冲突/重复投递模拟；HTTP 适配器跑所有 `network.outbound=true` 档（含静态浏览器模拟），②/③类按 `realtime.duplex`/`network.inbound` 断言；测试矩阵登记 verified | 业务是否真的无状态、长任务是否走 Transactional Outbox、外部触发是否同一业务代码、是否把技术词写进端口 |
| `R-PORT-03` 不可机器判定项清单 | 由本契约第二节与 `runtime-portability.md` 清单人工逐项核查（写进评审记录）；外部服务按①/②/③分类、冲突策略与语义冲突权威端校验、at-least-once 幂等消费、仅按聚合保序、重试/死信/对账 | 全部 2.1–2.10 条红线；迁移报告 `analyze` 结论与人工复核 |

**基线只减不增**：`platform/governance/J03_rules/门禁/可移植红线基线.json` 记录现有项目业务源码中的存量违规（按 `规则|文件` 计数）。门禁规则：
- 新增违规文件或某文件某规则计数高于基线 → 红灯；
- 低于基线 → 通过并提示“可收紧基线”；
- 不允许把新增项目/新增文件写进基线来绕过（基线写入需人工审阅与规则追溯）。
- 平台自身外部适配层（宿主/交付/集成等`platform/`外部层）不在本静态门禁扫描范围；平台业务内核以依赖方向门禁（R-ARCH-02/03）与后续宿主入口重构约束。

**门禁脚本**：`platform/governance/J03_rules/门禁/检查可移植红线.mjs`（支持 `--self-test` 正负例；统一入口 `platform/quality/J06_scripts/脚本/检查全部.mjs` 调用）。规则登记见 `platform/governance/J03_rules/规则清单.md`。

---

### 4.7 端到端走查样例：门店月结报表（T0/T1/T3 + 三种交付档）

**功能**：门店按月筛选/汇总销售、生成月结报表、导出文件；小数据前端实时筛选，大店聚合走远端库，导出是长任务。

| 步骤 | 运行等级 / 用例 | 做什么 | 不做什么（红线） |
|---|---|---|---|
| 1 月结页筛选/小计 | **T0** `report.monthly.smallFilter` | 浏览器端按 A06 数据端口取已加载/本机有界数据，端侧筛选/排序/小计；超过阈值提示走服务端 | 不把全量明细拉到端侧全量循环；页面不直接拼 IndexedDB/网络细节 |
| 2 大店聚合 | **T1 + T3** `report.monthly.aggregate` | 请求级用例调远端 SQL（T3）做 `GROUP BY`/游标分页；只返回聚合结果；权限/租户在服务端裁决 | 不把全表读进云函数内存；不假设本地 SQLite 可用；不依赖单实例缓存 |
| 3 提交月结/导出 | **T1** `report.monthly.close`（`minTier:T1`，`requires.transaction:true`、`idempotency:true`、`scheduling:["external-tick"]`） | 同一短事务内写业务记录 + outbox/任务记录（`jobId` 幂等键）→ 返回 **202 + jobId**；权限点 `report.close` 与审计在纯业务链 | **不用 `setTimeout` 后台处理**；不在响应里同步跑全量循环；不把任务进度放实例内存 |
| 4 分段导出 | **T1** `report.monthly.tick`（同一业务代码） | 外部触发（平台 cron/调度器或受保护的 `/tick` 处理器）调同一用例；按 `jobId` 幂等、租约/去重抢占、每批 500 行、检查点/进度写外部 store、失败退避重试；结果写对象存储并保存下载引用 | 不本地盘落临时文件；不 fire-and-forget；不假设函数有定时器；不把重计算塞进一次请求；常驻 worker 与函数 tick 共用代码 |
| 5 下载 | **T0** 页面 + T3 对象存储 | 前端凭权限换取短期签名 URL 下载结果 | 不经过后端转发大文件；不在客户端持长期密钥 |

**用例元数据（单一源）**：`report.monthly.smallFilter` = `minTier:"T0"`, `requires:{storeKinds:["memory"], maxPayload:65536}`；`aggregate` = `minTier:"T1"`, `requires:{storeKinds:["sql"], auth:["session"]}`；`close` = 见 0.3 示例；`tick` = `minTier:"T1"`, `requires:{scheduling:["external-tick"], idempotency:true, storeKinds:["sql","objectStorage"]}`。剖面 `maxTier = T1`（transaction 不升 T2），能力需求并集为 `{storeKinds:["sql","objectStorage"], auth:["session"], scheduling:["external-tick"], idempotency:true, transaction:true, maxDuration:10000, maxPayload:65536, runtimeApis:["crypto","encoding"]}`。

**同一份代码在三种交付档下的差异（只换投影/目标配置，不重写业务）**：

| 交付档 | 目标画像 / 入口 | 自动拦截与适配 | 自动生成配置 | 差异说明 |
|---|---|---|---|---|
| **热铁盒式云函数** | 静态 + `.node.js` 云函数；同站目录 1 个部署单元；无本地盘/无 SQLite/无定时；缺 crypto/Buffer/TextEncoder/setTimeout | `storeKinds:["sql"]` → 外部远端库适配器（SQLite 被能力矩阵拦截并换远端库）；`external-tick` → 平台外置 cron 或受保护 HTTP 触发 `/tick`；`runtimeApis` → 平台垫片；若仍缺能力 → fail-fast 建议换 Adapter/T2/T3 | 同源 Cookie、无需 CORS；`handler.mjs`；密钥构建注入函数；对象存储短期签名；静态包哈希长缓存 | 请求级无状态；大文件不经过函数；不假设常驻/定时器 |
| **自备常驻 Node** | `full-separated`（`server.mjs` + 静态包）或 `full-integrated`；同机常驻/反代 | 同一用例代码跑常驻；可选常驻 worker/cron 调 `report.monthly.tick`（仍走 outbox/幂等/进度外置）；可用本地盘仅作为排障/缓存且不作为业务必需；重活仍建议外置 worker | 同机反代同源 Cookie+CSRF（或异机 CORS+Bearer）；监听端口 + `/health`；路由重写；服务端密钥注入 | T2 允许长驻，但不意味着把业务状态放内存；同一 tick 代码可由 worker/cron 调用 |
| **跨域云函数** | 静态托管 + 另一平台云函数；2 个部署单元；跨域 | 同上外部远端库/对象存储/外置调度；`runtimeApis` 走垫片或目标画像声明 | `API_BASE_URL` + CORS 白名单 + Bearer（不用第三方 Cookie）；`handler.mjs`；密钥构建/运行期服务端注入 | 与热铁盒只差同源/跨域、上传布局、入口文件名与触发接线；业务代码零改动 |

**为何不重写**：业务逻辑全部在纯用例 + 端口契约 + 统一处理器中；运行等级由用例元数据声明，能力缺口由目标画像校验并给替代；入口（`server.mjs` / `handler.mjs` / 边缘入口）、调度（`/tick`/worker/cron）、存储（SQL/对象存储）与安全（Cookie/Bearer）都是薄适配/配置；三形态契约测试保证同一用例在 T0/T1/T2 行为一致。

## 五、验收判据

0-B. S71C 理想态口径（含降级实现纠正）：开发只写业务契约（`id/uses/permission/scope/transaction/idempotent/consistency`），`minTier/requires/authzModel/fallback` 平台派生；**降级实现优先、功能不消失、默认不裁剪任何模块/用例**——全档位适配器目录（每端口×G0–G6 每格为降级实现配方）、统一待同步/离线状态组件、功能×档位降级实现表、平台缺口（缺降级配方）、多交付档并存与连锁门店 G0 25 项功能降级实现走查已写入 §零-C；“0 人工改码”门禁（同提交多档构建+源码 diff 为空+G0 保留用例均有本地实现与入口+权限测试+平台缺口清单）替代原换挡 diff 归零。

0. 能力阶梯 G0–G6、逐档降档/反向升档预留、能力×档位矩阵、9 类项目落点与降级实现（无配方列平台缺口）、平台条款（端口库/ctx/能力向量画像/投影/功能×档位实现表/diff 归零门禁/全档位测试/脚手架）与开发标准（目录/依赖方向/写作八条/验收检查点）已写入 §零-B；换挡 diff 归零门禁与契约测试通过。

1. 契约已明确常驻/云函数/边缘执行模型差异与开发期红线，且 `build-delivery.md`、`delivery-runtime-matrix.md` 互链。
2. 特性库新增 20 条（可移植 8 + 运行阶梯/A–H 6 + 安全轴 6，总 94 条）并同步画像/影响矩阵；新项目接入清单含运行阶梯、开发期红线、各层规则、安全投影与复杂系统拆分配方。
3. 规则清单登记 `R-PORT-01/02/03/04`，静态门禁可对新增违规出红、正负例自测通过，且纳入统一检查入口；用例派生 `minTier/requires` 被构建与测试同读。
4. 三形态契约测试（T0 浏览器 / T1 函数模拟 / T2 常驻 / 边缘更严 + 幂等/超时/并发/重试负例 + 派生 maxTier/requires 与降级实现配方/平台缺口）通过，并登记测试矩阵 verified。
5. 执行卡更新：S72 目标画像/交付矩阵加用例等级与执行限制/探针字段，S77 加入口生成器/垫片/函数模式模拟/投影流水线/门禁，S80 样板与脚手架自动写用例等级与交付档；总表新增 S71B 行并含“门店月结报表”端到端走查。
6. 全量门禁通过；不改运行时代码，不 push。

7. **S71D 行业标准纠错**：端口只用业务语言命名（无“HTTP 服务类端口”）；外部服务①/②/③三分法；构建期适配器投影（Composition Root Projection）不改业务代码；Transactional Outbox（at-least-once/稳定幂等键/按聚合保序/重试死信对账/冲突五策略+语义冲突权威校验）；Capability Profile 具名能力键与数值字段（`null` 未实测）；安全 L2 一等公民 + 风险告知 + 升级路径；`adapter-conformance.mjs` 每端口套件 × 档矩阵、`portability-analyze.mjs` 迁移评分报告与 `profile-probe.mjs` 探针脚本已落地并测试通过。