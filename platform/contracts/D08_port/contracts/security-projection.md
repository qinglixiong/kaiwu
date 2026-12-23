# 安全投影契约：信任模型匹配 × 权限 × 认证 × 数据端 × 运行形态（D08 端口）

状态：S71C 修订（2026-12-24；把 S71B“权限一律服务端裁决/开发写授权模型”的口径纠正为“信任模型匹配 + 平台自动处理 + 运行环境风险告知，不做安全硬拒绝”）。本文件是信任模型匹配、数据端安全能力、平台派生的授权模型、组合矩阵与平台处理规则的唯一正本；不替代 [`auth.md`](./auth.md)（认证端口）、[`data-source.md`](./data-source.md)（数据端口）或 [`runtime-portability.md`](./runtime-portability.md)（运行阶梯/G 档/转换编译器）。状态不改变 `ADR-0055` 的 `proposed`，安全轴待拍板项见 §七。

一句话：**安全不是价值判断，是场景信任模型匹配。本机单机档（G0/桌面）信任设备所有者，`local-realm + local-policy` 是合法且正常的一等实现（多操作员、防误操作、本机数据分隔，数据在 IndexedDB，口令用平台垫片哈希）；共享在线档（G1–G6）才要求 `server-policy` 或 `db-rls-policy`（或预签名 token-scope）。Turso 无 RLS 是数据端能力事实，不是“开发者做错”，也**不在“能不能跑”上设限**：静态直连远程 DB/HTTP API 可运行；需要行列级隔离时平台选服务端函数/每用户令牌/BaaS 规则，或出告知由使用人决定。**外部 HTTP/API 服务（Turso/MySQL HTTP Data API/OSS/Auth API/任意 REST）环境无关，任何能出站 HTTP 的档都能用同一适配器（`tier-independent（要求 outboundHttp）`）**；只有离线/无出站或本机数据才走本机集合/local-policy/outbox/数据包降级实现；**默认不裁剪任何模块/用例、页面入口全保留**。凭据暴露/安全组合不阻断构建、部署或要求改代码：平台生成**运行环境风险告知**（哪些凭据进了哪些文件与变量、能被用来做什么、后果、使用建议与升级选项），由使用人知情决策。**

## 一、概念拆分与信任模型匹配

| 概念 | 问什么 | 由谁做 |
|---|---|---|
| 认证 AuthN | 你是谁、怎么登录、会话/令牌放哪怎么验 | 认证适配器（本机口令、服务端会话表、JWT、外部 OIDC/BaaS Auth） |
| 授权 AuthZ | 你能否对该资源做该动作（角色/归属/租户） | 平台按目标档绑定的 `authorize` 适配器：`local-policy` / `server-policy` / `db-rls-policy` / `token-scope` |
| 数据完整性 | 唯一、外键、版本号 | 数据库（不是权限，不能替代授权） |
| 端侧隐藏 | 不显示无权限按钮 | 端侧权限在本机信任模型下就是本机权限；在共享信任模型下只是体验层 |

### 1.1 信任模型匹配（谁防谁）

| 场景 | 信任模型（防谁） | 端侧权限体系的意义 | 平台绑定的授权适配器 |
|---|---|---|---|
| **本机单机（G0/桌面）** | 信任设备所有者；不防拿到设备的人 | **合法且正常**：本机账户 + 角色 + 本机数据分隔，用于多操作员、防误操作、本机隐私分隔（本机口令、可选本地加密提高门槛） | `local-realm` + `local-policy`（数据在 IndexedDB，策略按本机主体求值） |
| **共享在线（G1–G6）** | 不信任客户端；防其他用户/网络攻击者 | 前端按角色隐藏只算体验，真正裁决在服务端或库 RLS | `server-policy` / `db-rls-policy` / 预签名 `token-scope` |
| **本地缓存 + 服务端权威** | 同共享在线 + 本机离线可用 | 本机角色用于离线体验；权威仍服务端 | 双适配器：本机 `local-policy`（离线判断）+ 服务端 `server-policy`（权威） |

