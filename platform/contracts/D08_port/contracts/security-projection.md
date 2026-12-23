# 安全投影契约：权限 × 认证 × 数据端 × 运行形态（D08 端口）

状态：新增（S71B 安全轴追加；2026-12-23 用户追问「热铁盒纯静态+云函数+Turso 权限是否只能靠云函数」后建立）。本文件是数据端安全能力、授权裁决模型、用例安全元数据、安全投影 fail-fast 与组合矩阵的唯一正本；不替代 [`auth.md`](./auth.md)（认证端口）、[`data-source.md`](./data-source.md)（数据端口）或 [`runtime-portability.md`](./runtime-portability.md)（运行阶梯/可移植红线），与它们交叉引用不重复抄录。状态不改变 `ADR-0055` 的 `proposed`，安全轴待拍板项见 §七。

一句话：**“数据库能存数据”不等于“数据库能管权限”；合法授权裁决点只有三个——服务端代码、数据库原生 RLS、凭据作用域（粗粒度，只到库/租户，不等于权限系统）；前端隐藏永远不算安全。Turso 属 L0/L1（无 RLS），按用户/角色控权必须由服务端（云函数/常驻）裁决。**

## 一、概念拆分与数据端安全分级

| 概念 | 问什么 | 由谁做 |
|---|---|---|
| 认证 AuthN | 你是谁、怎么登录、会话/令牌放哪怎么验 | 认证适配器（本机口令、服务端会话表、JWT、外部 OIDC/BaaS Auth） |
| 授权 AuthZ | 你能否对该资源做该动作（角色/归属/租户） | 三个裁决点：① 数据库策略 RLS；② 服务端代码统一授权层；③ 凭据作用域（粗粒度） |
| 数据完整性 | 唯一、外键、版本号 | 数据库（不是权限，不能替代授权） |
| 端侧隐藏 | 不显示无权限按钮 | 前端（只做体验，永远不算安全裁决） |

### 1.1 数据端安全分级（选库前必须声明）

| 级别 | 数据端能力 | 典型 | 谁能直连数据库 | 权限裁决在哪 |
|---|---|---|---|---|
| **L0 无安全** | 只存数据，库级账号/令牌 | 普通 MySQL/Postgres 账号、Redis、对象存储 key、Turso 单库读写/只读令牌 | 不能给浏览器（给了=全库） | 必须服务端 |
| **L1 粗粒度作用域** | database-per-tenant + 每库令牌、前缀策略、粗粒度只读/租户令牌 | Turso 每租户一库一发 token、对象存储按前缀策略、部分 Firebase 规则 | 仅限“单租户内共享/只读公开”；不能按用户控权 | 租户间靠数据端；租户内按用户/角色仍要服务端 |
| **L2 原生 RLS** | 库按每用户令牌/JWT 逐行执行策略 | Postgres RLS（Supabase/PostgREST、Neon 类）、PocketBase 规则 | 可（带用户 JWT 的短时令牌） | 数据库策略（简单 CRUD/隔离）；复杂业务/多步事务/第三方密钥仍要服务端 |
| **L3 BaaS 全套** | Auth + RLS + Storage 策略一体 | Supabase / Firebase / PocketBase | 可 | BaaS 规则为主 + 函数补业务 |

- **Turso 明确归 L0/L1**：`rowSecurity: none`，`credentialScope: db-wide | db-per-tenant`，`directFromBrowser: readonly-public-only | forbidden`。按用户/角色授权只能服务端裁决。
- **热铁盒 KV、对象存储、Redis 均属 L0/L1**；只有 Postgres+RLS 类为 L2。
- **凭据暴露红线**：进入浏览器/静态包的凭据只能是公开只读 token、每用户短时受限 token（仅 L2/L3）、预签名 URL；库级读写 token、`service_role`、SMTP/支付/AI 密钥绝不能进前端或静态包。服务端密钥只由目标画像在构建期/运行期注入服务端；客户端只拿公开配置。

## 二、契约字段：数据端安全能力、授权模型与用例安全元数据

### 2.1 数据源 `security` 能力声明（扩展 `data-source.md`，适配器必须同步）

