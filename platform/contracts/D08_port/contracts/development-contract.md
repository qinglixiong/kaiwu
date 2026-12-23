# 开发契约 v1（12 条·唯一正本）：零基础开发者只写业务契约，平台负责投影/换档/优雅降级

状态：S72 前置冻结（2026-12-24；替代 S71C `runtime-portability.md` §0-C.1.1 的 8 条）。本文件是开发契约 12 条的唯一正本；配套 4 份 JSON Schema 在 `platform/contracts/D08_port/schemas/`，工具在 `platform/delivery/I01_build/tools/`：`portability-analyze.mjs`（`analyze`，静态分析/迁移评分）、`adapter-conformance.mjs`（`conformance`，每端口一致性套件 × 档位矩阵）、`project.mjs`（`project`，manifest + Capability Profile → 适配器清单 + composition root + 报告）。术语对齐行业：Ports & Adapters、DDD、12-Factor、Transactional Outbox、Local-first Sync、RLS、OpenTelemetry、Contract Testing、Composition Root / Composition Root Projection、**Graceful Degradation（优雅降级）**、**Capability Profile / Tier Preset**。

原则：**一条规则 = 开发者写什么（输入）/ 平台派生什么 / 门禁怎么查（可验证）**。开发者不写部署目标、档位、引擎、适配器、厂商、平台分支、降级逻辑；平台不改业务代码，只生成 composition root、适配器绑定与报告。自由 = 实现自由；物理边界（离线不能实时扣款/跨机即时、无硬件不能打印）如实告知。**外部服务三分法**：① HTTP(S) 请求-响应 + `network.outbound` + CORS/鉴权匹配 → 全联网档 `tier-independent`；② 浏览器原生长连接客户端（WebSocket/SSE）→ 需 `realtime.duplex` 含客户端；③ 入站 webhook/原始 TCP/SMTP/AMQP/服务端长驻/队列消费 → 需服务端承载（`network.inbound`/`compute.background`），不通用。**端口技术中立**：`DocumentStore`/`KeyValueStore`/`BlobStore`/`IdentityProvider`/`PolicyDecisionPoint`/`Notifier`/`Clock`/`JobQueue`/`Scheduler`/`SearchIndex`/`RealtimeChannel`/`RpcEndpoint`/`AuditLog`/`PaymentGateway`/`MailGateway`/`BackupTransfer` 等是端口，HTTP/SQL/WebSocket 是适配器协议。

---

## 一、12 条全景（开发者写 / 平台派生 / 门禁查）

### 1. 核心纯净与模块边界
- **开发者写**：领域模型、用例、端口定义；模块间只经用例接口与端口通信。
- **平台派生**：组装入口（composition root）、UI/函数/常驻/边缘入口（`project.mjs` 生成，不改 core）。
- **门禁查**：core 不得 import 框架/运行时（`node:*`/`bun:*`/`fs`/`process`/`path`/`http`）/DB 驱动（`mysql2`/`pg`/`sqlite3`）/HTTP 客户端（`axios`/`node-fetch`）/UI 框架（`react`/`vue`）；不得 `import.meta.env`、`process.env`；跨模块不得 import 内部实现。由 `R-ARCH-02/03`（`检查依赖方向.mjs`）+ `检查可移植红线.mjs` + `analyze` 的 `core-boundary`/`env-check` 规则守。

### 2. 端口技术中立
- **开发者写**：业务语言命名的出站端口（`DocumentStore`/`BlobStore`/`KeyValueStore`/`IdentityProvider`/`PolicyDecisionPoint`/`JobQueue`/`Scheduler`/`HttpGateway`/`Clock`/`IdGenerator`/`Notifier`/`Crypto`/`Logger`/`Metrics`/`Tracer`/`SearchIndex`/`Cache`/`PaymentGateway`/`FileStorage`/`RealtimeChannel`/`WebhookReceiver`/`Config` 等）及方法语义。
- **平台派生**：每个端口按目标 Capability Profile 选适配器（本地/HTTP/长连接客户端/函数/边缘/云服务），同一端口可同时有本地与 HTTP 适配器；每端口有 conformance suite id。
- **门禁查**：端口名/方法签名不得含 `HTTP/SQL/DB/Redis/WebSocket/fetch` 等技术词；每端口有 conformance suite 并在每个目标档跑通（`adapter-conformance.mjs` + `port-adapter-conformance.test.mjs`）。