- 纯静态项目做本机用户权限体系完全成立：本机账户、角色、数据都在本机（IndexedDB），用 `local-realm + local-policy` 即可，不需要服务端；但**纯静态本机权限是 UX 级**（多操作员/防误操作/本机分隔），不冒充分享数据安全，也不防拿到设备的人。
- **L2 一等公民**：静态直连 + 用户令牌（短时 JWT）+ 数据库原生 RLS 是行业标准正常设计（Supabase 官方模型：publishable key 可公开，安全由 RLS 兜底；service/secret key 绝不进浏览器）。浏览器直连不等于不安全；无 RLS/特权密钥进客户端才需风险告知 + 升级选项。
- **Turso 归 L0/L1**：`rowSecurity: none`，没有原生 RLS。纯静态直连可运行（外部 HTTP DB 服务环境无关，只要有 outboundHttp）；数据端能力只说明“无 RLS/无用户级令牌”。需要行列级隔离时平台选：服务端函数 `server-policy`、每用户令牌/短时 JWT、BaaS 规则 `db-rls-policy`/`baas-policy`；或保持静态直连并生成运行环境风险告知（库级 token 可读写全库）由使用人决定；离线/无出站才改本机集合 + `local-policy` + outbox/数据包交换。平台不报“你不该这么做”，也不要求开发改业务代码。

### 1.2 数据端安全分级（事实口径，选择数据源时声明）

| 级别 | 数据端能力 | 典型 | 浏览器直连前提 | 权限裁决位置 |
|---|---|---|---|---|
| **L0 无安全** | 只存数据，库级账号/令牌 | 普通 MySQL/Postgres 账号、Redis、对象存储 key、Turso 单库 token | 库级读写 token 可直连；进静态包时由平台生成风险告知（不阻断） | 服务端；本机端用本机信任模型 |
| **L1 粗粒度作用域** | database-per-tenant + 每库令牌、前缀策略、只读/租户令牌 | Turso 每租户一库一发 token、对象存储前缀策略、Firebase 规则 | 只到单租户共享/只读公开；按用户控权需服务端/每用户令牌/BaaS 规则 | 可直连（说明限制）；按需服务端或风险告知；离线才本机集合+local-policy+数据包 |
| **L2 原生 RLS** | 库按每用户令牌/JWT 逐行执行策略 | Postgres RLS（Supabase/PostgREST、Neon 类）、PocketBase 规则 | **一等公民**：publishable/anon key + 用户短时 JWT 直连；service/secret key 仅服务端 | 数据库 RLS 逐行裁决 + 每用户令牌（无需为了安全被迫放弃静态直连） |
| **L3 BaaS 全套** | Auth + RLS + Storage 策略一体 | Supabase / Firebase / PocketBase | 可 | BaaS 规则为主 + 函数补业务 |
| **L0 本机（信任模型）** | 浏览器 IndexedDB/OPFS，本机口令与角色 | 纯静态本机、桌面壳 | 本机数据即本机权限（**UX 级，不冒充分享数据安全**）；不防拿到设备的人 | `local-realm + local-policy`（本机信任模型） |

- 数据端 `security` 字段保留事实声明（见 §2.1），用于平台求解降级实现配方/适配器，不作为给开发者的“安全否决”或门禁。
- **凭据暴露不阻断（改为风险告知）**：进入浏览器/静态包的公开配置、用户令牌、甚至构建时被注入的库级 token/`service_role`/SMTP·支付·AI 密钥都不设置构建失败或强制裁剪；平台记录凭据位置与能力并生成“运行环境风险告知”（见 §三.1），由使用人选择是否在可信环境使用或改选更高档位/代理。服务端密钥仍优先由目标画像在构建期/运行期注入服务端。

## 二、契约字段：数据端能力、平台派生授权模型与用例字段

### 2.1 数据源 `security` 能力声明（扩展 `data-source.md`）

| 字段 | 取值 | 说明 |
|---|---|---|
| `rowSecurity` | `none` / `native-rls` / `external-policy` | 库/外部是否具备行级策略裁决 |
| `credentialScope` | `db-wide` / `db-per-tenant` / `per-user-token` / `service-only` | 凭据能收窄到什么作用域 |
| `tenantIsolation` | `none` / `per-database` / `per-row` | 多租户隔离粒度 |
| `directFromBrowser` | `allowed-with-user-token` / `readonly-public-only` / `forbidden` | 浏览器能否直连及前提 |
| `authIntegration` | `none` / `jwt-verified-by-engine` / `postgrest-jwt` / `baas-auth` 等 | 与认证引擎的信任链 |
| 既有能力 | `query/filter/sort/group/join/transaction/atomic/migration` | 数据契约能力保留，与安全能力并列声明 |

