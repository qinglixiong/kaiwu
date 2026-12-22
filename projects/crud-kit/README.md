# 业务装配套 · crud-kit（标准项目）

作为 `projects/crud-kit` 标准项目验证 S26 的核心主张：**一份资源契约声明，自动获得增删改查 / 权限 / 数据范围 / 校验 / 审计 / 通用页 / 表声明 / OpenAPI / 菜单种子**，业务侧不再手写重复 CRUD。

## 怎么跑

标准项目结构：`project.json` / `server.mjs`（导出 handler；本仓开发期由统一开发服务按 `/crud-kit/` 前缀托管，不代表项目归属平台）/ `modules/` / `shared/` / `assets/` / `tests/`；不再放在 `example/`，不再自占端口。

```bash
# 统一入口（推荐，默认 http://localhost:5180/crud-kit/）
node 启动.mjs

# 直接启动多资源薄壳（默认 http://localhost:4311，admin / sales / viewer，口令 123456）
node projects/crud-kit/shared/business-server.mjs

# 直接启动最小商品示例（默认 http://localhost:4310）
node projects/crud-kit/shared/products-server.mjs

# 跑端到端测试（页面 + 六动作 + 权限/校验/乐观锁/删除）
node --test projects/crud-kit/tests/example.test.mjs
```

> 示例身份用请求头 `x-user-id: admin|staff` 模拟；正式项目替换为登录会话与权限中心，**不要把角色权限放进前端**。

## 两份业务文件做了什么

| 文件 | 行数 | 职责 |
| --- | ---: | --- |
| `shared/products.mjs` | 31 | B07 资源契约（字段/必填/唯一/查询/枚举/时间戳/审计/数据范围）＋ D01 纯守卫 `priceCap` |
| `shared/products-server.mjs` | 158 | C05 装配根（选源/路由/策略/守卫/审计/身份）＋ 静态页与 HTTP 薄适配 |
| `assets/app.js` + `app.css` | 110 | 示例页薄交互（收集表单 → 调六动作 → 刷新），不含业务规则 |

没有手写：列表查询、分页、校验、唯一性检查、权限判断、数据范围过滤、乐观锁、审计、插入/更新/删除 SQL/存储调用、页面列与表单结构。这些全部由已有层提供：

- **B07** 契约与动作协议 → 派生权限点、动作路由、统一错误格式
- **D01** 通用字段规则与守卫；**D09** 权限/数据范围；**D06** 乐观锁
- **C01** 通用 CRUD 用例（鉴权→校验→范围→守卫/唯一性→保存→审计）
- **C05** 装配根 `createCrudApplication`（StoreRegistry + defineRoutes + 多租户落章）
- **E02/E04** 契约派生的表声明（含 `REAL`、布尔、JSON、`version` 列）与内存/SQLite 存储源
- **A01/A03/A06** 通用页投影与纯 HTML、状态 thunk、CrudClient
- **I02** `tableFromContract` / `menuSeedFromContract` / `openApiFromContract` 生成物

## 对外六动作 API（全部 POST JSON）

`/api/products/{list,page,info,add,update,remove}`

请求头 `x-user-id: admin`（全权）或 `staff`（只读）。`update/remove` 传 `version` 做乐观锁，旧版本返回 `409`；校验错误返回 `400 { fields }`；守卫拦截返回 `422 RULE_VIOLATION`；无权限 `403`；未登录 `401`。

## 提效对照（同一仓库内的手写版）

`projects/admin-scaffold` 手写版：6 个后端文件 **996 行** + 5 个前端文件 **1177 行**，共 **2173 行**（含用户/角色/菜单/日志/代码生成等更全场景，非同一业务量，仅作量级参照）。
`projects/crud-kit` 试点：业务声明 `products.mjs` **31 行** + 装配/HTTP 薄层 `server.mjs` **158 行** + 示例页 **110 行** = **299 行**，其中真正的业务声明只有 31 行；新增一个资源只需再写一份同样结构的契约文件。

