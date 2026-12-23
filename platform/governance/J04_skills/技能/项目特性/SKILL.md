---
name: project-traits
description: 项目特性驱动的全层设计推演入口。以「维度 + 原子特性库」记录历史项目共性并生成项目画像，从目录结构、各系统/层、构建、运行时到部署逐层对照行业最优。触发词：项目特性／新项目接入／项目开工流程／六步选择卡／小白向导／平台能力清单／项目前置清单／平台吸收／开发期可移植红线／可移植／函数模式模拟／特性画像／特性推演／按特性设计各层／共性是我们的特性／按特性梳理全平台／性能提示词／这个项目是什么特性／特性影响哪些层／按项目特性检查。
when: 新项目或新能力顶层设计；新项目开工/建骨架；提炼跨项目共性；改动目录/系统/构建/运行时/部署前判断影响面；用户问平台已具备/项目要准备什么，或说「历史项目的共性就是我们的特性」「从目录到部署按行业最优结合特性梳理」时。
---

# 项目特性（project-traits）

> 一句话：**历史项目反复证明的共性就是我们的默认特性；先画出项目特性画像，再从目录与系统到构建、运行时、部署逐层叠加行业最优，而不是拿一个粗维度套完所有项目。**
> 承载点 `skill.project-traits`（本文件为入口与流程唯一正本，细节渐进披露在 `references/`）。

## 一、两层结构与边界

1. **上层：16 个维度（`PT-01…PT-16`）**——运行拓扑、载体、服务端数据源组合、浏览器侧数据源与离线、身份与访问、多租户、一致性与作业、外部集成、交付与环境、运行支撑、呈现与端、AI（可选）、规模与性能、合规与许可、计算位置与执行边界、工程形态与治理。
2. **下层：94 条原子特性（`PT-维度-序号`）**——最小设计/审查输入，按 A 运行时与渲染 / B 数据与身份 / C 计算位置 / D 性能与资源 / E 交付与运维 / F 工程与治理 六组阅读。每条含唯一编号、取值/默认、历史项目证据、行业对标、影响系统与层、落地物、验收判据，见 `platform/governance/J04_skills/技能/项目特性/references/特性库.md`。

配套参考（按需读，不要一次全粘进上下文）：

| 文件 | 用途 |
|---|---|
| `platform/governance/J04_skills/技能/项目特性/references/特性库.md` | 94 条原子特性正本（含第零-A 六步选择卡与第零-B 两条总原则/三层模型）；写画像、评审、查证据与验收判据 |
| `platform/governance/J04_skills/技能/项目特性/references/特性到层影响矩阵.md` | 94 条特性 → 15 系统 / 83 层真实层码；含逐系统覆盖索引与默认值 |
| `platform/governance/J04_skills/技能/项目特性/references/平台特性全集画像.md` | 5 种平台形态画像 + 历史项目「共性主画像」示例 |
| `platform/governance/J04_skills/技能/项目特性/references/新项目接入与平台能力清单.md` | 新项目接入 7 步、开工前置 3 事、平台吸收 vs 项目真成本、平台能力/项目前置清单、交付分段事实 |
| `platform/contracts/D08_port/contracts/deployment.md` | 五拓扑 × 六载体能力矩阵（特性落到部署的契约依据） |
| `platform/contracts/D08_port/contracts/delivery-runtime-matrix.md` | 交付包 × 运行位置 × 部署单元/发布方式矩阵（9 个真实场景，S71 新增；含现有契约混用缺口） |
| `platform/contracts/D08_port/contracts/runtime-portability.md` | S71B 唯一正本：运行阶梯 T0–T3 与用例元数据、能力阶梯 G0–G6 与可调转链路/换挡影响报告/diff 归零/开发标准/三方契约与构建期适配器投影（多实例·三份报告·零改码覆盖率）、常驻/云函数/边缘执行模型差异、开发期红线、A–H 各层可移植规则、三张清单与拆分配方、投影流水线、三形态契约测试与门禁、门店月结报表端到端走查 |
| `platform/contracts/D08_port/contracts/security-projection.md` | S71B 安全轴唯一正本：数据端 L0–L3、授权裁决三裁决点、数据源 `security` 能力字段、授权模型三选一、用例安全元数据、R1–R5、20 格权限×认证×数据×运行形态组合矩阵、组合推演法 |
| `platform/governance/J02_docs/adr/ADR-0055-渲染与数据两轴解耦浏览器运行时为主.md` | 渲染与数据两轴解耦、历史项目共性复核与待拍板问题 |

**与相邻技能分工**：本技能负责「项目是什么特性、各层应默认怎么选、影响面与验收判据」；`performance-audit` 负责性能排查与六轴提示词，直接引用本库 `PT-15` 计算位置与 `PT-13` 性能特性，不另立特性口径；`industry-best-practice` 负责逐层行业最优做法与差距对标，本库负责给出对标名称/标准与特性取值。

