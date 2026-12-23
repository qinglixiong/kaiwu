# 运行时与可移植契约（D08 端口 · 执行模型差异、开发期可移植红线、可转/需换/不可转与三形态验证）

状态：新增（S71B-PORTABLE；2026-12-23 用户要求补齐“为什么能转、常驻开发也必须守什么规矩、平台怎么保证转得过去”全链条）。本契约是开发期可移植红线的唯一正本；不改变 `ADR-0055` 的 `proposed` 状态，不改运行时业务代码（平台侧入口生成器/垫片/函数模式模拟接线归执行卡 S77，静态门禁与三形态契约测试在本批落地）。

配套契约与文件：
- [`build-delivery.md`](./build-delivery.md)：一次构建一个制品、分段/指纹/锁与构建投影（轴 A）。
- [`delivery-runtime-matrix.md`](./delivery-runtime-matrix.md)：交付包 × 运行位置 × 部署单元/同源会话/外部数据位置（轴 A/B/C 与 9 场景）。
- [`deployment.md`](./deployment.md)：五拓扑 × 六载体 provides/limits 与适配器兼容性判定。
- 规则：`platform/governance/J03_rules/规则清单.md` 的 `R-PORT-01`～`R-PORT-03`；静态门禁 `platform/governance/J03_rules/门禁/检查可移植红线.mjs` 与基线 `platform/governance/J03_rules/门禁/可移植红线基线.json`；三形态契约测试 `platform/contracts/D08_port/tests/runtime-portability-contract.test.mjs`。
- 特性：`PT-01-06`、`PT-01-07`、`PT-07-02`、`PT-07-03`、`PT-09-13`、`PT-09-14`、`PT-16-10`、`PT-16-11`（见 `platform/governance/J04_skills/技能/项目特性/references/特性库.md`）。

一句话：**开发只写开发契约（业务/端口使用/策略声明/测试，不写形态、不写裁决点、不写 fallback）；构建选场景与保留范围；平台自动裁剪、替换、生成门控与入口，任何档位 0 人工改码交付。平台报告只分自动替换/自动裁剪/平台缺口三类，缺口进平台待办，不推给项目改业务。**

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
| `minTier` | **平台派生** | 从 `uses` 类别 + 操作语义（写/事务/文件/定时/长任务/实时）推导所需运行等级 T0–T3 |
| `requires` | **平台派生** | 端口实例所需能力并集（storeKinds/auth/files/scheduling/streaming/idempotency/transaction/maxDuration/maxPayload/runtimeApis） |
| `authzModel` | **平台派生** | 按目标档 + 数据端：G0 → `local-policy`；G3/G4/G6 → `server-policy`；G1 RLS → `db-rls-policy`；公开只读 → `token-scope` |
| `tenantKey` / `credentialExposure` / `audit` | **平台派生** | 从数据契约/策略文件/目标档推导；`service-key` 永不进客户端产物 |
| `fallback` | **平台目录默认（不写进用例）** | 按端口类别默认：外部集成→记账/模拟或禁用；搜索→本地索引；定时→打开/手动；队列→本机队列；实时→本机广播并裁跨机；文件→OPFS；等 |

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

平台派生（G4）：`uses` → `minTier:T1?`/`requires`、`store:orders→Postgres`、`integration:pay→真实适配器`、`policy→server-policy`；G0 单机版：`store:orders→IndexedDB 命名集合`、`integration:pay→记账模式`、`policy→local-policy`、`session→local-realm`；若 G0 保留范围不含 `orders`，该用例自动裁剪并生成门控。

### 0.4 构建期汇总与平台处理（不报开发者错；不设改码清单）

- 构建读取派生清单（开发字段 + 平台补齐的 `minTier/requires`），汇总 `maxTier = max(minTier)` 与能力并集，与目标画像 `provides/limits` 比对。事务只合并到数据库能力；`transaction` 不自动升 T2。
- **平台自动处理**：目标档不支持的用例 → 自动裁剪该用例（模块全裁则模块不进）；可替代端口 → 按全档位适配器目录（§零-B/§零-C.6）自动换本地实现/记账模拟/本地索引/本机队列/进程内 rpc；页面/路由/菜单由平台生成的能力清单门控（默认置灰 + 系统说明），不是白屏、不静默降级。
- **平台缺口**：目标档某端口/安全适配器在目录中无默认实现 → 输出“平台缺口清单：端口 X 在档位 Y 无默认实现”，进平台待办补适配器；不改业务代码、不要求开发者改。
- 项目级 `sharing` 语义（`local | shared | multi-tenant`）与 `offline` 用于自动裁剪并标注“单机版”（共享/多租户模块出 G0 单机版时自动裁掉）；这是裁剪结果，不是安全否决。
- 目标画像未实测能力标 `unknown`，不得当作 `provides`。派生安全字段与授权模型同 [`security-projection.md`](./security-projection.md) §二/§三。

## 零-B、能力阶梯 G0–G6 与调转链路（整体交付档位；开发时不定形态，只把调转成本降到最低）