## 边界与下一步

- 不是低代码平台，不提供拖拽建模；不自动改库，表声明只生成 DDL 供迁移流程使用。
- 示例使用内存源；把 `createMemoryDataSource` 换成 `createSqliteStore` + `createSqlDataSource` 即可切到 SQLite（I03 双存储等价测试已验证），生产数据库同理经 E04 适配器接入。
- 示例未启用多租户路由（`tenantId` 仅声明为只读占位），启用时由 C05 多租户路由按租户缓存模块并强制落章 `tenantKey`；数据范围可接 D09 `resolveDataScope` 与 `ownerField/deptField`。
- 真实项目应把 `x-user-id` 演示头换为登录态解析，并把 `ownerId/deptId` 由身份注入或设为表单字段。

## S27/S28 多资源试点与可用性底座（business.mjs）

S26 的 `shared/products.mjs + shared/products-server.mjs` 保持原样可跑；S27/S28 用契约驱动 12 个资源（客户/订单/商品 + 组织/部门/字典/菜单/角色/用户/参数/通知模板/审计日志），S29 再增订单明细与库存共 14 份契约，业务文件仍然只有契约与纯守卫：

```bash
# 统一入口打开 /crud-kit/，或直接启动多资源薄壳（默认 http://localhost:4311，账号 admin / sales / viewer，口令 123456）
node 启动.mjs
node projects/crud-kit/shared/business-server.mjs
# 跑多资源端到端测试（业务闭环 + S28 可用性底座）
node --test projects/crud-kit/tests/business.test.mjs projects/crud-kit/tests/business-s28.test.mjs projects/crud-kit/tests/business-s29.test.mjs projects/crud-kit/tests/business-s30.test.mjs
```

| 文件 | 行数 | 职责 |
| --- | ---: | --- |
| `shared/business.mjs` | 479 | 14 份资源契约（业务 5：客户/订单/订单明细/库存/商品 + 系统域 9）＋ 装配根与桥（F04 会话与策略、F05 附件、E06 事件、AI 工具、搜索/读模型桥、系统域桥）＋ S29 用例/Outbox/自动化/审批装配与种子＋ S30 数据运营桥（加密/行级/共享/报表/异步任务/配额限流/缓存） |
| `shared/business-server.mjs` | 409 | 薄 HTTP 适配：`/login` F04 会话 Cookie、C05 API、A01 通用运行时页、`/runtime/**` 白名单模块、`/files/upload` 与受保护下载、`/api/users/{add,update,remove}` 桥接 |
| `assets/app.css` | 78 | 通用页外壳/侧栏/对话框/子表/上传进度/可访问性样式，沿用 A10 基线套经壳槽位接入 |
| `tests/business.test.mjs` | 163 | S27 端到端：登录/多租户隔离/字段脱敏/关联/流程/守卫/附件/批量/CSV/软删除恢复/审计/AI 工具/事件桥 |
| `tests/business-s28.test.mjs` | 198 | S28 端到端：运行时页与 boot/模块白名单、空租户初始化、系统用户密码闭环/角色同步/禁用/改密/只读审计、附件上传下载与 MIME/权限拒绝 |
| `tests/business-s29.test.mjs` | 123 | S29 端到端：主从下单库存不足全回滚、幂等重复提交、取消回补库存、Outbox relay/worker 去重、通知/站内待办/Webhook 连接器自动化、两级审批（或签+会签）与越权拒绝 |
| `tests/business-s30.test.mjs` | 112 | S30 端到端：字段加密落库/审计无明文、行级条件覆盖列表/详情/更新/删除/导出/报表、共享与过期、报表/看板/打印转义、缓存失效、配额限流、预签名直传、CSV/XLSX 异步导入与错误报告、异步导出对象存储 |