## 二、共性主画像（默认起点）

历史六个项目（无头项目、热铁盒平台与项目、TKB-官网、家居户型设计站、王磊进销存、主控台/app-framework）的共同主线：**开发阶段恒定为前后端分离（页面只依赖页面模型与端口契约，不依赖渲染宿主/部署形态）；浏览器运行时为默认、SSR 可选；计算尽量放浏览器，服务端按需提供数据/身份裁决/集成；静态托管优先但不绑定；部署形态不在开发时选，而在构建（交付）时由平台投影（纯前端 / 前端+后端：云函数·目标平台 / 常驻·同机或异机 / 边缘）；数据与身份适配器可插拔；开发直跑源码、构建只属于交付；单客户独立目录/部署；先实测基线再设预算。** 具体取值、反例与证据见 `平台特性全集画像.md` 的「共性主画像」；项目未声明的特性按 `特性到层影响矩阵.md` 第五节保守默认并标 `unknown`，不假装已决定。

## 三、新项目接入 / 开工流程（S71 追加）

### 两条总原则（S71 追加）

1. **底层尽可能复杂完美，给人选择尽可能简单**：用户只回答影响业务语义/数据形状的少数问题；拓扑、载体、目标平台配置生成等复杂性由平台吃掉。
2. **所有项目开发阶段恒定为「前后端分离」开发**：前端页面/交互/计算与后端服务/数据契约分开写、契约交互，页面绝不依赖渲染宿主/部署形态；**部署形态不在开发时选，而在构建（交付）时由平台投影**；开发代码里不得出现部署/平台/环境差异（如 `if 热铁盒/云函数/SSR` 分支、页面直接读写本机路径/import 服务端模块）。

### 三层模型（开发恒定层 → 构建投影层 → 目标绑定层）

| 层 | 内容 | 边界/产出 |
|---|---|---|
| **开发恒定层** | 前端模块 + 后端模块 + 接口/数据/认证端口契约（唯一写法）；平台是能力库；SSR/预渲染只是页面需求标记，不是页面写法分支 | 业务代码零部署/平台/环境分支；`project.json` 声明 `traits`/`systems`/端口与适配器 |
| **构建投影层** | 同一份代码构建时选产物形态：① 纯前端（只出静态前端包，后端段省略，数据/认证适配器绑本机或直连外部服务）；② 前端+后端分离（静态包+后端包；后端形态选云函数伪后端 / 常驻后端 / 边缘）。平台按拓扑切段、裁剪平台系统、生成段清单与指纹 | 一次构建一个制品；同一源码多构建目标（multi-target build） |
| **目标绑定层** | 按「目标平台画像/构建目标（target profile）」自动生成配置：能力 provides/limits + 入口契约 + 放置方式 + 配置生成器；生成 API 基址、同源/跨域 CORS 白名单/预检、同源 Cookie+CSRF 或跨域 Bearer、路由重写、函数入口与文件名（如热铁盒 `.node.js`）、环境变量/密钥注入（仅服务端）、上传布局与部署单元、客户端适配器绑定（IndexedDB/远端 HTTP）；构建期能力矩阵校验不兼容 fail-fast + 替代建议 | 业务代码不改；同源/跨域自动生成，不手写；不兼容在构建期拦截（`PT-02-04`、`PT-01-05`、`PT-16-09`） |

**典型目标配置差异**：热铁盒云函数＝静态与函数同站目录、1 个部署单元、同源 Cookie、无需 CORS、密钥构建注入函数、无 npm/fs/SQLite/定时（不满足 fail-fast，替代换适配器或换形态）；跨域云函数＝分平台部署、自动 `API_BASE_URL` + CORS 白名单 + Bearer（不用第三方 Cookie）；常驻 Node 同机/反代＝同源 Cookie+CSRF；常驻异机＝跨域令牌/CORS；边缘＝更严禁引擎。**入口薄适配**：同一后端业务靠 `server.mjs`（监听端口）↔ `handler.mjs`（请求转发）+ 端口适配器切换，入口不放业务逻辑；切不了的能力构建期拦截并给替代（如 sqlite→远端库/KV 或换后端形态）。**行业对标**：Ports & Adapters/六边形、multi-target build（Next.js export/standalone、Serverless 多 provider、Cloudflare/Vercel adapters）、build-time target profile、12-factor 运行期配置注入、BFF、CORS/Cookie 同源策略、capability manifest。细表见 `references/特性库.md` 第零-B 节与 `references/新项目接入与平台能力清单.md`。

### 开发期可移植红线（S71B 追加；即使目标是常驻后端也必须守）

