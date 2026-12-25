# 开发契约 v1（12 条·唯一正本）：零基础开发者只写业务契约，平台负责投影/换档/优雅降级

状态：S72 前置冻结（2026-12-24；替代 S71C `runtime-portability.md` §0-C.1.1 的 8 条）。本文件是开发契约 12 条的唯一正本；配套 4 份 JSON Schema 在 `platform/contracts/D08_port/schemas/`，工具在 `platform/delivery/I01_build/tools/`：`portability-analyze.mjs`（`analyze`，静态分析/迁移评分）、`adapter-conformance.mjs`（`conformance`，每端口一致性套件 × 档位矩阵）、`project.mjs`（`project`，manifest + Capability Profile → 适配器清单 + composition root + 报告）。术语对齐行业：Ports & Adapters、DDD、12-Factor、Transactional Outbox、Local-first Sync、RLS、OpenTelemetry、Contract Testing、Composition Root / Composition Root Projection、**Graceful Degradation（优雅降级）**、**Capability Profile / Tier Preset**。

原则：**一条规则 = 开发者写什么（输入）/ 平台派生什么 / 门禁怎么查（可验证）**。开发者不写部署目标、档位、引擎、适配器、厂商、平台分支、降级逻辑；平台不改业务代码，只生成 composition root、适配器绑定与报告。自由 = 实现自由；物理边界（离线不能实时扣款/跨机即时、无硬件不能打印）如实告知。**外部服务三分法**：① HTTP(S) 请求-响应 + `network.outbound` + CORS/鉴权匹配 → 全联网档 `tier-independent`；② 浏览器原生长连接客户端（WebSocket/SSE）→ 需 `realtime.duplex` 含客户端；③ 入站 webhook/原始 TCP/SMTP/AMQP/服务端长驻/队列消费 → 需服务端承载（`network.inbound`/`compute.background`），不通用。**端口技术中立**：`DocumentStore`/`KeyValueStore`/`BlobStore`/`IdentityProvider`/`PolicyDecisionPoint`/`Notifier`/`Clock`/`JobQueue`/`Scheduler`/`SearchIndex`/`RealtimeChannel`/`RpcEndpoint`/`AuditLog`/`PaymentGateway`/`MailGateway`/`BackupTransfer` 等是端口，HTTP/SQL/WebSocket 是适配器协议。

---

## 一、12 条全景（开发者写 / 平台派生 / 门禁查 / 三态标注）

> **三态口径（逐条实测，不把文档声称写成已可机器检查）**：`已有机器门禁`＝已接进 `检查全部.mjs` 的 `R-XXX` 编号门禁/契约测试，写明门禁文件与工具函数；`仅契约文本`＝无门禁，靠契约正文 + `manual` 评审或契约测试样例核验；`平台待建`＝平台尚无投影求解器、适配器目录、真实 conformance 套件或运行 glue 支撑，写明归属部件。三态随平台落地逐项升级，不得超前标注。

### 1. 核心纯净与模块边界
- **开发者写**：领域模型、用例、端口定义；模块间只经用例接口与端口通信。
- **平台派生**：组装入口（composition root）、UI/函数/常驻/边缘入口（`project.mjs` 生成，不改 core）。
- **门禁查**：core 不得 import 框架/运行时（`node:*`/`bun:*`/`fs`/`process`/`path`/`http`）/DB 驱动（`mysql2`/`pg`/`sqlite3`）/HTTP 客户端（`axios`/`node-fetch`）/UI 框架（`react`/`vue`）；不得 `import.meta.env`、`process.env`；跨模块不得 import 内部实现。
- **三态标注**：
  - `已有机器门禁`：`R-ARCH-01/02` 门禁 `platform/governance/J03_rules/门禁/检查依赖方向.mjs`（内核纯与依赖方向）；`R-PORT-01` 门禁 `platform/governance/J03_rules/门禁/检查可移植红线.mjs`（R01–R08，基线只减不增；判定只看本地运行时依赖，不看远程 HTTP API）；`R-PORT-04` 门禁 `platform/governance/J03_rules/门禁/检查换挡diff.mjs`（`modules/`、`shared/ui/` 摘要一致，禁 `node:*`/`process.env`/`NODE_ENV`/`deliveries/`）；`R-PORT-02` 契约测试 `contracts/D08_port/tests/runtime-portability-contract.test.mjs`、`portability-analyze.mjs` 的 `analyzeSource`（已实现 `core-boundary`/`env-check`/`runtime-local`/`module-mutable-state`）、测试 `delivery/I01_build/tools/tests/portability-analyzer.test.mjs` 与 `development-contract.test.mjs`。
  - `平台待建`：平台生成的 composition root 与 UI/函数/常驻/边缘入口（归属：S77 构建投影 + `project.mjs`），当前无真实入口生成门禁。