T0–T3 描述单个请求的运行等级；G0–G6 描述一个项目的整体交付档位。开发阶段不选 G 档：业务/页面/用例按本契约纯化并只依赖端口，G 档由构建投影时“换适配器 + 换目标画像 + 重新生成入口/配置”决定。档位从高到低：

| 档位 | 名称 | 运行形态 | 数据/状态 | 典型载体 |
|---|---|---|---|---|
| **G6** | 全能力一体常驻 | 单进程常驻，页面+API+认证同源 | 本机持久盘/本地 SQLite；会话在进程或本地文件 | `full-integrated`（VM/容器/本机/PaaS） |
| **G5** | 常驻分离 | 静态前端 + 常驻 API（同机反代或异机跨域） | 可仍用本机库/盘；服务端会话 | `full-separated` 两包 |
| **G4** | 常驻 + 全外置状态 | 常驻只算不存，可多实例水平复制 | 远端 DB/对象存储/缓存/队列/会话全外置 | 容器/PaaS/多机 |
| **G3** | 请求级云函数 | 静态 + 请求级无状态函数（同源热铁盒或跨域云函数） | 远端 DB/KV/对象存储；JWT 或外置会话表；`/tick` 外部触发 | 热铁盒 `.node.js` / Lambda 类 |
| **G2** | 边缘函数 | 静态 + 边缘函数（API 更窄） | HTTP 数据端；无 fs/SQLite；包体/CPU 更小 | Workers 类 |
| **G1** | 纯静态 + 托管 BaaS | 无自写后端 | BaaS 数据（RLS）+ Auth + Storage；库策略裁决 | 静态 + Supabase/Firebase/PocketBase 类 |
| **G0** | 纯静态本机 | 无后端、无共享库 | IndexedDB/OPFS；本机账户（local-realm）+ 本机角色（local-policy）；可单机多操作员 | `client-only` 静态/本机打开/桌面壳 |

### 0-B.1 降档链路（保留 / 换掉 / 会断 / 接缝 / 平台动作 / 0 人工改码）

| 换挡 | 零改动保留 | 必须换（适配器/画像） | 会断的能力与处置 | 依赖接缝 | 平台动作 | 平台处理（0 人工改码） |
|---|---|---|---|---|---|---|
| **G6→G5** | 全部业务/页面/库 | 部署布局拆静态包+API 包；反代同源或跨域 CORS/Bearer | SSR 若在 API 进程仍可用；Cookie 改跨域或走反代 | 页面不依赖同进程渲染；API 基址由画像注入 | 生成两包、反代/CORS、凭证模式 | **0 人工改码**（只改交付档） |
| **G5→G4** | 全部业务/页面 | 本机 SQLite/文件/会话/缓存 → 远端 DB/对象存储/外置会话缓存；进程内锁 → DB 约束/乐观锁 | 本机盘、SQLite、单实例内存、进程内锁 | 数据/文件/会话/缓存全走端口；无模块状态；写带版本/幂等键 | 选适配器、迁移脚本、连接/密钥注入、健康检查 | **0 人工改码**（换绑定+迁移） |
| **G4→G3** | 全部用例/页面/契约 | `server.mjs` → 平台生成 `handler.mjs`；连接池→无状态 HTTP/短连接；会话→JWT 或外置表；cron→`/tick`；WebSocket→外置实时/轮询 | 常驻进程、长连接、超时/内存单请求、本地盘、进程内定时、缺 Node API（热铁盒无 crypto/Buffer/timer） | 薄入口、无进程态、outbox+tick、幂等、垫片、请求有界 | 生成函数入口/垫片、自动拆批/外置触发/平台缺口清单 | **0 人工改码**（超长请求自动拆批 tick） |
| **G3→G2** | 业务/页面 | Node 垫片→Web API/平台垫片；仅 HTTP 出站；包体收紧 | Buffer/部分 crypto/Node timer/大包体/长 CPU；直连 TCP 库不行→HTTP 数据端 | 统一垫片；HTTP 数据适配器；无 TCP 驱动 | 禁引擎校验、包体/CPU 预算检查 | **0 人工改码** |
| **G3/G2→G1** | 页面/纯领域 | 自写 API→BaaS SDK/HTTP；认证→BaaS Auth；授权→RLS/规则；文件→Storage 策略 | 服务端密钥调用、多步事务、复杂业务规则、第三方集成须裁掉或保留最小函数；模型须适配 RLS | 策略声明不绑裁决点；业务无“只有服务端能做”的隐含假设 | 校验数据端 L2/L3 + 每用户令牌；裁掉非 RLS/复杂模块并门控；越权测试 | **0 人工改码**（自动裁剪/替换，功能缩水） |
| **G1→G0** | 页面/纯领域 | 远端数据→IndexedDB；Auth→本机账户/免登录 | 多人共享、跨设备同步、真实支付/邮件消失；本机多操作员（local-realm+local-policy）保留 | 数据端口；预留 `userId/tenantId/version`；纯函数计算 | 生成静态包；本机适配器绑定；输出裁剪/失去功能清单 | **0 人工改码**（自动裁剪到单机版，功能降级） |