| 字段 | 取值 | 说明 |
|---|---|---|
| `rowSecurity` | `none` / `native-rls` / `external-policy` | 库/外部是否具备行级策略裁决 |
| `credentialScope` | `db-wide` / `db-per-tenant` / `per-user-token` / `service-only` | 凭据能收窄到什么作用域 |
| `tenantIsolation` | `none` / `per-database` / `per-row` | 多租户隔离粒度 |
| `directFromBrowser` | `allowed-with-user-token` / `readonly-public-only` / `forbidden` | 浏览器能否直连及前提 |
| `authIntegration` | `none` / `jwt-verified-by-engine` / `postgrest-jwt` / `baas-auth` 等 | 与认证引擎的信任链 |
| 既有能力 | `query/filter/sort/group/join/transaction/atomic/migration` | 原数据契约能力保留，与安全能力并列声明 |

示例（能力口径，用于目标画像与服务端校验；不替换现有适配器实现）：

| 数据端 | 级别 | rowSecurity | credentialScope | tenantIsolation | directFromBrowser | authIntegration |
|---|---|---|---|---|---|---|
| IndexedDB（本机） | L0 本机 | none | service-only（本机） | none | forbidden（非网络库；本机可信假设） | none |
| 普通 MySQL / Postgres 账号 | L0 | none | db-wide | none | forbidden | none |
| Redis / 对象存储 key | L0 | none | db-wide | none | forbidden | none |
| Turso 单库 token | L0 | none | db-wide | none | readonly-public-only | none |
| Turso database-per-tenant | L1 | none | db-per-tenant | per-database | forbidden（租户内按用户控权不行） | none |
| Supabase / PostgREST / Postgres RLS | L2/L3 | native-rls | per-user-token（前端）/ service-only（服务端） | per-row | allowed-with-user-token | postgrest-jwt / baas-auth |
| 热铁盒 KV | L0 | none | service-only | none | forbidden | none |
| 托管 Postgres HTTP Data API | L2（若有 RLS）或无 | 视实现 | 视实现 | 视实现 | 视实现，默认 forbidden | jwt-verified-by-engine 或 none |

### 2.2 授权模型三选一（默认 `server`）

| authzModel | 适用 | 裁决点 | 前提/禁止 |
|---|---|---|---|
| `server`（默认） | 云函数/常驻/边缘/传统 API；Turso/MySQL/KV/所有 L0/L1 数据端 | 服务端统一授权层（PEP 中间件 + PDP 策略/对象归属/租户校验） | 默认最稳；密钥只在服务端；可测试、可审计 |
| `database-rls` | **仅 L2/L3** 数据端（Postgres RLS/Supabase/PostgREST 等） | 数据库策略逐行裁决 | 必须每用户短时令牌/JWT；策略版本化与越权回归；复杂业务/多步事务/第三方密钥仍需 `server` 补充；不得同时混用两个权威（混合多后端必须声明唯一权威） |
| `token-scope` | 仅租户级/只读公开/短时预签名 | 凭据作用域（粗粒度） | **不是用户级权限系统**；租户内按用户/角色授权不可用 |

- 统一授权接口：`authorize(actor, action, resource, ctx) → allow | deny | not-found`；PEP 执行点（服务端中间件）与策略规则（D09/D06）分离，领域对象归属规则归 D06，但必须有统一结果与审计。
- AuthN 与 AuthZ 分离：AuthN 负责登录、会话/令牌签发校验、会话存储适配器（库表/KV/JWT 无状态）、刷新/吊销/CSRF；会话形态由目标画像生成（见 R5），业务不写死 Cookie/Bearer。

### 2.3 用例安全元数据（接 `runtime-portability.md` §0.3 单一源）

在原有 `permission` 之外补齐：`resourceScope`（`own` / `tenant` / `role` / `public`）、`authzModel`（`server` / `database-rls` / `token-scope`）、`tenantKey`（如 `tenantId` / `userId`）、`audit`（是否审计及要点）、`credentialExposure`（`none` / `public` / `user-token` / `service-key`）。构建期校验：