> 唯一正本：`platform/contracts/D08_port/contracts/runtime-portability.md`；特性 `PT-01-06/07、PT-07-02/03、PT-09-13/14、PT-16-10/11`、S71B 深度 `PT-15-10、PT-09-15/16、PT-16-12/13、PT-11-10`、安全轴 `PT-05-05/06/07/08、PT-06-02、PT-16-14`；规则 `R-PORT-01/02/03`、`R-SEC-03/04`。

1. **业务只写统一处理器/用例**：不碰 `req.socket`/流/框架私有对象、不自己 `res.end`；请求/响应、ctx（config/secrets/clock/ids/logger/auth/ports）由平台注入；`server.mjs`/`handler.mjs`/边缘入口只是薄壳，入口不放业务逻辑。
2. **禁止进程级可变状态**：模块级不存用户数据/会话/计数/缓存/锁；会话、幂等键、锁、队列、任务进度、缓存一律外置 store/cache/queue；进程内缓存只能做可失效的性能优化，多实例并发不靠单进程内存锁。
3. **本地盘/本地 SQLite 不能是业务必需**：文件走对象存储，SQL 走远端库/HTTP DB 适配器，只有 KV 的平台改查询模型或换常驻/外部库；确需 Node-only 能力显式声明 `requires.runtimeNode` → 只能常驻，构建期其他目标 fail-fast 并给替代。
4. **禁隐式定时器/后台线程/fire-and-forget**：长任务/定时/批处理统一 outbox/任务记录（同事务）→ 返回 → 外部 cron/调度器或 `/tick` 触发同一业务代码；带幂等键、租约/去重、可重试、进度外置、分段批处理；本地用 dev runner 模拟触发。
5. **幂等/重试/超时/冷启动**：写操作幂等（idempotency-key/唯一约束/版本号乐观锁）；大请求拆小步可续跑；连接/客户端惰性可重建；模块顶层不读大文件/不建表/不探 schema；迁移独立步骤，不每请求探测；函数模式健康检查走 `/health` handler 不自行 listen。
6. **运行时 API 白名单与垫片**：业务层禁直接 `node:*`/`fs`/`path`/`child_process`/`net`/`worker_threads`/`process.env`/原生依赖；hash/编码/随机/时间/timer/env/日志走 ctx/平台垫片（热铁盒缺 crypto/Buffer/TextEncoder/setTimeout 是既有实例）；配置密钥只从 ctx.config/运行期/构建期注入；上传大文件走签名直传对象存储。
7. **保证转得过去**：统一运行契约 + 入口生成器（常驻/函数/边缘）+ 平台垫片 + 目标平台画像（provides/limits/入口/放置/配置生成/探针）+ **三形态契约测试**（同一套业务测试跑 T0 浏览器、T1 函数模拟（冷启动+隔离模块实例+无本地盘+无端口+并发实例）、T2 常驻，边缘更严模拟，含重复投递/超时/多实例并发/重试负例）+ dev 可切函数模式模拟 + 静态门禁（禁 import/process.env/本地盘/定时器/可变状态基线只减不增，人工清单兜底）。
8. **复杂系统拆分配方**：可移植轻接口核心（请求级无状态、短事务、写 outbox）+ 外置重活（worker/队列/定时触发器/批处理/对象存储/外部库）；同步链短、异步链长；跨多步强事务、长连接/WebSocket、重 CPU、原生依赖、必需本地盘/SQLite 属于“必须常驻或外置”。

### 运行阶梯、用例元数据与各层规则（S71B 深度）