| 数据端 | 级别 | rowSecurity | credentialScope | tenantIsolation | directFromBrowser | authIntegration |
|---|---|---|---|---|---|---|
| IndexedDB（本机） | L0 本机 | none | service-only（本机） | none | 本机适配器（非网络） | none |
| 普通 MySQL / Postgres 账号 | L0 | none | db-wide | none | forbidden | none |
| Redis / 对象存储 key | L0 | none | db-wide | none | forbidden | none |
| Turso 单库 token | L0 | none | db-wide | none | readonly-public-only | none |
| Turso database-per-tenant | L1 | none | db-per-tenant | per-database | forbidden（租户内按用户控权不行） | none |
| Supabase / PostgREST / Postgres RLS | L2/L3 | native-rls | per-user-token（前端）/ service-only（服务端） | per-row | allowed-with-user-token | postgrest-jwt / baas-auth |
| 热铁盒 KV | L0 | none | service-only | none | forbidden | none |
| 托管 Postgres HTTP Data API | L2（若有 RLS）或无 | 视实现 | 视实现 | 视实现 | 视实现，默认 forbidden | jwt-verified-by-engine 或 none |

### 2.2 授权模型（平台按目标档与数据端派生，开发不写）

| 平台绑定的 authz 适配器 | 适用档/数据端 | 裁决点 | 说明 |
|---|---|---|---|
| `local-policy` | **G0/G1 本机档**（IndexedDB/OPFS/桌面壳，本机信任模型） | 本机 `local-realm` 主体 + 本机角色/范围策略 | 一等合法实现：多操作员、防误操作、本机数据分隔；不防拿到设备的人；口令用平台垫片哈希，数据在 IndexedDB |
| `server-policy` | G3/G4/G5/G6（云函数/常驻/边缘 + L0/L1/L2 数据端） | 服务端统一授权层（PEP 中间件 + PDP 策略/归属/租户） | 默认共享在线档；服务间调用独立 `service-token` |
| `db-rls-policy` / `baas-policy` | G1–G6 + L2/L3 数据端（Postgres RLS/Supabase/PostgREST；BaaS 规则如 Firebase/PocketBase） | 数据库/BaaS 规则逐行裁决（每用户 JWT；由同一策略 DSL 编译） | 简单 CRUD/隔离可直连；复杂业务/多步事务/第三方密钥由 `server-policy` 补充；混合多后端须声明唯一权威 |
| `token-scope` | 仅租户级/只读公开/短时预签名 | 凭据作用域（粗粒度） | 只到租户/只读，不是用户级权限系统；平台只在公开只读/预签名场景派生 |

- **同接口**：`local-policy`、`server-policy`、`db-rls-policy`、`baas-policy` 共用 `authorize(principal, action, resource, ctx) → allow | deny | not-found`；策略 DSL 一套（角色、权限点、数据范围 own/tenant/role、字段脱敏 `fieldMask`），在 local/server/RLS/BaaS 四处求值且结果一致。业务代码不在用例里写 `if(role)`、不写 `authzModel`、不写平台分支。
- 认证/会话形态由目标画像生成：本机 `local-realm` 会话记录（IndexedDB）；同源 HttpOnly Cookie+CSRF；跨域 Bearer 或 `SameSite=None;Secure`；函数 JWT 或外置会话表；**禁进程内会话**。

### 2.3 用例字段：开发写业务语义，平台派生安全字段

| 字段 | 谁写 | 说明 |
|---|---|---|
| `permission` / `scope` | **开发** | 业务权限点与数据范围语义（own/tenant/role/public） |
| `id` / `uses` / 事务单 store / 幂等 / 一致性模式 | **开发** | 接入 [`runtime-portability.md`](./runtime-portability.md) §0-C 最小必写集 |
| `authzModel` | **平台派生** | 按目标档 + 数据端选择：G0 → `local-policy`；G3/G4/G6 → `server-policy`；G1 RLS → `db-rls-policy`；公开只读 → `token-scope` |
| `tenantKey` / `syncState` | **平台派生**（从数据契约/领域模型取） | 共享模型取 `tenantId/orgId`；本机模型可为 `userId` 或空；实体带 `id/userId/tenantId/version/syncState`（待同步/已同步/冲突），供延迟效果补做 |
| `credentialExposure` | **平台派生** | 按目标档与端口实例生成；平台默认把服务端密钥留在服务端，若进入静态产物只生成风险告知（不阻断） |
| `audit` | **平台派生**（按业务审计策略） | 本机审计集合或服务端审计日志 |
| `fallback` / 降级实现配方 | **平台目录默认（不写进用例）** | 按端口类别选“降级实现配方”（见 `runtime-portability.md` §0-C.6）：外部集成→记账/待同步队列/发件箱，搜索→本地索引，定时→打开时补算，队列→本机作业队列，实时→本机广播+数据包，文件→OPFS；默认不裁功能 |