**反向升档（G0→G6）的预留要求**：实体第一天带 `id/userId/tenantId/version/createdAt/updatedAt`（可空）；数据只走端口、页面不直接调 IndexedDB；计算写成纯函数；写操作从第一天带幂等键与 outbox/任务记录；策略声明不绑裁决点（平台可切 local-policy/server-policy/db-rls-policy）；外部调用全收进端口；入口永远是平台生成的薄壳。升档只许“加适配器/加作业/加外置服务”，不得把临时状态、隐式定时或平台 API 写进业务。

### 0-B.2 关键能力 × 档位矩阵

| 能力 | G6 | G5 | G4 | G3 | G2 | G1 | G0 |
|---|---|---|---|---|---|---|---|
| 页面渲染 | SSR/CSR | CSR(+预渲染) | CSR | CSR 静态前端 | CSR | CSR | CSR |
| 会话 | 进程/文件会话+Cookie | 服务端会话 Cookie/Bearer | 外置会话表或 JWT | JWT 或外置会话表（禁进程内） | JWT | BaaS 会话/JWT | 本机口令/无 |
| 权限裁决 | 服务端 | 服务端 | 服务端 | 云函数服务端 | 服务端或库 RLS | 库 RLS/规则 | 端侧（本机可信） |
| 业务数据 | 本地 SQLite/文件 | 本机或远端库 | 远端 DB | 远端 DB/HTTP Data API/Turso | HTTP 数据端 | BaaS(RLS) | IndexedDB |
| 文件 | 本地盘 | 本地盘/对象存储 | 对象存储 | 对象存储签名直传 | 对象存储 | BaaS Storage | OPFS(小) |
| 定时 | 进程内 cron | 进程内 cron | worker/外部 cron | 外部触发 `/tick` | 外部触发 | BaaS 定时/外部 | 无（打开时算） |
| 长任务 | 进程内 worker | worker | 独立 worker/队列 | outbox+tick 分段 | outbox+tick | 触发器/外部函数 | 端侧分片（有上限） |
| 长连接 | WebSocket 进程内 | WebSocket | 独立实例/粘性 | 外置实时服务/轮询 | 平台能力 | BaaS Realtime | BroadcastChannel（同机多标签） |
| 重 CPU | 进程内 | 进程内 | 独立 worker | 外置或拆批 | 外置或端侧 | 端侧或外置 | 端侧 WASM/Worker |
| 缓存 | 进程内存 | 进程/外置 | 外置缓存 | 外置缓存/KV | KV/HTTP 缓存 | BaaS 缓存 | 本机内存/IndexedDB |
| 外部集成（邮件/支付/AI） | 服务端 | 服务端 | 服务端 | 服务端函数 | 服务端（若可用） | BaaS 函数/外部 | 不可（公开无密钥 API 除外） |

### 0-B.3 项目类型落点与低档下限（低于下限时平台自动裁剪、标注失去功能或列平台缺口）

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

> 判定口径：多数真实项目最低只能到 G3；G0/G1 适合公开内容、本机多操作员、单机个人或标准 CRUD。项目要求低于下限时，平台自动裁剪共享/强外部模块并在报告写明失去功能；若目录缺实现则列平台缺口，不报开发者错。

### 0-B.4 平台能力条款（把调转成本最低变成平台能力）

1. **端口插座库**：数据、认证、授权、文件、缓存、队列、邮件、时钟、随机、日志、配置、支付、AI 网关各端口有统一定义、契约测试与全档位适配器目录（§0-C.6，G0–G6 每格有默认实现或裁剪规则）；目录缺项=平台缺口，不得静默降级。
2. **统一 `ctx`**：`config / secrets / clock / ids / rng / logger / auth / ports` 只由平台注入；业务不自行取环境或连接。
3. **目标平台画像**：每个目标声明 G0–G6 档位上限与安全能力（processModel、persistentFs、nodeSqlite、outboundHttp、websocket、cronTrigger、npmDeps、crypto/encoding、时长/内存/包体上限、数据端 L0–L3）。
4. **构建投影引擎**：读 traits + 开发契约并由平台派生用例 `minTier/requires` → 自动选适配器/本地替代/裁剪 → 生成入口（`server.mjs`/`handler.mjs`/边缘入口/tick）与配置（API 基址、同源/跨域、CORS、Cookie/Bearer、密钥注入、路由重写、上传布局）→ 按保留范围裁剪并生成能力门控 → 出段清单/指纹/SBOM；目录缺项=平台缺口。
5. **换挡影响报告（验收硬口径）**：每次切档只输出 **自动替换 / 自动裁剪 / 平台缺口** 三类清单，并写明降级影响与失去的功能；不设“需改业务/改码清单”。
6. **“0 人工改码”门禁（升级原换挡 diff 归零）**：同一提交不改源码可构建所有选定交付档与保留范围；构建前后 `git diff` 为空，`modules/` 与 `shared/ui/` 摘要跨档一致；只允许 `deliveries/`、适配器绑定与生成产物变化；平台缺口非 0 不得声称全档位支持。
7. **全档位三形态测试 + 权限测试**：业务契约测试在每个目标档位跑（常驻/函数模拟/边缘/纯前端模拟）+ 降级冒烟；G0 跑 local-policy 本机多账户测试；共享档跑 server-policy/RLS 越权回归。
8. **脚手架**：只生成业务骨架 + 策略声明 + 端口使用 + 能力中立页面 + 测试；用例元数据留空由平台分析填充；`deliveries/g*.json` 只命名场景与保留范围。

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
- **验收检查点**：多档 `deliveries` 与保留范围可构建；0 人工改码（源码 diff 为空）；门禁 0 违规；三形态+降级冒烟+本机/服务端/RLS 权限测试全绿；平台缺口为 0 才可声称全档位支持。
- **存量差距（记入 S80，不本批改代码）**：`projects/storefront/server.mjs` 现 116 行，把 `products.list`/`orders.save` 等业务动作写在入口并用 `ctx.db` 读 `data/*.json`；标准路径是业务动作迁入 `modules/business/*/usecases/`、数据读走端口适配器进 `adapters/`、入口变薄壳。S80 样板/迁移卡按此整改并保留行为测试。