1. **运行阶梯按最低等级放**：T0 端侧（浏览器/静态、IndexedDB、端侧计算、离线）→ T1 请求级服务端（云函数/边缘，无状态单请求有界）→ T2 常驻服务（长连接/流式、本地盘/SQLite、后台循环/重 CPU/原生依赖）→ T3 专用外部服务与作业（远端 SQL、缓存、KV/对象存储、队列、搜索、邮件/支付/AI 网关、定时触发）。口诀：能 T0 不放 T1、能 T1 不做 T2、能托管不自建；低等级代码可在高等级运行，反向不行。
2. **事务不自动升 T2**：单库短事务由远端数据库内部裁决，留在 T1 + T3；跨多步长事务/进程态协调才上 T2 或外置 Saga。升 T2 的真触发是长连接/流式、本地盘/SQLite 必需、常驻循环、超限 CPU/内存/时长、进程态、原生二进制、目标平台缺 API 且垫片不可补。
3. **运行自由度 + 开发只写业务契约（S71D/S72 对齐）**：语义内核一份、运行实现任选；六概念 Core/Port/Adapter/Capability Profile/Projection/Deferred Effect；**具名能力键**（`compute.location/background/cpuMs/memoryMb/wallClockSec`、`storage.persistent/quota/itemMaxBytes`、`network.outbound/inbound/outboundConcurrency/subrequests`、`realtime.duplex`、`secrets`、`collab.crossDevice`、`integrations.external`、`trust.model`、`artifact.maxBytes`、`render.host`、`browser`；数值为数字或 `null` 未实测；G0–G6 是 Tier Preset 预设组合）；**开发契约 v1 12 条**（唯一正本 `development-contract.md` + 4 份 Schema manifest/use-case/entity/policy；含核心纯净、端口技术中立、数据契约单一源、用例 10 项、延迟效果显式、策略单一源、界面只依赖视图模型、清单只写意图、配置凭据分离、测试在端口层、可观测隐私、演进兼容）；**端口技术中立**（`DocumentStore`/`BlobStore`/`IdentityProvider` 等，HTTP 是适配器协议）；**外部服务三分法**：① HTTP(S) 请求-响应全联网档 `tier-independent`（`network.outbound=true`），② 浏览器原生长连接客户端看 `realtime.duplex`，③ 入站 webhook/原始 TCP/SMTP/AMQP/服务端长驻/队列消费需 `network.inbound`/`compute.background` 服务端承载；**档位只约束本地能力/网络/信任模型**；用例开发写 `id/uses/permission/scope/transaction/idempotent/consistency`；`minTier/requires/authzModel/tenantKey/audit/credentialExposure/fallback` 由平台按 `uses` + 操作语义 + 目标档派生并写回派生清单；构建与测试同读，**默认不裁剪任何模块/用例**——平台按全档位适配器“实现格”为每个用例选实现或延迟实现（`exact/local-equivalent/deferred/approximated`；本机集合/local-realm/local-policy/本机队列/outbox/数据包交换/进程内 rpc），保留功能与页面入口；只有物理无配方或用户显式范围裁剪才门控；缺配方列平台缺口。
4. **各层都守可移植（A–H）**：A 呈现 SSR-safe（渲染不碰 window、输出确定、水合一致）、计算端侧优先、数据只走 A06、壳/令牌与运行等级解耦、a11y/WCAG 2.2；B 统一 Request/Response/ctx/校验/错误/requestId/幂等键，CORS-Cookie-Bearer 由画像生成；C 纯用例、注入 clock/ids/rng/logger/config/secrets、无模块状态/隐式定时器、副作用走端口、声明事务边界；D 数据契约唯一源、适配器能力声明、客户端/服务端同契约互证、游标分页、乐观锁、租户键、离线 outbox+冲突策略、迁移独立幂等；E 事务性 outbox、幂等消费、租约/可见性超时、退避重试+死信、进度外置、分段续跑、外部触发、worker 与 tick 同一代码；F 认证授权审计在纯业务链、密钥只在服务端、直连中心库靠服务端裁决/RLS/短令牌并说明边界；G 交付投影；H 令牌四层、无头内核多宿主薄绑定、壳契约与运行等级无关、CSR/SSR/水合共用 VNode。
5. **交付投影流水线**：解析交付档/能力向量 → 按用例/端口汇总 maxTier 与能力 → 实现格求解（默认不裁功能；空且无替代列平台缺口）→ 自动绑定降级适配器 → 生成入口/目标配置/客户端适配器绑定/统一待同步状态组件 → 出段清单与内容指纹 → 跑三形态+降级实现冒烟+权限测试 → 出功能×档位降级实现表、平台缺口与风险告知。细节与“门店月结报表”T0/T1/T3 端到端走查见 `platform/contracts/D08_port/contracts/runtime-portability.md` §零、§三-B、§4.7。
6. **行业对标**：Ports & Adapters/六边形、Clean/Onion、DDD Bounded Context、C4、Twelve-Factor、AWS Well-Architected Serverless Lens、Transactional Outbox/Idempotent Consumer/Saga/CQRS、Local-first、Jamstack/Islands/Progressive Enhancement、multi-target build（Nitro/Hono runtime presets/Serverless providers）、capability manifest、fitness functions、Policy as Code、W3C Design Tokens/WCAG 2.2/ARIA APG、ADR。

### 安全投影：信任模型匹配 + 平台处理 + 运行环境风险告知（S71C）

> 唯一正本：`platform/contracts/D08_port/contracts/security-projection.md`；数据源/认证/交付矩阵与 ADR-0055 安全轴已互链。