## 三、平台处理规则（R1–R5：自动处理 + 风险告知 + 平台缺口；不做安全硬拒绝）

| 规则 | 触发场景 | 平台动作（不要求开发改业务代码） |
|---|---|---|
| **R1 运行环境风险告知（risk-advisory）** | 静态产物/client 配置/部署前检查发现库级读写 token、`service_role`、SMTP/支付/AI 密钥、无 RLS 共享库等风险 | **不阻止构建/部署、不强制裁剪、不要求改代码**：生成风险告知（凭据进入的文件/变量/位置、可做操作、后果、使用建议）+ **平台升级选项/升级路径**（短时用户令牌、OIDC+PKCE、代理函数、列加密、allowlist、换 L2 RLS 库）；用户知情可继续，也可选升级路径 |
| **R2 纯静态 + 本机数据 + 本机权限** | G0/G1 本机数据 + `local-realm`/`local-policy` | **直接支持**：绑定 IndexedDB/local-policy，口令用平台垫片哈希 |
| **R3 纯静态直连无 RLS 远端库且按用户控权** | 纯静态 + Turso/MySQL/PG + 共享数据 + 按用户控权 | **直接支持（可运行）**：静态直连远程 DB/HTTP API 不设“能不能跑”限制；平台说明数据端无 RLS/无用户级令牌。需要行列级隔离时平台选：服务端函数 `server-policy`、每用户令牌、BaaS 规则 `db-rls-policy`/`baas-policy`；或保持直连并出运行环境风险告知（库级 token 可读写全库）由使用人决定；离线/无出站才改本机集合+`local-policy`+outbox；不将无 RLS 判为开发者错误、不裁功能 |
| **R4 无服务端 + permission + 共享数据** | 共享语义（shared/multi-tenant）+ 目标档无自写服务端 + 非 RLS | **直接支持（可运行）**：外部 HTTP 数据/API 在任何能出站档可用；平台说明数据端是否有 RLS/用户级令牌；需要行列级隔离时平台选服务端函数/每用户令牌/BaaS 规则，或出告知由使用人决定；只有离线/无出站才本机 `tenantId` 分区 + `local-policy` + 数据包导出/导入/离线合并；不裁模块/用例，页面入口全保留 |
| **R5 会话/授权形态生成** | 任一档位 | 由目标画像生成：本机 `local-realm` 会话记录；同源 HttpOnly Cookie+CSRF；跨域 Bearer 或 `SameSite=None;Secure`；函数 JWT 或外置会话表；**禁进程内会话** |
| **平台缺口** | 目标档某端口/安全适配器在目录中既无降级实现配方也无替代（物理不可能） | 输出“平台缺口：缺降级配方（端口 X 在档位 Y）”，进入平台待办补配方/适配器；**不推给项目改代码**，且不得声称“全档位支持” |

### 3.1 运行环境风险告知（risk-advisory）机制

**原则**：降档是为了保住功能，能不能用优先；风险由使用人判断，平台只负责把危害讲清楚。**不阻止构建、不阻止部署、不要求改代码**；知情即可继续。