### 3. 数据契约单一源
- **开发者写**：实体 Schema（`schemas/entity.schema.json`）：归属字段 `id/userId/tenantId/version/syncState/updatedAt/deletedAt`、敏感级别 `sensitiveLevel`、唯一/索引、冲突粒度 `row|field`、迁移脚本与 `schemaVersion`、业务字段 `fields`。
- **平台派生**：本地表/索引（IndexedDB/OPFS）、远端 API/HTTP DB 映射、RLS 列映射、数据包导入导出、迁移执行器（expand-contract）。
- **门禁查**：Schema 通过校验；含全部归属字段；有 `schemaVersion`/`migration`；冲突粒度合法；业务代码无存储方言查询（`analyze` 的 `schema/entity` 规则 + 契约测试）。

### 4. 用例契约定型
- **开发者写**：每个用例声明 10 项（`schemas/use-case.schema.json`）：① 意图与 actor；② 输入输出 Schema（`io`）；③ 前置不变量（`preconditions`）；④ 状态机迁移（`stateMachine`）；⑤ 授权意图（动作+资源+范围）；⑥ 幂等键（`idempotencyKey`）；⑦ 事务边界（`transactionBoundary`，仅 `single-store|none`）；⑧ 副作用交付语义（`sideEffectDelivery`：`at-most-once|at-least-once|exactly-once-effect` + 目标 + 保序维度 `none|per-aggregate|per-tenant`）；⑨ 冲突策略（`conflictPolicy`：`LWW|field-merge|server-rule|manual|CRDT`）；⑩ 事件/错误/性能预算（`events`/`errors`/`performanceBudget`）。
- **平台派生**：调用链、DTO 校验、状态机守卫、幂等处理、事务/Outbox/SAGA 选择、审计事件、错误文案映射、限流；`minTier/requires/authzModel/fallback` 等运行字段全部平台派生，不写进用例。
- **门禁查**：10 项齐全；未声明幂等/授权/错误表不通过；状态迁移图可执行校验（from/to 在 states 内）；语义冲突必须权威端校验（`server-rule`/`manual` 由服务端裁决标记）；契约测试 `development-contract.test.mjs`。

### 5. 延迟效果显式声明
- **开发者写**：每个跨服务/跨设备/需在线的副作用声明 effect：名称、载荷 Schema、目标端口、触发时机（立即/下次在线/定时）、重试/死信/对账、保序键、稳定幂等键。
- **平台派生**：Outbox 表/队列、执行器（请求内/在线恢复 flush/函数/定时触发）、幂等消费、死信/对账任务；**Outbox = at-least-once**，仅按聚合保序；消费端用稳定 ID 幂等去重；语义冲突交权威端。
- **门禁查**：核心/页面禁止裸 `fetch`/`send` 产生副作用（`analyze` 的 `bare-fetch-side-effect`）；effect 必须声明且被用例引用；at-least-once 语义与幂等键必填；`Transactional Outbox` 契约测试覆盖重复投递/恢复/死信。

### 6. 策略声明式单一源
- **开发者写**：一份授权 DSL（`schemas/policy.schema.json`）：主体/角色/属性、动作、资源、行级条件、token claims Schema；默认拒绝（`defaultDeny: true`）。
- **平台派生**：编译/加载到执行点：`local-policy`（本机裁决）、`server-policy`（服务端）、`db-rls-policy`（数据库 RLS）、`baas-policy`（BaaS 规则），按画像选一或组合；同一 `authorize` 接口四处求值一致。
- **门禁查**：每用例授权动作有策略覆盖；失败默认拒绝；策略语法与 claims 校验通过；无散落 `if (role === ...)` 鉴权（`analyze` 的 `authz-inline` 规则）。

### 7. 界面只依赖视图模型
- **开发者写**：页面消费用例返回的 view model；能力中立组件（按钮/表格/表单等由设计系统提供）；状态（加载/空/错误/离线/无权限）；i18n key。
- **平台派生**：路由/存储/通知/剪贴板/相机/定位等经端口；外壳/主题/多端布局；统一“待同步/离线/死信/冲突”状态组件由投影生成。
- **门禁查**：页面不得直接 import 端口、存储、网络、环境判断（`analyze` 的 `page-direct-port`/`page-env`）；不得出现平台分支（`if (tier)`/`if (platform)`/`isStatic`）；可访问性基线检查（现有 A10 门禁）。