1. **信任模型匹配**：本机单机档（G0/桌面）信任设备所有者——`local-realm + local-policy` 是一等合法实现（多操作员/防误操作/本机数据分隔，数据在 IndexedDB，口令平台垫片哈希），不防拿到设备的人；共享在线档（G1–G6）才要求 `server-policy` 或 `db-rls-policy`（或预签名 `token-scope`）。端侧权限在本机信任模型下就是本机权限；在共享信任模型下只是体验层。
2. **数据端分级是事实**：L0 无安全（MySQL/PG 账号、Redis、对象存储 key、Turso 单库 token）→ L1 粗粒度 → L2 原生 RLS → L3 BaaS；Turso 属 L0/L1 无 RLS。**外部①类 HTTP/API 服务（Turso/MySQL HTTP Data API/OSS/Auth API/任意 REST）环境无关（`tier-independent（要求 network.outbound）`）**：静态浏览器与 G1–G6 共用同一适配器，不按档换/不降级；静态直连可运行，无 RLS 只说明事实，需要行列级隔离时平台选服务端/每用户令牌/BaaS 规则或出告知由使用人决定；静态直连 + 用户令牌 + RLS 是 **L2 一等公民**（Supabase 官方模型：publishable key 可公开，service/secret key 仅服务端）；纯静态本机权限是 UX 级、不冒充分享数据安全；离线/无出站才本机集合 + `local-policy` + outbox/数据包交换。
3. **开发只写业务契约**：业务语义三问（数据是否多人共享？是否跨设备/离线？是否需要公开 SEO 页？）；`permission/scope/uses` 与“意图 + 状态机 + 端口调用 + outbox/幂等”开发写；`minTier/requires/authzModel/tenantKey/audit/credentialExposure/fallback` 与授权适配器（local-policy/server-policy/db-rls-policy/token-scope）全部平台派生；开发不写裁决点、不写兜底、不写降级逻辑；谁裁决不问开发者；界面用平台统一“待同步/离线”状态组件，不写平台分支。
4. **R1–R5 平台处理，不做安全硬拒绝**：R1 运行环境风险告知（凭据进入哪些文件/变量/位置、能做什么、后果、仅可信环境建议、可选服务端代理/云函数档/RLS 库），不阻止构建/部署、不强制裁剪、不要求改代码；R2 本机数据+本机权限→直接支持；R3 纯静态无 RLS 按用户控权→直接支持（可运行；说明无 RLS/用户级令牌，需要行列级隔离平台选服务端/每用户令牌/BaaS 规则或出告知由使用人决定；离线/无出站才本机集合+local-policy+outbox）；R4 无服务端+共享数据→直接支持（可运行；外部①类 HTTP 环境无关，按需隔离方式/告知；离线才本机 tenantId 分区+数据包交换，入口全保留）；R5 会话/授权由画像生成（本机 local-realm / 同源 Cookie+CSRF / 跨域 Bearer / JWT+外置会话表，禁进程内）；R2–R4 不裁模块/用例。只有物理无任何降级配方才列平台缺口，或用户显式选择部分模块才范围裁剪。
5. **组合推演法**：列轴 → 笛卡尔积标平台处理方式（直接支持/降级实现（默认不裁功能）/需更高档位/平台缺口：缺降级配方）+ 风险告知 → 每个降级实现/高档位/缺口落平台适配、降级配方与告知规则 → 红队“在对应信任模型下用户能绕过谁” → 历史项目套验（TKB-官网/家居站/进销存/headless-shell/主控台）。
6. **平台缺口（归 S72/S74/S77/S80）**：热铁盒出站 HTTP 实测；Turso/Supabase/PostgREST HTTP 适配器；垫片 HMAC/SHA-256/base64/TextEncoder；统一 `authorize` 中间件（local/server/rls 共接口 + 一套策略 DSL）；local-realm/local-policy/local 集合/in-process rpc/本地索引/本机队列/记账模拟/outbox-notify/ledger-pending-sync/data-package-sync/on-open-catchup/local-audit 等降级实现；越权测试矩阵；S80 增“纯静态本机多账户权限”一等样板与连锁门店 G0 25 项功能降级实现走查。

### 能力阶梯 G0–G6 与可调转开发标准（S71C 修订）