相比 S26，单个资源仍然只需声明契约；登录会话、租户隔离、关联展开脱敏、流程状态机、软删除与恢复、批量修改删除、CSV 导入导出、附件上传下载、密码虚拟字段（只写不落库不回传）、只读审计、AI 工具定义与权限、事件/搜索/读模型桥都由既有层提供。通用页浏览器运行时由 `app-shell/A01_view/src/crud-runtime.client.mjs` 提供（846 行，属 A01 视图层），系统域桥由 `host/C05_composition_root/src/crud-system.mjs`（404 行）提供，系统域契约由 `contracts/B07_contract/src/system-contracts.mjs`（143 行）提供，业务文件不复制这些实现。

剩余边界与 ADR-0028/ADR-0029 一致：不做低代码拖拽、完整 BPMN、生产自动 DDL、动态插件热加载、XLSX 解析、多语言/离线同步/打印模板与内置模型供应商调用。

## S29 业务闭环装配（用例 / Outbox / 自动化 / 审批）

`business.mjs` 在既有 CRUD 与系统域上追加四个业务闭环，全部由既有层组合，不新增层、不引入第三方依赖：

| 能力 | 承载层/文件 | 试点接法 |
| --- | --- | --- |
| 主从/跨资源用例 | `resource-engine/C01_service/src/use-case-kit.mjs` | 订单契约声明 `createOrderWithItems` / `cancelOrderWithStock` / `payOrder`；事务内统一校验、守卫、审计、outbox，失败整体回滚，幂等键重放返回首次结果 |
| Transactional Outbox | `data/E04_persistence/src/outbox-store.mjs` + `F01` relay | 状态与事件同源同事务写入；`pumpOutbox()` 运行 relay→worker，消费端按事件 ID 去重 |
| 声明式自动化 | `resource-engine/D01_service/src/automation-rules.mjs` + `C05/crud-automation.mjs` + `F06` | `orders.pay` 且金额 ≥ 5000 触发：F06 内存通知渠道 → 站内待办 → `erp` 连接器；步骤日志/失败即停/退避/死信/重放由引擎统一处理；外部 Webhook 可换 `F03 createWebhookConnector` |
| 轻量多级审批 | `resource-engine/C01_service/src/approvals.mjs` | 订单契约声明 `large-order`：销售或签 → 复核会签（超时自动驳回），用户与角色来自 F04 账户；转办/撤回/催办/超时/待办中心可用 |

F03 出站安全客户端 `integration/F03_integration/src/outbound-webhook.mjs` 提供签名、幂等、超时、私网/回环/元数据地址拒绝、重定向逐跳复检与次数上限，secret 不写入日志或错误信息；邮件/短信/存储/支付只提供 `CONNECTOR_MANIFEST` 清单与适配接口，不内置供应商账号。仍禁止完整 BPMN、可视化流程设计器、任意服务端脚本与把外部 HTTP 放进数据库事务。


## S30 数据运营装配（XLSX / 权限进阶 / 加密 / 报表看板打印 / 缓存配额）

`business.mjs` 在 S29 基础上按契约声明追加数据运营能力，全部由既有层组合，不新增层、不引入第三方依赖；未声明不启用，既有契约行为不变：