- **触发**：构建/交付报告/验收台部署前检查发现——凭据（库级读写 token、`service_role`、SMTP/支付/AI 密钥等）被打进静态产物或 client 配置；目标档为无 RLS 的远端库且数据按用户控权；本机多账户权限仅适用于本机信任模型；其他安全能力错配。
- **告知内容**（每条必须具体，不得泛泛而谈）：
  1. **位置**：哪个凭据/令牌进了哪个产物文件、变量名、代码/配置位置（如 `dist/assets/main-xxxx.js` 的 `TURSO_DB_TOKEN`、`window.__CONFIG__.payKey`）。
  2. **能力**：拿到产物能做什么（全库读写/读全部租户、调用支付扣款/退款、发邮件/短信、调用 AI 计费接口、伪造用户身份）。
  3. **后果**：数据被改或删除、费用被盗刷、接口被滥用、用户隐私泄露。
  4. **使用建议**：仅限可信环境（本机/内网/私有设备/受控终端）；不要发公网或交给不可信用户。
  5. **升级选项（upgrade paths，供使用人自行选择，不是强制）**：① 短时用户令牌（每用户最小权限 JWT）；② OIDC + PKCE 登录（浏览器安全拿令牌，不把长期密钥放客户端）；③ 代理函数（云函数/边缘函数持有特权密钥，客户端只带用户令牌）；④ 列加密（敏感字段加密后再落库，密钥不打进静态包）；⑤ allowlist（域名/来源/租户白名单）；⑥ 换 L2 RLS 库（每用户令牌 + 行级策略，一等公民）。
- **呈现**：`conversion-report.md` 的“运行环境风险告知”小节 + 验收台部署前提示 + 构建日志摘要；不改变构建成功状态，不写入“失败/阻断”。
- **不是门禁**：规则清单与测试只检查“风险告知是否生成且包含具体位置与危害”，不检查“发现凭据即失败”。


## 四、组合矩阵（权限 × 认证 × 数据端 × 运行形态；平台处理方式）

图例（判定栏统一为平台处理方式 + 风险告知）：**直接支持** / **降级实现（默认不裁功能）** / **需更高档位（可选）** / **平台缺口：缺降级配方**。降级实现只改实现方式与保真度（待同步/离线/非实时/端侧算），不删页面入口、不裁模块。