- 开发时不选整体交付档：G6→G5→G4→G3→G2→G1→G0 只在构建投影换适配器/画像/入口配置与降级实现配方；任何档位 **0 人工改码**，**默认不裁剪任何模块/用例、保留功能与页面入口**——同一功能不同实现方式（本机集合/local-realm/local-policy/本机队列/outbox/数据包/进程内 rpc），保真度变化由平台统一“待同步/离线”状态组件呈现；只有物理无配方或用户显式范围裁剪才门控；缺配方列平台缺口。
- 反向升档预留：`userId/tenantId/version/syncState` 字段、数据只走端口、纯函数计算、outbox/幂等从第一天；G0 降级实现向上“接通”为完整实现（只加适配器/作业/外置服务），不在业务补进程态。
- 换挡报告为**功能 × 档位降级实现表**（实现方式 + 保真度 + 用户可见变化，如“待同步”角标）+ **平台缺口（缺降级配方）** + **运行环境风险告知**；仅显式范围裁剪才列范围裁剪；`Git diff` 为空（只变产物）、`modules/` 与 `shared/ui/` 摘要跨档一致（R-PORT-04）；G0 保留模块全部用例有本地实现与页面入口；平台缺口为 0 才可声称全档位支持。
- 标准目录 `modules/business/<module>/{domain,usecases,ports,policy,pages}`、`adapters/<port>/<impl>.mjs`、`deliveries/g*.json`、`shared/ui`；入口→用例→领域/端口，业务不 import 适配器；写作八条见 §三-E。
- **三方契约与构建期适配器投影（§零-C；S71D 纠错）**：开发只写开发契约 v1 12 条（唯一正本 `development-contract.md` + 4 份 Schema；含“意图 + 状态机 + 端口调用 + outbox/幂等 + 交付语义/幂等键/保序/冲突策略五选一”，不写降级逻辑/平台分支）；构建选场景与 Capability Profile → **构建期适配器投影（Composition Root Projection，`project.mjs`）**生成 composition root + 适配器清单 + 报告，**平台不重写业务代码、默认不裁功能**；`project.json` v2 多实例（无默认库/认证）；用例写 `uses/permission/scope/transaction/idempotent/consistency`（另 `delivery/idempotencyKey/ordering/conflictPolicy`）；跨 store 只走 outbox/read-model/compensation；`authorize` 同接口（local-policy/server-policy/db-rls-policy）一套策略 DSL、禁 `if(role)`；服务间走 rpc 端口、低档位改绑 in-process；`ctx.capabilities`/`CapabilityGate` 退化。转换编译器按全档位适配器目录（§0-C.6，每格降级实现配方）输出 `conversion-plan.json` + `conversion-report.md`（功能×档位降级实现表 + 平台缺口：缺降级配方 + 运行环境风险告知），支持多交付档并存；连锁门店 G0 25 项功能降级实现走查见 §0-C.7。

### 六步选择卡（小白向导，S71 修订版）

**开发阶段只保留一条：前后端分离开发，不再问拓扑/载体**；**把「选形态」挪到构建/交付档**。六步是：① 选前端（静态网页应用默认 / 公开 SEO 页按需预渲染或 SSR / 桌面壳后续）→ ② 选后端需求（不用 / 需要后端模块；**云函数、常驻还是边缘到第 4 步构建时再选**）→ ③ 选数据（本机 IndexedDB / 中心数据库 / KV 或对象存储 / 第三方 SaaS；多人共享建议配后端裁决，单人本机可不配后端）→ ④ **选交付/构建投影形态与目标平台（构建时选，不在开发时选）**：纯前端 / 前端+后端（云函数·目标平台 / 常驻·同机或异机 / 边缘），平台自动生成包、部署单元、同源/跨域、CORS、Cookie/Bearer、入口/密钥/上传布局；用户不用懂这些词 → ⑤ 业务语义三问（数据是否多人共享、是否跨设备/离线、是否需要公开 SEO 页；谁裁决、有没有风险由平台派生并告知；本机多账户 local-policy 一等合法，共享档默认 server-policy/简单 CRUD 可 db-rls-policy；跨档降级默认不裁功能、走降级实现配方；凭据暴露只出运行环境风险告知，不阻断）→ ⑥ 选附加（离线/同步、性能预算、AI、集成、合规）。六步答案自动映射为画像、构建投影与目标配置；完整卡片与“常见答案→自动结论”见 `references/新项目接入与平台能力清单.md` 第零节及 `references/特性库.md` 第零-A 节。

技术落地按 7 步走：① 画像（把六步答案映射为 16 维取值，未声明标 `unknown`）→ ② 默认方案（开发恒定前后端分离；构建默认纯前端/浏览器运行时、SSR 可选、静态托管优先、适配器可插拔、计算前端优先；目标平台配置由构建生成）→ ③ 数据契约（先定 3 件影响数据形状的事）→ ④ 页面/壳（页面清单、五区壳槽位、VNode 页面模型、路由表）→ ⑤ 用例清单与信任模型（开发只写业务语义 `id/uses/permission/scope/transaction/idempotent/consistency`；平台派生运行/安全字段；做一次组合推演标平台处理方式+风险告知；先写测量计划，预算待实测校准，未测标未测）→ ⑥ 建骨架（`projects/<id>/project.json` 声明 `traits` / `systems` / 端口与适配器；**不含部署/平台差异**，目标平台/形态只在构建投影与目标配置选；开发态直跑源码）→ ⑦ 增量开发（业务卡 + 测试/门禁/基线；数据形状变了才回画像，其余平台侧配置后改）。