## 零-C、开发契约 × 构建选择 × 平台自动化（任意档位 0 人工改码）

### 0-C.1 三方叠加与目标（S71C 修订）

- **开发只写开发契约**：领域/用例/页面、端口使用（`uses` 命名实例）、数据契约、声明式业务策略（角色/权限/数据范围/字段脱敏）、能力中立界面、测试。开发**不思考**部署形态、云函数/常驻、授权裁决点、降级策略、目标平台。
- **构建选场景**：选交付档（G6–G0）+ 保留范围（clients/modules/routes）+ 目标画像；`deliveries/` 只命名场景与保留范围。
- **平台自动化**：裁剪 = 构建期平台处理（允许平台生成/裁剪代码，不是人改）；平台换适配器、生成本地实现/门控/入口/配置、跑测试、输出报告。**任何档位 0 人工改码**是硬目标：只要按开发契约写，构建前后同一提交不改源码即可交付；做不到的记为**平台缺口**（平台待办补适配器），不推给项目改业务。
- **平台报告只有三类**：**自动替换**（换适配器/本地实现/进程内合成）、**自动裁剪**（用例/模块不进该档并生成门控）、**平台缺口**（目录缺实现，进平台待办）。不再有“改码清单/需改业务”一栏。
- **能力门控**：平台按包含/裁剪清单生成 `ctx.capabilities` 与 `<CapabilityGate>`（默认置灰 + 系统生成说明“该功能在单机版未包含”）；UI 只按能力标识退化，不写平台分支。
- **度量**：0 人工改码达成率（选定交付档与保留范围内无需人改代码即交付）、平台缺口数、降级影响（裁掉/替换/失去的功能）。

### 0-C.2 项目清单 v2（多实例建模；无全局默认库/默认认证）

`project.json` schema v2：`clients / modules / services（模块部署分组） / stores[] / kv[] / files[] / search[] / identities[]（realm：SSO、设备令牌、会员 OTP、M2M、本机、管理员） / policies[]（RBAC、ABAC/门店范围、ownership、platform-admin、fieldMask 多模型策略文件） / integrations[] / capabilities / deliveries`。访问必须写实例名（`ctx.store('orders')`、`ctx.kv('redis')`），无默认库/默认认证。

| 建模面 | 规则 |
|---|---|
| 多源 | 每个 store/kv/file/search/integration 有 `name/kind/engine/authority/security`；用例 `uses` 点名；事务只在一个 store 内；跨 store 仅允许 `outbox` / `read-model` / `compensation`；本地+远端混合声明 `authority`、outbox、冲突策略；跨源 join 写成用例纯函数或读模型，不写进业务 SQL |
| 多身份/多权限 | `identities[]` 各声明登录方式/令牌形态/principal/租户键来源；策略统一走 `authorize(policy, action, resource)` 同一接口，多策略文件由平台按用例 `policy` 与目标档选适配器（`local-policy` / `server-policy` / `db-rls-policy`）；服务间调用独立 `service-token`；禁 `if(role)`；字段级权限由策略 `fieldMask` 声明、序列化层裁剪 |
| 多服务 | 服务只是模块部署分组；服务间只走 `rpc` 端口，实现分 `http`（跨服务）与 `in-process`（同进程）；低档位平台自动改绑 `in-process`（模块化单体），拆合守恒；模块边界=目录边界，不 import 对方内部文件 |
| 项目级语义 | `sharing: local \| shared \| multi-tenant`、`offline: true` 是业务事实，用于平台自动裁剪并在交付中标注“单机版”；不是安全否决 |

### 0-C.3 用例最小必写集（开发写业务语义）