| # | 运行形态（交付/运行位置） | 数据端 | 认证/会话 | 平台派生授权 | 平台处理方式 | 凭据暴露/说明 |
|---|---|---|---|---|---|---|
| 1 | **纯静态 + 本机账户 RBAC（G0，多操作员）** | IndexedDB 本机 | `local-realm` 本机口令（垫片哈希） | `local-policy`（本机角色/范围） | **直接支持**（一等合法：多操作员/防误操作/本机数据分隔；不防拿到设备的人） | 无网络库凭据；本机数据即本机权限 |
| 2 | 纯静态 + 单机个人数据 | IndexedDB 本机 | 免登录/本机口令 | `local-policy` | **直接支持** | 同上 |
| 3 | 纯静态 + Turso 公开只读 | Turso L0/L1 公开只读 token | 无 | `token-scope`（只读公开） | **直接支持** | 公开只读 token 可进客户端（仅公开数据） |
| 4 | 纯静态 + Turso 按用户/角色控权 | Turso L0/L1（无 RLS） | 登录 | 平台派生：`local-policy` 或服务端 `server-policy`/每用户令牌 | **直接支持（可运行）**：静态直连远程 DB 不设限；数据端无 RLS 仅作事实说明；需要行列级隔离时平台选服务端函数/每用户令牌/BaaS 规则，或保持直连并出告知由使用人决定；离线/无出站才本机集合+`local-policy`+outbox | 风险告知：若把库级 token 打进产物，持有者可全库读写；建议仅可信环境/改高档或代理（不阻断） |
| 5 | 纯静态 + 普通 MySQL/Postgres HTTP Data API 直连 | L0（库账号） | 任意 | 平台派生 | **直接支持（可运行）**：任意 HTTP Data API 在能出站档可用；说明无 RLS；需要行列级隔离选服务端/每用户令牌，或告知由使用人决定；离线才本机集合+数据包 | 风险告知：库账号若进前端，持有者可读写全库；建议仅可信环境（不阻断） |
| 6 | 纯静态 + Supabase/PostgREST RLS（简单 CRUD） | L2/L3 `native-rls` | BaaS Auth / 每用户 JWT | `db-rls-policy` | **直接支持**；复杂业务/多步事务/支付走降级实现（outbox/记账待同步）或**更高档位**（可选） | anon key + 用户 JWT；`service_role` 不进前端 |
| 7 | 纯静态 + BaaS 全套（Auth+RLS+Storage） | L3 | BaaS Auth | `db-rls-policy` / 预签名 `token-scope` | **直接支持**（标准 CRUD/文件策略） | 用户 JWT/短时令牌 |
| 8 | 热铁盒静态 + 云函数 + Turso（会话 Cookie+函数裁决） | Turso L0/L1 服务端 token | 同源 Cookie+CSRF 或 JWT；会话存 Turso 表或签名令牌 | `server-policy` | **直接支持**（前提：出站 HTTP 实测、Turso HTTP 适配器、垫片、服务端 token 构建注入） | 静态包仅公开配置；Turso token 只在函数内注入 |
| 9 | 热铁盒静态 + 云函数 + 热铁盒 KV | KV L0 service-only | 云函数会话 | `server-policy` | **直接支持（受限）**：小数据/配置/会话；关系复杂**需更高档位**换远端 SQL | KV 凭据只在服务端 |
| 10 | 热铁盒静态 + 云函数 + 托管 Postgres HTTP Data API / Supabase REST | L2（有 RLS）或经服务端 L0 | 云函数会话；或透传用户 JWT | `server-policy` 或 `db-rls-policy` | **直接支持**（需 HTTP 适配器；两处裁决不混，声明唯一权威） | service key 只在服务端；用户 JWT 可到客户端 |
| 11 | 静态 + 跨域云函数 + Turso（Bearer） | Turso L0/L1 服务端 token | Bearer JWT | `server-policy` | **直接支持**（CORS 白名单+预检；无 Cookie 省 CSRF，防 XSS 偷 token） | 库 token 在服务端；Bearer 存客户端需防 XSS |
| 12 | 自备常驻（同机/反代）+ 本机 SQLite/Postgres | 服务端持有 | 同源 Cookie+CSRF | `server-policy` | **直接支持** | 库凭据/文件只在服务端 |
| 13 | 自备常驻（异机）+ 远端库/Turso | 服务端持有 | Bearer/跨站 Cookie | `server-policy` | **直接支持**（需 CORS/凭据策略） | 库 token 只在服务端 |
| 14 | 边缘函数 + Turso/托管 HTTP 库 | L0/L1 或 L2（HTTP） | JWT | `server-policy` 或 `db-rls-policy` | **直接支持（受限）**；能力不足**需更高档位**换 T1/T2 | 密钥只在边缘环境/构建注入 |
| 15 | 静态+云函数/常驻 + 对象存储私有桶 | 对象存储 L0/L1 | 会话 | `token-scope`（预签名）+ `server-policy`（签发） | **直接支持**（大文件标准解） | 预签名短时暴露；桶 key 仅服务端 |
| 16 | 纯静态 + 外部 SaaS（Auth0/Firebase 等） | L3（视产品规则） | SaaS Auth | `db-rls-policy` / `baas-policy` / `external-policy` | **直接支持**（HTTP 服务环境无关）；无行级规则时说明限制，按需选服务端/每用户令牌或告知；离线才本机集合+`local-policy`+数据包 | 仅公开配置/用户令牌 |
| 17 | 混合多后端（如热铁盒函数 + Supabase） | 多数据端 | 各自 | 平台必须选择唯一权威 | **直接支持**（仅当唯一裁决权威可确定；否则**平台缺口**） | 各端凭据分别管理；客户端仅公开/用户令牌 |
| 18 | 纯静态 + 对象存储公开只读 + IndexedDB | 对象存储公开 + 本机 | 无/本机 | `token-scope` + `local-policy` | **直接支持**（公开资源只读 + 本机个人/多操作员数据） | 公开只读凭据可暴露（仅公开数据） |
| 19 | 桌面壳 + 本机 SQLite | 本机 | OS 用户/本机口令 | `local-policy`（本机信任模型） | **直接支持**（单机；同机多操作员用 `local-realm+local-policy`；跨设备共享用数据包同步降级实现或**更高档位**） | 本机数据无网络暴露 |
| 20 | 自备常驻多实例 + 本机 SQLite/本地盘 | 本地盘 SQLite | Cookie/令牌 | `server-policy` | **直接支持**（单实例）；多实例**需更高档位**改远端库+外置会话 | 不暴露本机路径/凭据 |
| 21 | 纯静态 + 热铁盒 KV 按用户控权 | KV L0 service-only（HTTP） | 无服务端 | 平台派生 | **直接支持（可运行）**：KV HTTP API 在能出站档可用；说明无用户级隔离；需要行列级隔离选服务端函数/BaaS 规则或告知由使用人决定；离线才本机集合+`local-policy`+outbox | 风险告知：若客户端持 KV 凭据，持有者可读写整个 KV；建议仅可信环境或改高档（不阻断） |