### 2. 端口技术中立
- **开发者写**：业务语言命名的出站端口（`DocumentStore`/`BlobStore`/`KeyValueStore`/`IdentityProvider`/`PolicyDecisionPoint`/`JobQueue`/`Scheduler`/`Clock`/`IdGenerator`/`Notifier`/`SearchIndex`/`PaymentGateway`/`MailGateway`/`RealtimeChannel`/`AuditLog`/`BackupTransfer` 等）及方法语义；`HTTP`/`SQL`/`WebSocket` 只出现在适配器协议。
- **平台派生**：每个端口按目标 Capability Profile 选适配器（本地/HTTP/长连接客户端/函数/边缘/云服务），同一端口可同时有本地与 HTTP 适配器；每端口有 conformance suite id。
- **门禁查**：端口名不得含 `HTTP/SQL/Redis/WebSocket/KV` 等技术词；每端口有 conformance suite 并在每个目标档跑通。
- **三态标注**：
  - `已有机器门禁`：`R-PORT-02` 契约测试链（`检查全部.mjs` R-PORT-02 执行）：`adapter-conformance.mjs` 的 `runConformance` 已校验 `!/http|sql|redis|websocket|kv/i.test(port)` 与 `suiteId` 对齐；测试 `delivery/I01_build/tools/tests/port-adapter-conformance.test.mjs`、`development-contract.test.mjs`。
  - `仅契约文本`：端口「方法签名」技术词禁止由本条正文与 `R-PORT-03` 人工评审核验（`analyzeSource` 未实现方法签名扫描）。
  - `平台待建`：真实适配器 × 全档位 conformance 套件（当前 `runConformanceMatrix` 仅跑 `createReferenceAdapter` 参考替身；归属：S77/S80 适配器目录与真实适配器接线）。

### 3. 数据契约单一源
- **开发者写**：实体 Schema（`schemas/entity.schema.json`）：归属字段 `id/userId/tenantId/version/syncState/updatedAt/deletedAt`、敏感级别 `sensitiveLevel`、唯一/索引、冲突粒度 `row|field`、迁移脚本与 `schemaVersion`、业务字段 `fields`。
- **平台派生**：本地表/索引（IndexedDB/OPFS）、远端 API/HTTP DB 映射、RLS 列映射、数据包导入导出、迁移执行器（expand-contract）。
- **门禁查**：实体归属字段、`schemaVersion`/`migration`、冲突粒度与敏感级别校验；业务代码无存储方言查询。
- **三态标注**：
  - `已有机器门禁`：`R-PORT-02` `portability-analyze.mjs` 的 `validateContract` 已实现 `entity-required`/`entity-schema-version`/`entity-conflict`/`entity-sensitive`（与 `entity.schema.json` 必填/枚举一致），由 `development-contract.test.mjs`、`portability-analyzer.test.mjs` 执行。
  - `仅契约文本`：业务代码无存储方言查询、expand-contract 迁移流程与 `fields.*.sensitive` 标签完整性按 `R-PORT-03` 人工评审（当前无对应静态扫描）。
  - `平台待建`：4 份 `.schema.json` 的直接校验器（当前 `validateContract` 为硬编码字段检查，未加载 Schema 文件）、本地表/索引/RLS 列映射与迁移执行器（归属：S77 `project.mjs` 扩展与运行 glue）。