1. 用例 `authzModel` ⊆ 目标投影支持的授权模型；不满足 fail-fast（换授权模型/加最小服务端/换 L2/L3 库）。
2. 受保护用例（声明 `permission` 或 `resourceScope != public`）必须声明 `tenantKey`（多租户）与 `authzModel`；`credentialExposure` 只能 `none|public|user-token`（`service-key` 只能出现在服务端用例，且不得进入客户端产物）。
3. 多租户受保护实体必须有 `tenantId`（或 `userId`）并进约束/索引；写用例先过统一授权再进业务。

## 三、安全投影 fail-fast 规则（R1–R5，构建期必须执行）

| 规则 | 触发 | 构建期动作 |
|---|---|---|
| **R1** | 静态产物/client 配置出现库级读写 token、`service_role`、SMTP/支付/AI 密钥 | 构建失败（凭据暴露红线） |
| **R2** | 受保护数据 + 非 RLS 数据端 + 无服务端形态（`client-only`） | 构建失败；给替代：① 加最小云函数/常驻；② 换 L2/L3 库（RLS/BaaS）；③ 改公开只读 |
| **R3** | `client-only` 直连任何数据库 | 必须 `directFromBrowser` 允许（`allowed-with-user-token`；公开只读可 `readonly-public-only`）且每用户短时令牌；否则失败 |
| **R4** | 用例声明 `permission` 且 `requires.auth`，但目标投影无服务端且非 RLS | 构建失败（无合法裁决点） |
| **R5** | 会话形态与会话存储 | 由目标画像生成：同源→HttpOnly Cookie + CSRF；跨域→Bearer 或 `SameSite=None; Secure`；函数→JWT 或外置会话表；**禁进程内会话**（呼应 `runtime-portability.md` PT-01-07） |

不满足时统一给三选一替代建议：**加最小服务端（云函数/常驻）/ 换 L2·L3 数据端 / 改公开只读**（或换授权模型）。不允许静默降级，也不允许用“前端隐藏按钮”充当安全。

## 四、组合矩阵（权限 × 认证 × 数据端 × 运行形态；≥16 格）

图例：✅ 能处理（按说明）｜⚠️ 能但有硬限制｜❌ 处理不了（契约应拦下并发替代建议）。