**三条归纳规矩**：① 信任模型匹配——本机档 `local-realm + local-policy` 是一等合法实现；共享在线档才要求 `server-policy` 或 `db-rls-policy`；② 外部 HTTP 服务环境无关与降级实现优先：静态直连远程 DB/HTTP API 可运行，不在“能不能跑”设限；无 RLS 仅说明事实，需要行列级隔离由平台选服务端函数/每用户令牌/BaaS 规则或出告知由使用人决定；离线/无出站才走本机集合 + `local-policy` + outbox/数据包，不报开发者错、不裁模块；③ 凭据暴露/安全组合不构成安全硬拒绝或门禁：平台只做**运行环境风险告知**，由使用人决策；只有物理上无任何降级配方才列平台缺口，或用户显式选择部分模块时才做范围裁剪。

## 五、平台缺口与批次归属（不改运行时代码，本批只落契约/特性/测试）

| 缺口 | 内容 | 归属 |
|---|---|---|
| 目标画像安全/信任字段 | 每个目标平台声明信任模型与 provides.security：本机/共享、能否出站、加密垫片、服务端密钥注入、支持的认证/授权模型；热铁盒 `outboundHttp` 仍 `unknown` | S72（画像/矩阵含用例等级、安全与信任模型字段） |
| 平台垫片 | HMAC-SHA256、SHA-256、随机数、base64、TextEncoder、fetch；本机口令哈希与会话记录；无定时器下的令牌过期改为请求时检查 | S77（垫片接线） |
| 数据/认证适配器 | Turso HTTP 适配器（只 fetch）；Supabase/PostgREST HTTP 适配器；对象存储预签名；**local-realm/local-policy/local collections/in-process rpc/本地索引/本机队列/记账模拟适配器**；各带契约测试与降级冒烟 | S74 |
| 统一授权接口 | `authorize` 同接口（local-policy/server-policy/db-rls-policy）与一套策略 DSL 多适配器求值；策略解析→授权→对象归属/租户→审计 | S74 |
| 能力实测 | 热铁盒出站 HTTP、npm、超时/内存/包体、KV 限制、定时触发；结果进部署矩阵/画像（unknown 不当 provides） | S72/S77 |
| 越权/信任测试矩阵 | 本机多账户（local-policy）越权；跨用户/跨租户改 id/role；无/过期/重放 token；前端直连库；RLS 回归；风险告知生成测试（位置+危害+建议） | S72/S74/I03（本批先落契约测试与风险告知测试） |
| 样板 | S80 增：① 纯静态本机（本机多账户 RBAC）一等样板；② 热铁盒+云函数+Turso 会话 Cookie+函数裁决；③ BaaS RLS 直连对照；④ 连锁门店 G0 25 项功能降级实现走查 | S80 |
| 目标画像安全投影 | 目标画像按信任模型与档位派生授权适配器；平台适配/降级实现规则 R1–R5；平台缺口清单 | S72/S77 |

**开发契约（8 条）与业务语义三问**：开发只写纯核心、命名端口实例、意图+状态机+幂等+权限/范围、声明式策略与数据契约单一源（`id/userId/tenantId/version/syncState`）、能力中立页面与待同步组件、模块边界、端口层测试、清单只写业务意图（详见 `runtime-portability.md` §0-C.1.1）。① 业务语义三问——数据是否多人共享？是否跨设备/离线？是否需要公开 SEO 页？（谁裁决、有没有风险由平台派生并告知，不问开发者也由使用人决策）；用例写“意图 + 状态机 + 端口调用 + outbox/幂等”，不假设外部同步成功或跨机即时一致；界面使用平台统一“待同步/离线”状态组件，不写平台分支；② 受保护数据在数据契约中带 `tenantId/userId + version` 业务字段，写用例先过统一授权再进业务；③ 页面能力中立，不写平台分支、不写 `if(role)`、不直连数据库；④ 换数据端/认证/档位只换平台适配器与画像，业务不写“是否热铁盒/是否 Turso”。

## 六、流程修正：组合推演法（写入项目特性技能与开工流程）

每次架构/契约/方案变更的必经步骤：