| 字段 | 谁写 | 说明 |
|---|---|---|
| `id` | **开发** | 用例唯一标识 |
| `uses` | **开发** | 命名端口实例（`store:orders`、`integration:pay`、`queue:events`、`policy:backoffice`） |
| `permission` / `scope` | **开发** | 权限点与数据范围（own/tenant/role/public） |
| `transaction` | **开发**（按需） | 仅 `single-store`；跨 store 在 `consistency` 声明 `outbox \| read-model \| compensation` |
| `idempotent` / `consistency` | **开发**（按需） | 业务幂等与一致性模式 |
| `minTier` / `requires` | **平台派生** | 按 `uses` 类别 + 操作语义推导 |
| `authzModel` / `tenantKey` / `credentialExposure` / `audit` | **平台派生** | 按目标档 + 数据端 + 策略文件推导（见 `security-projection.md` §2.3） |
| `fallback` / 降级策略 | **平台目录默认** | 不写进用例；按端口类别给默认处理（外部集成→记账/模拟/禁用；搜索→本地索引；定时→打开/手动；队列→本机队列；实时→本机广播+裁跨机；文件→OPFS） |

示例：`order.create` = `{ id, uses:["store:orders","integration:pay"], permission:"order.create", scope:"tenant", transaction:"single-store", idempotent:true }`。平台在 G4 派生 `server-policy` + `store→Postgres` + 真实支付；G0 派生 `local-policy` + `store→IndexedDB` + 支付记账模式（按目录默认，无需开发声明）。

### 0-C.4 自动裁剪规则与门控

1. 平台按 `uses` + 操作语义推导用例所需档位与端口；对目标档求解每个端口实例的可用实现（§0-C.6 目录）。
2. **用例所需档位 > 目标档且无可用实现 → 该用例不进该档**；模块内全部用例被裁 → 模块不进交付。
3. 页面路由/菜单由平台生成的能力清单门控：默认置灰 + 一行系统生成的说明（如“该功能在单机版未包含”）；无白屏、无静默降级。
4. `sharing: shared/multi-tenant` 项目出 G0 单机版时，平台自动裁掉共享/多租户模块，保留本机可用部分并标注“单机版”。
5. 外部真实副作用（支付/开票/短信）：按目录默认给“记账模式/模拟/禁用”；若要真实扣款只能交付到含服务端与集成的档位（平台自动选择更高档或提示选档）。
6. 任何“用例/模块/路由”裁剪都是平台构建产物中的裁剪清单与门控代码，不改业务源码；平台目录缺实现 → 平台缺口清单，不进入改码流程。

### 0-C.5 转换编译器（S72/S77 落地）

流水线：能力图（模块/用例→端口实例→身份域→策略→集成）→ 保留范围（clients/modules/routes）→ 目标画像 → 适配器目录求解（`full / approximate / degraded / unavailable` 保真度）→ 自动绑定 / 本地集合 / local-realm / local-policy / 进程内 rpc / 本地索引 / 本机队列 / 记账模拟 / 裁剪 → 生成门控与能力清单 → 跑业务测试 + 降级冒烟 + 权限测试（local-policy / server-policy / RLS）→ 输出报告。求解硬规则：同名映射与裁剪按目录默认执行；跨存储强一致不假装事务（只走 outbox/best-effort/裁剪）；真实支付/短信/开票/M2M 只允许 mock/disable（或需更高档位，平台自动选择）；凭据暴露不阻断、不失败：平台在 `conversion-report.md` 与验收台部署前生成运行环境风险告知（精确到文件/变量/位置、可做操作、后果、可信环境建议、可选服务端代理/云函数档/RLS 库），由使用人知情决策；`unknown` 不当 provides。

| 报告/产物 | 内容 |
|---|---|
| `conversion-plan.json` | 每能力/端口实例：**自动替换 / 自动裁剪 / 平台缺口** 三类判定、保真度、包含/裁剪清单、保留范围、门控与失去的功能 |
| `conversion-report.md` | 0 人工改码达成率、自动替换数、自动裁剪数、平台缺口清单（端口 X 在档位 Y 无默认实现）、降级影响与失去的功能、**运行环境风险告知（risk-advisory：凭据位置/可做操作/后果/使用建议/可选做法，不阻断）** |

**多交付档并存**：同一项目可同时有多份 `deliveries/*.json`（如总部 G4 + 门店 G0 + 会员 G3），一份源码多次构建；每份交付档独立跑投影与报告。**不再输出 `change-request.md` 或“需开发改业务”清单。**

### 0-C.6 全档位适配器目录（每端口 × 每档默认实现或裁剪规则）