| # | 运行形态（交付/运行位置） | 数据端（安全级别） | 认证 / 会话 | 裁决点（authzModel） | 判定与前提 | 凭据暴露 | 不成立时替代 |
|---|---|---|---|---|---|---|---|
| 1 | 纯静态 + 浏览器（T0） | IndexedDB 本机（L0 本机） | 本机口令 | 端侧本机可信假设 | ✅ 单机个人数据/单机工具；不能防本机用户改数据；多人共享❌ | 不暴露库凭据 | 多人共享→加最小云函数或 L2 库 |
| 2 | 纯静态 + Turso 公开只读 | Turso L0/L1 · 公开只读 token | 无 | token-scope（只读公开） | ✅ 仅公开内容；写操作/私有数据❌ | 公开只读 token 可进客户端（仅公开数据） | 私有数据→云函数或 L2/L3 库 |
| 3 | 纯静态 + Turso 按用户/角色控权 | Turso L0/L1 | 登录也要授权 | **无合法裁决点** | ❌ Turso 无 RLS；浏览器持库级 token=全库权限 | 若给客户端=库级 token 全暴露（违规 R1） | ①加最小云函数/常驻 ②换 L2/L3 库 ③改公开只读 |
| 4 | 纯静态 + 普通 MySQL/Postgres 直连 | L0（仅库账号） | 任意 | 无 | ❌ 把库账号给浏览器=全库读写（R2/R3/R4） | 库账号全暴露（违规 R1） | 同上三选一 |
| 5 | 纯静态 + Supabase/PostgREST RLS（简单 CRUD） | L2/L3 · native-rls | BaaS Auth / 每用户 JWT | database-rls | ✅ 按用户/租户逐行隔离；⚠️ 复杂业务规则/多步事务/支付等第三方密钥仍需云函数；策略要版本化+越权回归 | anon key + 用户 JWT；service_role 绝不进前端 | 复杂业务→加云函数/BFF |
| 6 | 纯静态 + BaaS 全套（Auth+RLS+Storage） | L3 | BaaS Auth | database-rls / token-scope（Storage 预签名） | ✅ 标准 CRUD/文件策略；敏感业务/第三方调用加函数 | 用户 JWT/短时令牌；service_role 只在服务端 | 复杂业务→加函数 |
| 7 | 热铁盒静态 + 云函数 + Turso（会话 Cookie+函数裁决） | Turso L0/L1 · 服务端 token | 云函数会话（同源 Cookie+CSRF）或 JWT；会话存 Turso 表或签名令牌 | server | ✅ 标准推荐搭配（TKB-官网式）；前提：出站 HTTP 实测、Turso HTTP 适配器、垫片（HMAC/SHA-256/随机/base64/TextEncoder）、服务端 token 构建注入 | 静态包仅公开配置；Turso token 只在函数内注入 | 无服务端又需保护→按 #3 处理（拦下） |
| 8 | 热铁盒静态 + 云函数 + 热铁盒 KV | KV L0 · service-only | 云函数会话 | server | ⚠️ 小数据/配置/会话/简单对象可用；无查询/事务/RLS，列表要自建索引键；复杂关系❌换远端库 | KV 凭据只在服务端 | 复杂关系→换远端 SQL/Turso/HTTP Data API |
| 9 | 热铁盒静态 + 云函数 + 托管 Postgres HTTP Data API / Supabase REST | L2（若库侧有 RLS）或 L0 经服务端 | 云函数会话；或透传用户 JWT | server（service key）或 database-rls（透传 JWT） | ✅ 需 HTTP 适配器；透传 JWT 时信任链一致；两处裁决不混，声明唯一权威 | service key 只在服务端；用户 JWT 可到客户端 | 适配器缺口→补 HTTP 适配器 |
| 10 | 静态 + 跨域云函数 + Turso（Bearer） | Turso L0/L1 · 服务端 token | Bearer JWT（函数签发/校验） | server | ✅ 需 CORS 白名单+预检；无 Cookie 省 CSRF，但防 XSS 偷 token；token 服务端注入 | 静态仅公开配置；Bearer 存客户端需防 XSS；库 token 在服务端 | 同 #7 服务端裁决；跨域配置由画像生成 |
| 11 | 自备常驻（同机/反代）+ 本机 SQLite/Postgres | L0（服务端持有） | 同源 Cookie + CSRF | server | ✅ 最自由；须守可移植红线（以后转云函数需外置库/会话/任务） | 库凭据/文件只在服务端 | 需转云函数→外置库+会话表+outbox |
| 12 | 自备常驻（异机）+ 远端库/Turso | L0/L1（服务端） | Bearer / 跨站 Cookie | server | ✅ 需 CORS/凭据策略与域名配置 | 库 token 只在服务端 | 跨域由目标画像生成 CORS/Bearer |
| 13 | 边缘函数 + Turso/托管 HTTP 库 | L0/L1 或 L2（经 HTTP） | JWT | server 或 database-rls | ⚠️ 可用但更受限：无本地盘/SQLite、CPU/包体小；先核实边缘出站与加密 API 与垫片 | 密钥只在边缘环境/构建注入 | 不满足→换 T1 云函数或 T2 常驻 |
| 14 | 静态+云函数/常驻 + 对象存储私有桶 | 对象存储 L0/L1（服务端签名） | 会话 | token-scope（短时预签名 URL）+ server（签发） | ✅ 大文件标准解；公开桶放私有文件❌ | 预签名 URL 短时暴露；桶 key 仅服务端 | 公开桶暴露私有文件→改私有桶+签名 |
| 15 | 纯静态 + 外部 SaaS（Auth0/Firebase 等） | L3（视产品规则） | SaaS Auth | database-rls / external-policy | ✅/⚠️ 取决于 SaaS 是否提供行级/规则；无规则则按 L0/L1 处理必须服务端 | 仅公开配置/用户令牌；服务密钥不入前端 | 无行级规则→加最小服务端或换 L2/L3 |
| 16 | 混合多后端（如热铁盒函数 + Supabase / 多数据端） | 多数据端 | 各自 | 两边都判=⚠️ | ⚠️ 仅当声明**唯一裁决权威**；否则权限裂缝；契约/测试要求声明唯一权威与边界 | 各端凭据分别管理；客户端仅公开/用户令牌 | 不能唯一权威→收敛为单一服务端裁决或单库 RLS |
| 17 | 纯静态 + 对象存储公开只读 + IndexedDB | 对象存储 L0/L1 公开 + 本机 | 无/本机 | token-scope（公开只读）/本机 | ✅ 公开静态资源只读 + 本机个人数据；私有写操作❌ | 公开只读凭据可暴露（仅公开数据） | 私有写→加云函数或 L2/L3 库 |
| 18 | 桌面壳（方向）+ 本机 SQLite | L0 本机 | OS 用户/本机口令 | 端侧本机可信假设 | ⚠️ 单机个人数据可用；多用户共享/多租户需服务端；本地盘仅 T2 | 本机数据无网络暴露 | 多人共享→云函数/常驻+远端库 |
| 19 | 自备常驻多实例 + 本机 SQLite/本地盘 | 本地盘 SQLite | Cookie/令牌 | server | ⚠️ 多实例不共享本地盘；只能单实例或改共享远端库；会话/幂等/任务一律外置 | 不暴露本机路径/凭据 | 改远端库 + 外置会话/outbox |
| 20 | 纯静态 + 热铁盒 KV 按用户控权 | KV L0 · service-only | 无服务端 | **无合法裁决点** | ❌ KV 无 RLS/无查询；浏览器直连=全量 KV 暴露 | 客户端不能持 KV 凭据（违规 R1） | 加最小云函数/常驻或换 L2/L3 库 |