| 能力 | 承载层/文件 | 试点接法 |
| --- | --- | --- |
| 行级/字段条件与共享 | `resource-engine/D01_service/src/data-policy.mjs` + `resource-engine/C01_service/src/data-ops.mjs` | 订单声明 `rowPolicy`（本人或本部门子树可见，`orders:list:all` 可越权看全量）与 `sharing: true`；共享协作者带过期；字段 `readWhen/writeWhen` 条件读写；列表/详情/更新/删除/导出/报表统一收口 |
| 敏感字段加密 | `host/F07_kernel_capability/src/field-cipher.mjs` | 客户 `phone` 声明 `encrypted: true`；AES-256-GCM + AAD 绑定租户/资源/记录/字段，密文 `k:v1:...` 落库，审计与日志无明文，读取按权限解密/脱敏 `***`；支持密钥版本轮换 |
| XLSX/CSV 与异步任务 | `host/F07_kernel_capability/src/xlsx.mjs` + `resource-engine/C01_service/src/job-queue.mjs` + `host/C05_composition_root/src/crud-data-ops.mjs` | 内置 `zlib` 最小 ZIP/OOXML 读写，限制文件/解压/行列/单元格并拦截公式注入与坏包；导入映射/唯一键 upsert/dry-run/分块进度/行号错误报告；导出写对象存储 `exports/<jobId>.<format>` |
| 报表/看板/打印 | `resource-engine/D01_service/src/report-rules.mjs` + `resource-engine/C01_service/src/report-service.mjs` + `app-shell/A01_view/src/data-ops-view.mjs` | 声明式报表（聚合/分组/时间桶/过滤/排序）、纯 SVG 表格/KPI/柱状/折线/饼图、CSV/XLSX 导出、栅格看板、打印模板转义/水印/页码/批量打印；大报表可选 E05 `createReportRowProjection` 行快照并经 `dataOps.secureRows` 二次裁决 |
| 缓存与租户运营 | `E03` + `C05/crud-data-ops.mjs` | 列表读缓存命中与事件驱动失效；每租户存储/行数/导入导出/报表配额（413 `QUOTA_EXCEEDED`）与固定窗口限流（429 `RATE_LIMITED`）；列表/筛选/排序/搜索字段推导索引建议 |
| 客户端投影 | `app-shell/A01_view/src/data-ops-view.mjs`、`A03_state/src/data-ops-state.mjs`、`A06_data_access/src/data-ops-client.mjs`、`A10_design_system/src/data-ops-slots.mjs` | 报表页/导入向导/打印预览视图、导入向导状态机、数据运营客户端与新增槽位；不改壳体既有交互 |

验收证据见 `projects/crud-kit/tests/business-s30.test.mjs`、`platform/quality/I03_test/tests/crud_kit_s30_e2e.test.mjs`、各层单测与 `检查业务装配套.mjs` 的 S30 负例/静态安全断言。未达标边界登记为 TD-0009（最小 XLSX、内存报表聚合、任务队列未内置调度器、演示适配器与原生打印）。


## S31 规模化与智能装配（契约 DX / AI 闭环 / MCP / 离线 / 多语言 / 模块组合）

`business.mjs` 在 S30 之上追加 S31 装配（全部复用既有层，不新增层、不引入第三方依赖、不改壳体交互）：

- 入口：`projects/crud-kit/shared/retail-module.mjs`（供应商/采购单/入库单三资源模块清单＋菜单/权限/订阅/连接器/迁移/特性开关＋报表/打印规格），`assembleModules` 做编译期 DAG 组合，`deriveContractBundle` 仅靠契约派生 API/权限/AI 工具/测试清单。
- AI 闭环：`createAiOperationsBridge` 复用 `dispatchAs`，写动作强制审批＋幂等键，`dryRun` 预览差异，审计只记指纹不落明文，成功后生成补偿任务；`createMcpGateway` 暴露 JSON-RPC 工具并限制 schema 管理仅 `schema:admin`，Agent Skill 列表只给摘要、`skills/get` 按需取正文。
- 离线/多语言/运营台：`createOfflineSyncBridge` 支持幂等重放与版本冲突；`deriveI18nCatalog`/`createI18nRuntime` 派生并切换 zh-CN/en；`createTenantConsoleBridge` 仅显式 `platform:admin` 可管租户套餐/开关/用量/审计 CSV。

验收证据见 `projects/crud-kit/tests/business-s31.test.mjs`、`platform/quality/I03_test/tests/crud_kit_s31_e2e.test.mjs`、各层 S31 单测与 `检查业务装配套.mjs` 的 S31 静态安全断言；J10 验收台已改为壳＋`out/chunks/` 同源分片按需加载（索引约 0.45 MiB，门禁 R-CN-19 校验分片体积/入库）。未达标边界登记为 TD-0010。