### 4. 用例契约定型
- **开发者写**：每个用例声明 10 项（`schemas/use-case.schema.json`）：① 意图与 actor；② 输入输出 Schema（`io`）；③ 前置不变量（`preconditions`）；④ 状态机迁移（`stateMachine`）；⑤ 授权意图（动作+资源+范围）；⑥ 幂等键（`idempotencyKey`）；⑦ 事务边界（`transactionBoundary`，仅 `single-store|none`）；⑧ 副作用交付语义（`sideEffectDelivery`：`at-most-once|at-least-once|exactly-once-effect` + 目标 + 保序维度 `none|per-aggregate|per-tenant`）；⑨ 冲突策略（`conflictPolicy`：`LWW|field-merge|server-rule|manual|CRDT`）；⑩ 事件/错误/性能预算（`events`/`errors`/`performanceBudget`）。
- **平台派生**：调用链、DTO 校验、状态机守卫、幂等处理、事务/Outbox/SAGA 选择、审计事件、错误文案映射、限流；`minTier/requires/authzModel/fallback` 等运行字段全部平台派生，不写进用例。
- **门禁查**：10 项齐全；未声明幂等/授权/错误表不通过；`stateMachine` 仅校验 `initial`/`from`/`to` 落在 `states` 内（非完整状态迁移图可执行校验）；语义冲突必须权威端校验。
- **三态标注**：
  - `已有机器门禁`：`R-PORT-02` `validateContract` 已实现 `use-case-required`/`use-case-idempotency`/`use-case-tx`/`use-case-conflict`/`use-case-delivery`/`use-case-state-machine`（仅状态集合引用检查）/`use-case-errors` 与 `policy-coverage`，由 `development-contract.test.mjs`、`portability-analyzer.test.mjs` 执行；用例元数据最小必写集不含 `minTier/requires/authzModel/fallback`（由平台派生，测试 `runtime-portability-contract.test.mjs` 验证汇总逻辑）。
  - `仅契约文本`：`io` 输入输出 Schema 语义、前置不变量、性能预算与错误文案映射按 `R-PORT-03` 人工评审。
  - `平台待建`：状态机可执行守卫、DTO 校验、事务/Outbox/SAGA 选择、限流与错误文案映射（归属：S77 构建投影与运行时 glue）。

### 5. 延迟效果显式声明
- **开发者写**：每个跨服务/跨设备/需在线的副作用声明 effect：名称、载荷 Schema、目标端口、触发时机（立即/下次在线/定时）、重试/死信/对账、保序键、稳定幂等键。
- **平台派生**：Outbox 表/队列、执行器（请求内/在线恢复 flush/函数/定时触发）、幂等消费、死信/对账任务；**Outbox = at-least-once**，仅按聚合保序；消费端用稳定 ID 幂等去重；语义冲突交权威端。
- **门禁查**：核心/页面禁止裸 `fetch`/`axios` 产生副作用；交付语义与幂等键必填；Outbox 契约级模拟覆盖重复投递/恢复/死信。
- **三态标注**：
  - `已有机器门禁`：`R-PORT-01`/`R-PORT-02` `analyzeSource` 已实现 `bare-fetch-side-effect`（blocking）与 `test-live-service`；`validateContract` 已实现 `use-case-idempotency`/`use-case-delivery`；`adapter-conformance.mjs` 的 `simulateOutbox` 与 `port-adapter-conformance.test.mjs` 在契约级验证 at-least-once、稳定幂等键、按聚合保序、恢复 drain、重复投递去重与死信。
  - `仅契约文本`：「effect 必须声明且被用例引用」的一致性、`重试/死信/对账` 声明完整性按 `R-PORT-03` 人工核对（无声明→引用映射检查器）。
  - `平台待建`：Outbox 表/队列、在线 flush 执行器、真实重试/死信/对账任务（归属：S77 运行时 glue 与同步适配器）。

### 6. 策略声明式单一源
- **开发者写**：一份授权 DSL（`schemas/policy.schema.json`）：主体/角色/属性、动作、资源、行级条件、token claims Schema；默认拒绝（`defaultDeny: true`）。
- **平台派生**：编译/加载到执行点：`local-policy`（本机裁决）、`server-policy`（服务端）、`db-rls-policy`（数据库 RLS）、`baas-policy`（BaaS 规则），按画像选一或组合；同一 `authorize` 接口四处求值一致。
- **门禁查**：每用例授权动作有策略覆盖；失败默认拒绝；禁止散落 `if (role === ...)` 鉴权。
- **三态标注**：
  - `已有机器门禁`：`R-PORT-02` `validateContract` 已实现 `policy-default-deny`/`policy-schema-version`/`policy-coverage`，`analyzeSource` 已实现 `authz-inline`（warning 级），由 `development-contract.test.mjs`、`portability-analyzer.test.mjs` 执行。
  - `仅契约文本`：token claims Schema 合法性、行级条件语法与 `fieldMask` 字段脱敏按 `R-PORT-03` / `R-SEC-04` 人工审查（策略 DSL 未做语法解析）。
  - `平台待建`：DSL → local/server/RLS/BaaS 编译与四处求值一致测试（当前 `createReferenceAdapter('PolicyDecisionPoint')` 仅为参考替身；归属：S77 策略编译部件与 `R-SEC-03` 真实权限测试接线）。