### 8. 清单只写业务意图
- **开发者写**：`manifest`（`schemas/manifest.schema.json`）：角色、模块（`required` 必需/可选）、实体、用例、外部服务（逻辑名+配置键+三分法类别）、数据规模、一致性要求（离线/实时/交付语义）、信任期望（`device-owner|shared|database-rls`）、受众设备。
- **平台派生**：从意图 + 目标 Capability Profile 求解能力需求 → Tier Preset → 适配器清单 + composition root + projection 报告（功能×档位实现表/保真度/风险/缺口）；默认不裁任何模块/用例。
- **门禁查**：manifest 不出现部署目标/技术栈/档位/厂商（禁止键与值扫描：`deploymentTarget`/`topology`/`tier`/`engine`/`adapter`/`vendor`/`provider`/`cloud`）；必须声明模块必需性与一致性/信任期望；Schema 校验通过。

### 9. 配置与凭据分离
- **开发者写**：公开配置键名 + Schema + 默认值；密钥只按名字引用（值由环境注入）；敏感字段标签（`sensitive: true`）。
- **平台派生**：构建期/运行时注入；密钥落点检测与风险告知（不阻断）+ 升级选项（短时用户令牌/OIDC+PKCE/代理函数/列加密/allowlist/换 L2 RLS 库）。
- **门禁查**：代码无密钥字面量（`analyze` 的 `secret-literal`）；无环境判断（`process.env`/`import.meta.env`/`NODE_ENV`）；未声明配置键不得读取；敏感字段未打标签不通过（实体 Schema/测试）。

### 10. 测试在端口层
- **开发者写**：领域/用例单测用平台内存适配器；关键用例声明离线/冲突/重复投递/恢复场景。
- **平台派生**：适配器一致性套件、档位矩阵测试、离线/故障模拟器、E2E 场景生成；用例测试不依赖真实环境/真实密钥。
- **门禁查**：单测不得连真实外部服务/真实密钥（`analyze` 的 `test-live-service`/`secret-literal`）；声明场景必须过；端口 conformance 全绿（`adapter-conformance.mjs` 矩阵）。

### 11. 可观测与隐私
- **开发者写**：结构化事件名、日志字段（敏感级别决定是否脱敏）、指标名与类型、trace 传播约定。
- **平台派生**：Logger/Tracer/Metrics 适配器（控制台/OTel/本地缓冲+在线 flush）。
- **门禁查**：事件名规范；敏感字段不得出现在日志（`analyze` 的 `log-sensitive` 规则 + 评审清单）；延迟效果需带 trace 上下文（Outbox 记录 `traceId`）。

### 12. 演进与兼容
- **开发者写**：对外 DTO/API 用 OpenAPI/JSON Schema；迁移脚本；弃用周期；数据包格式（JSONL + Schema 版本）。
- **平台派生**：迁移执行、版本协商、旧客户端兼容、导出/导入；破坏性变更校验。
- **门禁查**：破坏性变更缺迁移或弃用说明不通过（`analyze` 的 `schema-version`/`migration` 规则 + 评审）；数据包可往返校验（导出→导入等价）；`schemaVersion` 必须递增。

---

## 二、平台派生清单（开发者一律不写）

1. 能力需求求解（manifest 意图 + Capability Profile）→ Tier Preset → 具名能力键（`network.outbound/inbound`、`storage.persistent/quota`、`compute.cpuMs/memoryMb/background`、`secrets`、`realtime.duplex`）。
2. 端口 → 适配器选择表（实现格）；未命中给优雅降级实现（非裁剪）或平台缺口（缺降级配方）。
3. 组装入口（composition root）生成：按投影结果绑定适配器，**不重写业务代码**；core 依赖方向由架构测试/门禁守。
4. 数据同步/冲突引擎：按实体冲突粒度与用例冲突策略执行；语义冲突交服务端/权威端校验。
5. 身份与会话：本机 `local-realm` / OIDC+PKCE / JWT / Cookie Session / BaaS 用户；token claims 注入。
6. 策略编译与分发：DSL → `local-policy` / `server-policy` / RLS 策略 SQL / BaaS 规则。
7. 延迟效果执行器：请求内直发 / 本地 Outbox + 在线 flush / 函数触发 / 定时触发；重试、死信、对账。
8. 配置与密钥注入：构建期公开配置、运行时密钥、静态包风险检测与告知 + 升级选项。
9. 可观测性适配：控制台/OTLP 端点/本地缓冲。
10. 构建产物：静态站点、函数入口、SSR/边缘、资源缓存与指纹。
11. 测试套件生成：端口一致性、档位矩阵、离线/冲突/恢复模拟。
12. 报告生成：功能×档位实现表（保真度 `exact/local-equivalent/deferred/approximated`）、运行环境风险告知、平台缺口清单、迁移评估（`analyze`）。