**三条归纳规矩**：① 有 T1/T2 服务端 → 默认服务端裁决（最稳、可测试、密钥不外泄），数据端只存数据；② 纯静态直连库只允许 L2/L3 有 RLS/规则 + 每用户短时令牌，否则构建期拦截；③ 租户级/只读令牌只是粗粒度作用域，不等于权限系统。

## 五、平台缺口与批次归属（不改运行时代码，本批只落契约/特性/门禁）

| 缺口 | 内容 | 归属 |
|---|---|---|
| 目标画像安全字段 | 每个目标平台声明 provides.security：能否出站、有无加密垫片、能否注入服务端密钥、支持的会话方式/授权模型；热铁盒 `outboundHttp` 仍 `unknown` | S72（画像/矩阵含用例等级与安全字段） |
| 平台垫片 | 补 HMAC-SHA256、SHA-256、随机数、base64、TextEncoder、fetch；无定时器下的令牌过期改为请求时检查 | S77（垫片接线） |
| 数据适配器 | Turso HTTP 适配器（只用 fetch，不依赖 libSQL SDK）；Supabase/PostgREST HTTP 适配器（service key 或透传用户 JWT 两种模式）；对象存储预签名适配器；每个带 `security` 能力声明与契约测试 | S74（数据/认证适配器解耦） |
| 统一授权中间件 | 云函数/常驻/边缘共用 `authorize` 中间件：解析会话→加载策略→对象归属/租户校验→审计；业务用例不各写 if | S74 |
| 能力实测 | 热铁盒出站 HTTP、npm、超时/内存/包体、KV 限制、定时触发；结果写进部署矩阵/画像（unknown 不当 provides） | S72/S77 |
| 越权测试矩阵 | 跨用户/跨租户改 id、改 role、无/过期/重放 token、前端直连库、RLS 策略回归；静态包凭据扫描 | S72/S74/I03（本批先落契约测试与凭据红线规则） |
| 样板 | S80 三类样板补安全搭配：① 纯静态本机（本机口令）；② 热铁盒静态+云函数+Turso（会话 Cookie+函数裁决）；③ BaaS RLS 直连（每用户 JWT）作对照；每个带越权测试 | S80 |
| 目标画像安全投影 | 目标画像校验 `usecase authzModel ⊆ target supports`；R1–R5 构建 fail-fast | S72/S77 |