| 端口 | G0 纯静态本机 | G1 BaaS | G2 边缘 | G3 云函数 | G4 常驻云原生 | G6 一体常驻 |
|---|---|---|---|---|---|---|
| store | IndexedDB 命名集合（+本地事务） | BaaS 表/RLS | HTTP 数据端 | HTTP DB/远端 SQL/KV | 远端库 | 本地 SQLite/远端 |
| kv / 缓存 | 内存/IndexedDB kv | BaaS | KV | KV | 外置缓存 | 进程/外置 |
| 文件 | OPFS/IndexedDB blob + 导入导出 | Storage 策略 | 对象存储 | 对象存储（签名直传） | 对象存储 | 本地盘/对象存储 |
| 搜索 | 本地前缀/包含索引 | BaaS 搜索（有则用）或缺→裁剪 | 外部搜索 | 搜索服务 | 搜索服务 | 本地/外部 |
| 队列/任务 | 本机队列 + 空闲/手动触发 | 触发器 | 外置队列 + tick | outbox + `/tick` | 队列 + worker | 进程内 worker（可外置） |
| 定时 | 打开时/手动检查 | BaaS 定时/外部 | 外部触发 | 外部触发 `/tick` | 外部 cron/调度器 | 进程内 cron |
| 长任务 | 端侧分片/Worker（有上限），超限裁剪 | 外部函数/触发器 | 外置/端侧 | tick 分段 + 对象存储 | 独立 worker | 进程内 worker |
| 实时 | 同机 BroadcastChannel（跨机模块裁剪） | BaaS Realtime | 平台能力 | 外置实时/轮询 | WebSocket | 进程内 WebSocket |
| 服务间 rpc | in-process | BaaS 函数 | 边缘绑定 | HTTP/进程内 | HTTP | 进程内/HTTP |
| 认证 | local-realm（本机账户/免登录） | BaaS Auth | JWT | JWT/云函数会话 | 会话 Cookie/JWT | 会话 Cookie/JWT |
| 授权 | local-policy（本机角色/范围） | RLS/规则 | server/RLS | server-policy | server-policy | server-policy |
| 审计/日志 | 本机审计集合 + 导出 | BaaS 表 | 边缘日志 | 服务端日志 | 服务端日志 | 本地/集中日志 |
| 外部集成（邮件/短信/支付/AI） | 记账/模拟适配器或裁剪（按目录默认） | BaaS 函数/裁剪 | 服务端/裁剪 | 服务端适配器 | 服务端适配器 | 服务端适配器 |
| 密钥 | 不需要（本机无秘密） | 平台密钥 | 边缘密钥 | 构建/运行注入 | 环境/密钥管理 | 环境/密钥管理 |

**规则**：每个端口在每档必须有“默认可用实现或自动裁剪规则”；目录缺某档某端口 = **平台缺口**（进平台待办），不是让开发改代码。`unknown` 探针项按未提供处理。

### 0-C.7 验收走查：连锁门店 SaaS（多库多身份多服务）→ G0 单机门店版（自动裁剪）

构建选择：`tier:"G0"`，保留 `pos` 客户端 + `cashier / inventory-local / report-mini`；其余模块进入自动裁剪清单。目标：**0 人工改码**，只由平台替换/裁剪/生成门控。

| 能力 | G0 平台落法 | 处理类别 |
|---|---|---|
| 订单/库存 Postgres 权威库 | IndexedDB 命名集合，用例层纯函数过滤/排序/分页 | 自动替换 |
| 门店本地 SQLite | 合并进 IndexedDB 集合 | 自动替换 |
| 会员/内容 Turso | 保留范围外 → 裁掉 | 自动裁剪 |
| 报表只读副本 | 本地小数据纯函数算；大报表裁掉 | 自动替换/自动裁剪 |
| 跨库事务（订单+库存+事件） | 单库本地事务；跨集合 best-effort + outbox | 自动替换（保真度降级） |
| Redis 缓存 | 本机缓存集合 | 自动替换 |
| 对象存储票据 | OPFS/IndexedDB blob + 导出 | 自动替换 |
| 搜索索引 | 本地前缀/包含索引 | 自动替换 |
| 员工 OIDC/SSO | 本机 realm；SSO 入口按能力清单门控置灰 | 自动裁剪 |
| 收银员账号/角色 | 本机账户 + local-policy | 自动替换 |
| POS 设备令牌 | 合并进本机身份 | 自动替换 |
| 会员登录/会员 ownership | 保留范围外 → 裁掉 | 自动裁剪 |
| M2M/平台管理员 | 不存在/裁掉 | 自动裁剪 |
| RBAC 后台权限点 / 门店 ABAC | local-policy 本机角色 + 单店范围 | 自动替换（降级） |
| 字段脱敏（成本价/手机号） | 本地策略 fieldMask | 自动替换 |
| 租户隔离 | 单租户本机 | 自动替换（降级） |
| 业务 API 服务 / 认证服务 | in-process rpc + local-realm | 自动替换 |
| 作业 worker / 调度器 cron | 本机队列 + 打开时/手动触发；跨库大对账裁剪 | 自动替换/自动裁剪 |
| 实时推送 WebSocket | 本机多标签 BroadcastChannel；跨机推送裁掉 | 自动裁剪 |
| 支付（真实扣款） | 记账/模拟适配器（按目录默认） | 自动替换（失去真实扣款） |
| 短信/邮件/税控/物流/地图/AI | 模拟/禁用适配器（按目录默认） | 自动替换/自动裁剪 |
| 报表引擎重 CPU / 大报表 | 端侧小报表；大报表裁掉并门控 | 自动裁剪 |
| 导入导出 / 审计 / 数据迁移 / 备份 | 本地 File/OPFS、IndexedDB 审计、版本升级脚本、JSON 备份 | 自动替换 |

**三类结论（写进 conversion-report.md）**：① 自动替换（大部分端口走本地实现）；② 自动裁剪（共享/多租户/跨机实时/真实支付/大报表/外部集成被裁并门控）；③ 平台缺口（目录缺项，如某端口在 G0 无默认实现；进平台待办）。**不存在“需开发改码”类别**；一定做不到的能力（跨机实时、真实支付/开票、跨库强一致、超大数据集、多租户共享真相）以“自动裁剪/失去功能”明说，不假装存在。