**开工前置只需定 3 件影响数据形状的事**：① 以后是否多人共享（是则预留 `user` / `tenant` / `version`）；② 数据量上限（小而有界用本地+前端计算，大或共享用 SQL/KV/搜索索引+服务端分页/下推）；③ 是否离线/有公开 SEO 页（预留本地队列与显式冲突 resolver；只给公开页标 SSR 可选开关）。**部署形态、拓扑、适配器、渲染宿主都可后改配置**（构建时由平台投影），不阻塞开工；开发阶段恒定前后端分离写一套代码。

**平台吸收 vs 项目真成本**：拓扑/载体/适配器/单包变两包/缓存压缩/CDN/SSR 开关由平台吸收，项目零改码；项目真成本只剩业务语义——数据共享的身份/归属/冲突与迁移、角色与数据范围规则、离线冲突策略、载体能力上限导致的查询模型调整。若“成本”其实是平台未接好的能力，先补平台卡，不摊给项目。

**交付分段与运行位置（一次构建一个制品，交付包后还有一道位置）**：`full-separated` 交付 `segments/web` 静态包 + `segments/api` 服务端包（同源同指纹、各自独立部署）；`client-only` 一个静态包；`full-integrated` 一个服务端包；`function` / `edge-function` 静态包 + 函数/边缘包（含 `handler.mjs`）。**交付包（构建分段）≠ 部署单元（传几次/是否同目录一次上传）≠ 运行位置（静态托管/同机常驻/异机常驻/云函数/边缘/浏览器本地）**；同目录上传不等于同一运行位置，两包同机也可反代同源。按 `PT-09-08`、`PT-02-03`、`PT-09-09`、`PT-01-02`、`PT-05-04`、`PT-03-05`、`PT-09-10` 逐项声明，完整 9 场景矩阵见 `platform/contracts/D08_port/contracts/delivery-runtime-matrix.md`，接入细则见 `references/新项目接入与平台能力清单.md`。

## 四、平台能力清单 / 项目前置清单（单列）

新项目或平台梳理前先读 `references/新项目接入与平台能力清单.md` 的这两张清单，避免靠追问才总结：