**开发约定写死（给项目开发者）**：① 开工三问——数据多敏感、谁登录、谁裁决；无服务端又要保护→默认推荐加最小云函数或换 L2/L3 库；② 受保护数据一律带 `tenantId/userId` + `version`，写用例先过统一授权再进业务；③ 页面永不直接连数据库（除非声明 RLS 直连且每用户短时令牌），前端只拿公开配置；④ 数据库账号/令牌/密钥只在服务端注入，`.env` 不进仓库/静态包；⑤ 换数据端/认证只换适配器与画像，业务不写“是否热铁盒/是否 Turso”分支。

## 六、流程修正：组合推演法（写入项目特性技能与开工流程）

每次架构/契约/方案变更的必经步骤（不再等用户举反例）：

1. **列轴**：运行形态（前端/后端）× 数据端 × 认证 × 裁决点 × 交付单元 × 渲染宿主。
2. **笛卡尔积裁剪**：逐格标 ✅/⚠️/❌，写清“裁决点 + 凭据暴露”（参考 §四组合矩阵）。
3. **每个 ❌ 给替代并落门禁**：加最小云函数/常驻、换 L2/L3 库、改公开只读；落进安全投影 R1–R5 与越权测试。
4. **红队问题**：“用户能绕过谁？”——改 id、改 role、抓 token、直连库、读静态包、重放请求。
5. **历史项目逐个套验**：TKB-官网=热铁盒+云函数+OSS+Turso（服务端裁决）、家居站=静态本机、进销存=本机认证数据、headless-shell=多后端、主控台=SPA+API。

## 七、ADR-0055 安全轴（待拍板，随定稿一并给）

ADR-0055 讨论稿增加“安全轴”并列项（不改其 `proposed` 状态，不替用户拍板）：

1. 授权裁决模型默认：`server`（建议默认）还是允许简单 CRUD 用 `database-rls`？是否接受“纯静态直连库仅限 L2/L3 RLS + 每用户短时令牌，其余构建拦截”？
2. 首批中心化数据服务选型（自建 Postgres / Turso / Supabase 类 BaaS / 云函数+KV）及其数据端分级；直接影响“默认服务端裁决”还是“RLS 直连”。
3. 热铁盒出站 HTTP 是否可访问 Turso/Postgres HTTP API（决定热铁盒+Turso 是否成立的关键前提，先实测再写画像）；是否允许受控 npm 或只允许 fetch 手写适配器。
4. 认证形态（单机本地账号 vs 远端会话/JWT vs BaaS Auth）与会话存储策略（外置会话表 vs 无状态 JWT）。
5. 认证/授权失败是否统一 `deny` 还是区分 `not-found` 防枚举（对象级授权口径）。

## 八、本契约验收判据

1. §四组合矩阵 ≥16 格（本版 20 格），每格有判定、裁决点、凭据暴露；❌ 均有替代建议，且可对应 R1–R5 规则。
2. 数据端 `security` 字段、授权模型三选一、用例安全元数据与 `runtime-portability.md` 的 `minTier/requires` 能一起被构建读取；`usecase authzModel ⊆ target supports` 校验失败即 fail-fast。
3. 契约测试覆盖：Turso 无 RLS 按用户控权 ❌、纯静态+RLS 简单 CRUD ✅、热铁盒+云函数+Turso 服务端裁决 ✅、热铁盒+KV ⚠️、混合多后端唯一权威、R1–R5 触发与替代建议、R5 会话形态矩阵。
4. `data-source.md` / `auth.md` / `delivery-runtime-matrix.md` / `deployment.md` / ADR-0055 已互链并标出缺口归属；`规则清单.md` 登记 `R-SEC-03/04`；测试矩阵登记 `security-projection` 场景。
5. 平台缺口（热铁盒出站实测、Turso HTTP 适配器、Supabase/PostgREST HTTP 适配器、HMAC/SHA-256 垫片、统一 authorize 中间件、越权测试矩阵、S80 两个对照样板）已写入 S72/S74/S77/S80 执行卡范围；ADR-0055 增安全轴并保持 `proposed`。