### 0-C.8 “0 人工改码”门禁（升级原换挡 diff 归零）

1. **同提交多档构建**：同一 git 提交、不改任何源码，可构建所有选定交付档与保留范围（如 G4/G3/G0 并存）。
2. **源码 diff 为空**：换档构建前后 `git diff` 为空，仅有构建产物变化；`modules/`、`shared/ui/` 等摘要跨档一致（R-PORT-04 检查）。
3. **测试全绿**：业务测试 + 降级冒烟 + 权限测试（G0 跑 local-policy；G3/G4 跑 server-policy；RLS 档跑策略回归）；被裁能力门控正确显示、无白屏。
4. **平台缺口为空**：`conversion-report.md` 仅含自动替换/自动裁剪/平台缺口三类；平台缺口为 0 才可声称“全档位支持”，非 0 进平台待办并阻断该声明（不归咎项目）。安全/凭据组合不构成门禁失败，只生成运行环境风险告知（不阻断构建/部署）。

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

**能力声明**：目标平台或载体不提供的能力（如 `nodeSqlite`、`persistentFs`、长连接、定时、原生依赖）必须在目标平台画像/部署特性矩阵的 `limits` 中声明；构建期用全档位适配器目录校验；不兼容由平台换本地实现/自动裁剪，目录缺项列平台缺口（见 §0-C.6）。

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
| **需换适配器/查询模型**（业务语义不变，换实现） | SQLite → 远端库/HTTP DB/KV；本地 fs → 对象存储端口；本地缓存 → 外置 cache/KV；Cookie 会话 → Bearer/无状态令牌；进程内队列 → 外置队列/outbox；单实例锁 → 分布式锁/唯一约束；`node:crypto`/`Buffer` → 平台垫片；查询改为键值/索引/物化读模型 | 目标平台无原能力，但存在等价端口/模型 | 构建期按全档位适配器目录自动选实现/本地替代/裁剪；目录缺口列平台缺口；适配器实现归平台按端口补 |
| **必须常驻或外置服务**（不能投影到纯云函数/边缘） | 跨多步强事务（需要长事务会话）；长任务/批处理/大文件处理；长连接/WebSocket/SSE 流式长响应；定时/worker/后台线程；重 CPU/原生依赖；本地盘/本地 SQLite 作为必需；需要常驻端口 | 与“请求级短命无状态”根本冲突 | 平台自动裁掉该用例/模块并门控，或自动选择更高档位（常驻/外置 worker/队列/定时/对象存储）；目录缺口列平台缺口 |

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
| **G 交付层** | **delivery profile（交付档）× target profile（目标画像）**：provides/limits + 入口契约 + 放置方式 + 配置生成器 + 平台垫片 + 探针 + 冒烟。投影流水线：解析交付档与保留范围 → 平台派生用例 `minTier/requires` → 全档位适配器目录求解 → 自动替换/自动裁剪/生成能力门控 → 生成入口/目标配置/客户端适配器绑定 → 按声明闭包裁剪平台系统 → 出段清单与内容指纹 → 跑三形态+降级冒烟+权限测试 → 出三类报告。 | PT-01-04/05、PT-02-04、PT-09-11/12/13/14/15/16、PT-16-09/11 |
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
- 垫片在常驻下可直通 Node 能力，在函数/边缘下切到平台可用实现；缺 API 由平台垫片/本地实现补齐或自动裁剪该用例，目录缺口列平台缺口；业务代码不感知差异。
- 垫片实现归 S77；本批先固定契约与静态规则，确保新代码不新增直接 Node API 依赖。

### 4.4 目标平台画像与探针

- 目标平台画像（target profile）字段：`provides`（能力集合）、`limits`（超时/内存/请求体/无盘/无定时/禁引擎/API 缺失）、`entry`（入口契约与文件名）、`placement`（静态/函数/服务放哪）、`configGenerator`（API 基址、CORS/Cookie/Bearer、路由重写、密钥注入、上传布局、客户端适配器绑定）、`probe`（实测能力回填）。
- 目标平台能力未实测（如热铁盒限制）标 `unknown`，不得当作 `provides`；构建期校验读 `provides/limits`，不兼容 fail-fast 并给替代建议（换适配器/换形态/换平台）。
- 画像 schema 与部署矩阵字段对齐归 S72；真实探针回填归 S77。

### 4.5 三形态业务契约测试矩阵

**同一套业务契约测试**必须能分别跑在三种运行形态替身，验证同一业务处理器行为一致：

| 形态 | 模拟方式 | 必须模拟的约束 |
|---|---|---|
| 常驻（resident） | 进程内直接调用统一处理器，或本地监听端口 | 允许长连接/本地盘/连接池；作为基准行为 |
| 函数模拟（function simulation） | **每次调用冷启动**：隔离模块实例（清缓存/新实例加载，不保留模块级变量）、无本地盘（fs 访问即报错或空虚拟盘）、无监听端口、请求级 ctx；并发多个实例 | 重复投递、超时中断、多实例并发、重试、冷启动初始化（模块顶层重 I/O 应暴露为失败/告警） |
| 边缘模拟（edge simulation） | 更严的执行限制：禁用 Node 内置/原生依赖、无本地盘、无定时器/长连接、更小请求体与超时、仅垫片 API | 与函数模拟相同负例，外加禁用 API 的 fail-fast 与替代建议 |