- **平台七部件（S71D/S72 对齐）**：端口契约库（技术中立 + 端口一致性套件 id + 降级语义 accepted_pending/queued/readonly）、适配器目录实现格（本地/HTTP/长连接客户端适配器；外部①/②/③三分法；空=平台缺口）、档位画像库 Capability Profile（具名能力键+数值限制+探针 `profile-probe.mjs` 回填，未知 `null` 不猜）、构建期适配器投影（`project.mjs`，不改业务代码）、运行时 glue（入口薄壳/ctx/**Transactional Outbox**（at-least-once/稳定幂等键/仅按聚合保序/重试死信对账/冲突五策略+语义冲突权威端校验）/数据包/本地集合与事务/local-policy/待同步组件）、测试与门禁（`adapter-conformance.mjs` 每端口套件 × 档位矩阵含离线/恢复/冲突/重复投递；`portability-analyze.mjs` 静态分析与迁移评分；同源多档 diff=0、降级冒烟、策略测试；无安全阻断）、三类报告（功能×档位实现表+保真度+用户可见变化；风险告知+升级选项；平台缺口）。功能不消失靠延迟效果+端口降级语义+状态机，不靠逐功能特例；安全配 L2 一等公民+升级选项（短时用户令牌/OIDC+PKCE/代理函数/列加密/allowlist/换 L2 库）。
- **平台能力清单**：逐项标「已具备（附证据路径）/ 部分具备 / 完全未具备 / 实验态」，覆盖目录与系统边界、五拓扑×六载体、分段构建/锁/发布台账、五区壳与页面模型、VNode/SSR/hydrate、端侧 A03–A09、数据/认证端口、运行支撑与门禁；**不要把“方向”写成“已具备”**（当前真实缺口：缺构建目标/目标平台画像配置生成器、缺纯前端产物默认、薄入口 server.mjs↔handler.mjs 未端到端、C05 仍把 SSR 渲染与后端焊死；S71C 已修订可移植契约（开发只写业务契约、全档位降级实现配方目录、功能不消失默认不裁、0 人工改码、风险告知）+ 安全投影契约/静态门禁/三形态契约测试/安全投影契约测试与连锁门店 G0 25 项功能降级实现走查，但宿主入口生成器、平台配置生成器、平台垫片、dev 函数模式模拟、T0/T1/T2 真实模拟接线、热铁盒出站实测、Turso/PostgREST HTTP 适配器、统一 authorize 中间件与真实越权矩阵、降级实现合成器尚未落地（归 S72/S74/S77/S80）；以 S71 执行卡审计为准）。
- **项目前置清单**：项目侧必须提供的只有业务输入（用户与共享需求、数据规模、离线/SEO、角色与数据范围、外部服务与密钥来源、合规/PII、上线环境与验收人）；其余拓扑/载体/适配器/CDN/压缩/SSR 开关由平台给默认并后改配置。

## 五、推演流程（开工顺序）

1. **收集输入**：用户口述、产品/交付要求、合规要求、数据规模、部署环境、客户运维条件、旧项目参照。每条输入标来源；没有来源的填 `unknown`。
2. **填画像**：按 16 维度逐条落到原子特性值（如 `PT-11-01=browser-first`、`PT-11-02=off`、`PT-03-01=memory/sqlite+remote`），产出 `<project>/project.json` 的 `traits` 字段或项目 ADR。
3. **查特性库**：对已声明值读 `特性库.md` 的取值/默认、行业对标、落地物与验收判据；对未声明维度逐项确认口径，不能空着当默认。
4. **展开全层影响**：用 `特性到层影响矩阵.md` 找到受影响系统与层（15 系统 / 83 层，含 AI、治理、质量、开发者门户等非运行时系统）；逐层标注「必答问题 / 产出 / 判据」，区分默认沿用、必须新做、暂不适用。
5. **叠加行业最优**：按 `industry-best-practice` 逐层对标行业术语/标准，说明「我们采用什么成熟做法、差距在哪、为什么取舍」，不临时自创叫法。
6. **定验收与边界**：每条决定给契约/实现/测试/门禁或技术债（含触发条件）；跨系统或存在争议的写 ADR（如 ADR-0055 待拍板问题）；超出本批执行范围的写执行卡拆分，不顺手改运行时代码。
7. **复核与冻结**：改动画像/特性库后重跑影响矩阵与相关门禁；验证文档/承载点/门禁一致，记录命令与结果。

## 六、输出格式

一次完整推演至少产出五块，缺一块视为未完成：

```text
项目特性画像（16 维 → 原子特性取值，逐条标来源/unknown）

影响系统与层（按软件目录真实系统/层码；覆盖全量 15 系统/83 层；每层写 必答/产出/判据）

特性 → 行业最优对照（行业叫法/标准 | 本项目目标形态 | 现状证据 | 差距 | 取舍）

落地清单（契约 / 实现 / 测试 / 门禁 / 技术债（触发条件） / ADR（争议项））

验收命令与结果（未测/未验证项明确标出）
```

写方案/执行卡时引用原子特性编号，不复制整张表；项目画像变化时先改画像正本，再让影响矩阵与下游文档引用它。

## 七、落到执行卡 / ADR / 技术债

- **执行卡**：写清「要解决的问题、用到的原子特性编号、影响系统/层、本批交付、不做范围、验收命令」。跨多系统或需分阶段的，拆成有依赖顺序的卡，不把整平台一次塞进一张卡。
- **ADR**：架构方向有争议（如 SSR 是否升为默认、静态段如何压缩、C05 宿主是否解耦）时，指向 ADR 讨论稿/决策记录，不在卡片里偷拍板。
- **技术债**：当前不做但会累积风险的，登记 `platform/governance/J02_docs/技术债台账.json`，写明现状、触发条件、负责人、风险接受人、到期；有争议的决策指向 ADR-0055 待拍板问题。
- **契约/门禁**：特性选了「必须有」的，要落到对应契约、测试与门禁；门禁必须能对真实行为出红，不能只查文档关键字。

## 八、红线

- 不得编造历史项目证据：每条特性要么能落到旧项目实读证据，要么标「kaiwu 新增需求」（含日期/口述来源）。
- 不得一套编号两处维护：原子特性编号只在 `特性库.md` 定义，矩阵、画像、执行卡、其他技能只引用。
- 不得用 `unknown` 糊弄：画像里 `unknown` 只能表示「尚未声明」，必须列出待确认问题与默认影响；不能写成已实现。
- 不得只覆盖主要系统：全平台梳理必须逐系统/逐层核对（可标不适用，但要给原因）。
- 不得在特性推演阶段顺手大改系统实现；本技能只负责定画像、对标、验收与拆分卡，施工另行开卡。
- 不得在开发阶段把部署形态/平台写进业务代码或页面（不得出现 `if 云函数/热铁盒/SSR/环境` 分支）；开发恒定前后端分离，形态选择只在构建投影/目标平台画像，且配置由平台生成。
- 不得以“现在跑常驻”为由违反开发期可移植红线（进程状态、本地盘/SQLite 必需、隐式定时器/fire-and-forget、直调 Node API/process.env、顶层重 I/O）；违反即构建期/静态门禁拦截，存量基线只减不增。
- 不得把库级 token/service_role/第三方密钥放进前端或静态包；不得把“前端隐藏”当授权；不得对无 RLS 的数据端（如 Turso）写纯静态按用户控权的方案（R1–R5 构建期拦截）；不得同时让两处裁决互相打架（混合多后端须唯一权威）。