1. **列轴**：运行形态（前端/后端/本机档）× 数据端 × 认证 × 信任模型 × 交付单元 × 渲染宿主。
2. **笛卡尔积裁剪**：逐格标 `直接支持 / 降级实现（默认不裁） / 需更高档位 / 平台缺口：缺降级配方`，写清信任模型与风险告知素材（参考 §四）。
3. **每个“降级实现/需更高档位/平台缺口”落到平台适配、降级配方与风险告知规则**：本机集合/local-policy/outbox/数据包/统一待同步组件/提示选高档/补降级配方；落进 R1–R5、风险告知与越权测试。
4. **红队问题**：在对应信任模型下“用户能绕过谁？”——本机档看误操作/数据分隔；共享档看改 id、改 role、抓 token、直连库、读静态包、重放请求。
5. **历史项目逐个套验**：TKB-官网=热铁盒+云函数+OSS+Turso（server-policy）；家居站=纯静态本机；进销存=本机认证/权限+本机数据；headless-shell=多后端；主控台=SPA+API。

## 七、ADR-0055 安全轴：信任模型匹配 + 功能不消失/降级实现阶梯 + 风险告知，由使用人决策（不设安全否决；待拍板，不改变 proposed）

1. **信任模型匹配 + 降级实现阶梯口径**：本机单机档以 `local-realm + local-policy` 为一等合法；共享在线档默认 `server-policy`，简单 CRUD 可选 `db-rls-policy`（每用户短时 JWT）；跨档降级采用“同一功能不同实现方式”，默认**不裁剪模块/用例**，只有物理上无任何降级配方或用户显式选择部分模块时才裁。是否按此口径定稿？
2. 首批中心化数据服务选型（自建 Postgres / Turso / Supabase 类 BaaS / 云函数+KV）及数据端分级；影响共享档默认用 `server-policy` 还是 `db-rls-policy`。
3. 热铁盒出站 HTTP 是否可访问 Turso/Postgres HTTP API（热铁盒+Turso 是否成立的关键前提，先实测再写画像）；是否允许受控 npm 或只允许 fetch 手写适配器。
4. 本机档认证（本机账户/可选本地加密/口令哈希垫片）与共享档认证形态（同源会话/JWT/BaaS Auth）及会话存储策略（外置会话表 vs 无状态 JWT）。
5. 授权失败是否统一 `deny` 还是区分 `not-found` 防枚举（共享档对象级授权口径）。

## 八、本契约验收判据（S71C 修订）

1. 一句话与 §一为“信任模型匹配”：本机单机档 `local-realm + local-policy` 一等合法；共享在线档才要求 `server-policy`/`db-rls-policy`；端侧权限按信任模型表述（本机档即本机权限，共享档为体验层）。
2. 数据端 `security` 字段保留事实；Turso 无 RLS 结论为“静态直连可运行；说明无 RLS/用户级令牌，需要行列级隔离时平台选服务端/每用户令牌/BaaS 规则或出告知由使用人决定；离线才本机集合+local-policy+outbox/数据包”，不裁功能、不要求开发改业务。
3. 开发只写业务语义三问与 `permission/scope/uses` 等最小集；`authzModel/credentialExposure/fallback` 由平台派生；示例与矩阵体现。
4. 取消凭据/安全组合的构建失败与强制裁剪：R1 为运行环境风险告知（不阻断），R2–R5 为平台处理规则（直接支持/降级实现不裁功能/更高档位/平台缺口）；矩阵 ≥16 格（本版 21 格）且以“平台处理方式 + 风险告知”为判定栏，含“纯静态本机 + 本机账户 RBAC”一等合法行；任何档位默认不裁剪模块/用例，保留全部页面入口。
5. 契约测试覆盖：本机多账户 RBAC 直接支持、纯静态 Turso 按用户控权 → 直接支持可运行（说明无 RLS；平台选隔离方式或告知；离线才降级）、Turso 公开只读直接支持、Supabase RLS 直接支持、热铁盒+云函数+Turso 直接支持、热铁盒 KV 降级实现/平台缺口、风险告知生成（位置+危害+建议且不阻断）、混合多后端唯一权威、R5 会话/授权形态；并断言删除了旧绝对表述、凭据硬拒绝、“自动裁剪到单机版”默认与“让开发者改”的失败规则；G0 构建后保留模块全部用例有本地可执行实现与页面入口。
6. `data-source.md` / `auth.md` / `deployment.md` / `delivery-runtime-matrix.md` / ADR-0055 已互链，`auth.md` 明确 local-realm+local-policy/server-policy/rls-policy 同 `authorize` 接口与一套策略 DSL；S72/S74/S77/S80 范围已更新。