### 7. 界面只依赖视图模型
- **开发者写**：页面消费用例返回的 view model；能力中立组件（按钮/表格/表单等由设计系统提供）；状态（加载/空/错误/离线/无权限）；i18n key。
- **平台派生**：路由/存储/通知/剪贴板/相机/定位等经端口；外壳/主题/多端布局；统一“待同步/离线/死信/冲突”状态组件由投影生成。
- **门禁查**：页面不得直接 import 端口、存储、网络、环境判断；不得出现平台/档位分支；可访问性基线检查。
- **三态标注**：
  - `已有机器门禁`：`R-PORT-04` 门禁 `检查换挡diff.mjs`（`modules/`、`shared/ui/` 禁 `process.env`/`NODE_ENV`/`deliveries/` 引用与档位感知）；`R-PORT-02` `analyzeSource` 已实现 `page-direct-port`/`page-platform-branch`（由 `development-contract.test.mjs` 执行）；可访问性基线另有 A10 门禁守。
  - `仅契约文本`：页面只消费 view model、能力中立组件与 i18n key 的语义按 `R-PORT-03` 人工评审。
  - `平台待建`：`<CapabilityGate>` 与平台统一待同步/离线状态组件生成（归属：S77 投影生成与统一状态组件）。

### 8. 清单只写业务意图
- **开发者写**：`manifest`（`schemas/manifest.schema.json`）：角色、模块（`required` 必需/可选）、实体、用例、外部服务（逻辑名+配置键+三分法类别）、数据规模、一致性要求（离线/实时/交付语义）、信任期望（`device-owner|shared|database-rls`）、受众设备。
- **平台派生**：从意图 + 目标 Capability Profile 求解能力需求 → Tier Preset → 适配器清单 + composition root + projection 报告（功能×档位实现表/保真度/风险/缺口）；默认不裁任何模块/用例。
- **门禁查**：manifest 不出现部署目标/技术栈/档位/厂商；必须声明模块必需性与一致性/信任期望。
- **三态标注**：
  - `已有机器门禁`：`R-PORT-02` `validateContract` 已实现 `manifest-required`/`manifest-schema-version`/`manifest-module-required`/`manifest-intent-only`（与 `manifest.schema.json` 的禁止键、`additionalProperties:false` 口径一致），由 `development-contract.test.mjs`、`portability-analyzer.test.mjs` 执行。
  - `仅契约文本`：外部服务三分法归类与 `trustExpectation` 业务语义由 `R-PORT-03` / `R-SEC-04` 人工确认（Schema 仅约束 `kind` 枚举）。
  - `平台待建`：真实目标 Capability Profile 求解器与实测数值回填（`project.mjs` 已有参考投影求解；真实目标画像、探针回填与 Composition Root Projection 归属：S77/S72 探针）。

### 9. 配置与凭据分离
- **开发者写**：公开配置键名 + Schema + 默认值；密钥只按名字引用（值由环境注入）；敏感字段标签（`sensitive: true`）。
- **平台派生**：构建期/运行时注入；密钥落点检测与风险告知（不阻断）+ 升级选项（短时用户令牌/OIDC+PKCE/代理函数/列加密/allowlist/换 L2 RLS 库）。
- **门禁查**：代码无密钥字面量与环境判断；敏感级别声明；风险告知不阻断构建。
- **三态标注**：
  - `已有机器门禁`：`R-PORT-01` 门禁 `检查可移植红线.mjs` R02（禁 `process.env`）；`R-PORT-02` `analyzeSource` 已实现 `secret-literal`/`env-check`（blocking）与 `validateContract` 的 `entity-sensitive`（由 `portability-analyzer.test.mjs`、`development-contract.test.mjs` 执行）。
  - `仅契约文本`：「未声明配置键不得读取」与公开配置 Schema/默认值完整性按 `R-PORT-03` 人工审查（无配置键白名单扫描器）；凭据暴露只出运行环境风险告知、不阻断构建（`R-SEC-03`）。
  - `平台待建`：静态产物凭据落点真实检测与 `risk-advisory` 呈现（归属：S77 构建期告知生成与验收台部署前提示；`security-projection-contract.test.mjs` 当前只验契约模型）。