**必须覆盖的负例**：
1. 重复投递：同一幂等键两次请求只产生一次业务效果（返回一致结果/冲突不重复写）；
2. 超时中断：处理器被超时中止后，已写任务记录/检查点可续跑，不产生半成品；
3. 多实例并发：两个隔离实例同时抢同一任务/写同一版本，租约/唯一约束/乐观锁生效，不双写；
4. 重试：失败后可重试且结果一致，无重复副作用；
5. 状态外置：模块级变量在隔离实例间不共享，正确性不依赖进程内缓存；
6. 冷启动：模块顶层无重 I/O/建表/探测 schema；连接惰性创建。

**开发期开关**：dev 模式可切“函数模式模拟”（无盘/无端口/隔离实例/请求级 ctx），让开发时提前暴露耦合；`/tick` 处理器可由 dev runner 定时触发模拟平台 cron。真实 dev 开关与模拟器接线归 S77/S80。

**落地状态（诚实口径）**：本批已建契约级三形态测试 `platform/contracts/D08_port/tests/runtime-portability-contract.test.mjs`（用一个最小可移植用例跑常驻/函数模拟/边缘模拟 + 幂等/超时/并发/重试负例）；真实宿主入口生成器、平台垫片、dev 函数模式模拟器尚未接线，归 S77。

### 4.6 门禁规则

| 规则 | 机器可判部分（静态门禁） | 人工审查部分（评审清单） |
|---|---|---|
| `R-PORT-01` 开发期可移植红线 | 扫项目业务源码：禁用 `node:*`/`fs`/`path`/`child_process`/`net`/`worker_threads`/`http`/`https`/`os`/`stream`/`crypto`/`buffer`/`sqlite` 直引；禁 `process.env`；禁本地盘读写 API；禁隐式定时器/Worker；禁直接 `req.socket`/`res.end`/`res.write`；模块顶层 `let/var` 与状态型 `new Map/Set` 基线只减不增；禁原生依赖 | 模块级可变语义（是否误当静态常量）、顶层重 I/O 语义、锁/队列/进度是否外置、事务边界、幂等键设计 |
| `R-PORT-02` 三形态契约测试 | 同一业务契约测试跑常驻/函数模拟/边缘模拟（含重复投递、超时、并发、重试负例）；测试矩阵登记 verified | 业务是否真的无状态、长任务是否走 outbox、外部触发是否同一业务代码 |
| `R-PORT-03` 不可机器判定项清单 | 由本契约第二节与 `runtime-portability.md` 清单人工逐项核查（写进评审记录） | 全部 2.1–2.10 条红线 |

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

0-B. S71C 理想态口径：开发只写业务契约（`id/uses/permission/scope/transaction/idempotent/consistency`），`minTier/requires/authzModel/fallback` 平台派生；全档位适配器目录（每端口×G0–G6）、自动裁剪与能力门控、转换编译器只输出自动替换/自动裁剪/平台缺口三类报告、多交付档并存与连锁门店 G0 自动裁剪走查已写入 §零-C；“0 人工改码”门禁（同提交多档构建+源码 diff 为空+权限测试+平台缺口清单）替代原换挡 diff 归零。

0. 能力阶梯 G0–G6、逐档降档/反向升档预留、能力×档位矩阵、9 类项目落点与下限 fail-fast、平台条款（端口库/ctx/画像/投影/换挡影响报告四栏/diff 归零门禁/全档位测试/脚手架）与开发标准（目录/依赖方向/写作八条/验收检查点）已写入 §零-B；换挡 diff 归零门禁与契约测试通过。

1. 契约已明确常驻/云函数/边缘执行模型差异与开发期红线，且 `build-delivery.md`、`delivery-runtime-matrix.md` 互链。
2. 特性库新增 20 条（可移植 8 + 运行阶梯/A–H 6 + 安全轴 6，总 94 条）并同步画像/影响矩阵；新项目接入清单含运行阶梯、开发期红线、各层规则、安全投影与复杂系统拆分配方。
3. 规则清单登记 `R-PORT-01/02/03/04`，静态门禁可对新增违规出红、正负例自测通过，且纳入统一检查入口；用例派生 `minTier/requires` 被构建与测试同读。
4. 三形态契约测试（T0 浏览器 / T1 函数模拟 / T2 常驻 / 边缘更严 + 幂等/超时/并发/重试负例 + 派生 maxTier/requires 与自动裁剪/平台缺口）通过，并登记测试矩阵 verified。
5. 执行卡更新：S72 目标画像/交付矩阵加用例等级与执行限制/探针字段，S77 加入口生成器/垫片/函数模式模拟/投影流水线/门禁，S80 样板与脚手架自动写用例等级与交付档；总表新增 S71B 行并含“门店月结报表”端到端走查。
6. 全量门禁通过；不改运行时代码，不 push。