---

## 三、支撑机制映射

- **换运行位置/换档**：core 不变；只换 composition root 的适配器绑定；能力不满足走优雅降级或延迟效果（Transactional Outbox）。
- **换数据服务**：`DocumentStore` 等端口不变；适配器可换 IndexedDB/OPFS、Turso SQL over HTTP、Postgres/Supabase Data API、热铁盒 KV（超 65535 字符自动分片）、SQLite 或服务端 HTTP 代理。外部①类 HTTP 服务全联网档通用；②/③类按 `realtime.duplex`/`network.inbound`/`compute.background` 判定。
- **换身份与鉴权**：`IdentityProvider` + `PolicyDecisionPoint`；单机 `local-realm + local-policy`（UX 级，不冒充分享数据安全）；共享在线 `server-policy`/`db-rls-policy`；浏览器直连 + 用户令牌 + RLS 为 **L2 一等公民**。
- **离线/弱网**：本地适配器作主存储或缓存；同步引擎按版本/字段合并；Outbox 待在线 flush；at-least-once，幂等消费，仅按聚合保序，死信/对账。
- **零人工改码**：靠“契约守全 + 端口有适配器”保证；平台只生成 composition root，不改业务代码；`analyze` 扫描违规依赖。
- **风险告知**：凭据/敏感数据/无 RLS 由规则检测并告知 + 升级选项，不阻断构建。
- **可验收**：`analyze` 报告 + `conformance` 全绿 + 档位矩阵 E2E + `project` 报告（功能×档位实现表 + 保真度 + 风险告知 + 平台缺口）。

---

## 四、机器门禁与 Schema 清单

| 资产 | 路径 | 说明 |
|---|---|---|
| 实体 Schema | `platform/contracts/D08_port/schemas/entity.schema.json` | 归属字段/敏感级别/冲突粒度/迁移/schemaVersion |
| 用例 Schema | `platform/contracts/D08_port/schemas/use-case.schema.json` | 10 项业务声明（含交付语义/保序/冲突策略） |
| 清单 Schema | `platform/contracts/D08_port/schemas/manifest.schema.json` | 只写业务意图；禁部署目标/ vendors/档位/引擎/适配器 |
| 策略 Schema | `platform/contracts/D08_port/schemas/policy.schema.json` | 主体/动作/资源/行条件/claims/默认拒绝 |
| `analyze` | `platform/delivery/I01_build/tools/portability-analyze.mjs` | core 依赖方向、运行时/环境判断、裸 fetch 副作用、密钥字面量、页面直连端口、用例元数据齐全、策略覆盖、实体归属字段、schema 版本；输出迁移评分与分档结论 |
| `conformance` | `platform/delivery/I01_build/tools/adapter-conformance.mjs` | 每端口一致性套件 × 档位矩阵（离线/恢复/冲突/重复投递模拟） |
| `project` | `platform/delivery/I01_build/tools/project.mjs` | manifest + Capability Profile → 适配器清单 + composition root + 报告（不裁功能、不改 core） |

门禁接线：`检查全部.mjs` 的 `运行时可移植三形态契约测试（R-PORT-02）` 步骤运行 `runtime-portability-contract.test.mjs`、`security-projection-contract.test.mjs`、`development-contract.test.mjs`、`port-adapter-conformance.test.mjs`、`portability-analyzer.test.mjs`、`project-projection.test.mjs`、`profile-probe.test.mjs`；存量违规走 `检查可移植红线.mjs` 基线只减不增，不新增。**S72 顺序**：契约 v1 冻结 → 工具先行 → 样板验证（同仓 2 + 本机 2：静态本机 / HTTP 服务型，投影到静态本机 / 静态+外部①类HTTP服务 / 热铁盒函数 / 常驻，core 零改动）→ 门禁接线 → `analyze` 重跑本机 10 项目 → 热铁盒画像探针实测回填数字。