### 10. 测试在端口层
- **开发者写**：领域/用例单测用平台内存适配器；关键用例声明离线/冲突/重复投递/恢复场景。
- **平台派生**：适配器一致性套件、档位矩阵测试、离线/故障模拟器、E2E 场景生成；用例测试不依赖真实环境/真实密钥。
- **门禁查**：单测不得连真实外部服务/真实密钥；端口 conformance 全绿。
- **三态标注**：
  - `已有机器门禁`：`R-PORT-02` 由 `检查全部.mjs` 统一执行的契约测试集合（`runtime-portability-contract.test.mjs`、`development-contract.test.mjs`、`port-adapter-conformance.test.mjs`、`portability-analyzer.test.mjs`、`project-projection.test.mjs`、`profile-probe.test.mjs`）＋ `analyzeSource` 的 `test-live-service`/`secret-literal`；`adapter-conformance.mjs` 对参考适配器跑 16 端口 × 6 档 conformance 矩阵。
  - `仅契约文本`：「关键用例声明离线/冲突/重复投递/恢复场景」的声明完整性靠 `R-PORT-03` 评审（当前为契约级固定场景样例）。
  - `平台待建`：真实适配器一致性套件 × 每目标档矩阵、离线/故障模拟器与 E2E 场景生成（归属：S77/S80 真实适配器与目标运行器接线）。

### 11. 可观测与隐私（归平台运行支撑，不进开发最小必写集）
- **开发者写**（按需声明，非最小必写集）：结构化事件名、日志字段敏感级别、指标名与类型、trace 传播约定；本条由平台 H 横切与 Logger/Tracer/Metrics 适配器承担，不作为开发交付的必填契约项。
- **平台派生**：Logger/Tracer/Metrics 适配器（控制台/OTel/本地缓冲+在线 flush）、脱敏与 trace 传播。
- **门禁查**：事件名规范、敏感字段不入日志、延迟效果带 trace 上下文目前均无接入统一入口的门禁。
- **三态标注**：
  - `仅契约文本`：事件名规范、日志字段脱敏口径与 Outbox `traceId` 传播由本条正文 + `R-PORT-03` 评审核验；`analyzeSource` 虽已实现 `log-sensitive` 正则（blocking），但**未接进 `检查可移植红线.mjs` 或 `检查全部.mjs` 的项目源码扫描**，当前不构成机器门禁。
  - `平台待建`：Logger/Tracer/Metrics 适配器（控制台/OTel/本地缓冲 + 在线 flush）与 `log-sensitive` 门禁接线、Outbox `traceId` 注入（归属：S77 运行支撑 / H 横切与 `检查可移植红线.mjs` 扩展）。

### 12. 演进与兼容
- **开发者写**：对外 DTO/API 用 OpenAPI/JSON Schema；迁移脚本；弃用周期；数据包格式（JSONL + Schema 版本）。
- **平台派生**：迁移执行、版本协商、旧客户端兼容、导出/导入；破坏性变更校验。
- **门禁查**：`schemaVersion`/冲突枚举校验；数据包往返等价与破坏性变更检查尚未接线。
- **三态标注**：
  - `已有机器门禁`：`R-PORT-02` `validateContract` 已实现 `entity-schema-version`（`schemaVersion ≥ 1` 整数）/`entity-conflict`/`use-case-conflict`，由 `development-contract.test.mjs` 执行；`adapter-conformance.mjs` 的 `BackupTransfer` 仅对 `createReferenceAdapter` 参考替身做 `kaiwu.data-package/1` 导出→导入往返（不代表真实数据包校验）。
  - `仅契约文本`：破坏性变更缺迁移/弃用说明、OpenAPI 对外 DTO 与 JSONL+Schema 数据包版本由 `R-PORT-03` 人工评审。
  - `平台待建`：`schemaVersion` 递增与 expand-contract 破坏性变更检查器、真实数据包往返校验、迁移执行与版本协商（归属：S77 迁移/版本协商部件）。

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
