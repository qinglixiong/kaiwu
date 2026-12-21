# Wave3 业务装配套全案（S28–S31）

> 拍板：2026-12-21 用户要求「规划全做全案，行业线做到最最好」，并在提问器确认「一总案＋四张卡」「保持非低代码拖拽/非完整 BPMN 边界，用声明式替代」「默认零依赖自研，遇瓶颈再单独立项评估第三方库」。
> 决策记录：ADR-0029。执行卡：S28 / S29 / S30 / S31。本文件是 Wave3 唯一全案正本，四张卡只写本卡范围、交付与验收，不复制全案。
> 基线：S27 提交 `84db78b`（业务装配套 v2、8 资源试点、81/81 门禁）。每卡口径：一手对标→成熟实现→测试→接回统一入口→干净 worktree 验证→一次提交。
> 进度：S28 已完成（2026-12-21，12 资源试点＋可用性底座，ADR-0030）；S29 已完成（2026-12-21，跨资源用例/Outbox/自动化/出站安全/轻量审批，ADR-0031）；S30 已完成（2026-12-21，XLSX/异步导入导出/权限进阶/加密/报表看板打印/缓存配额，ADR-0032）；S31 已完成（2026-12-21，契约 DX/模块清单与行业样例、AI 操作闭环/MCP、多语言/响应式/离线、跨租户运营台、工具编排评测、J10 同源分片拆包，ADR-0033）。

## 一、目标与边界

全案目标：只写一份资源契约加少量业务规则，就自动得到可操作后台页面、权限、流程、通知、自动化、导入导出、报表打印、审计与 AI 工具；业务扩展不再复制基础设施胶水代码。

行业内的一手锚点：

- Frappe：DocType 带出 List/Form/Report 视图；打印支持 HTML 与 PDF；自动化含通知、分配、Webhook、步骤 savepoint、失败默认停止、外部调用后不从头重放；工作流转换任务分同步回滚与异步后台。来源：[Frappe basics](https://docs.frappe.io/framework/user/en/basics)、[HTML print formats](https://docs.frappe.io/framework/user/en/printing/html-print-formats)、[Steps and Actions](https://docs.frappe.io/framework/automations/steps-and-actions)、[Webhooks](https://frappeframework.com/docs/v13/user/en/guides/integration/webhooks)、[Workflow Transition Tasks](https://docs.frappe.io/erpnext/user/manual/en/workflow-transition-tasks)。
- Directus：包裹现有 SQL 数据库得到 REST/GraphQL/SDK/Studio 与原生 MCP server，一个基于角色的权限层治理全部入口；字段级权限、Flows 自动化、Insights 仪表盘；MCP 工具受权限约束、schema 操作仅管理员、删除受独立开关控制。来源：[Directus Docs](https://directus.com/docs/)、[Insights](https://directus.com/docs/guides/insights/overview)、[MCP tools](https://directus.com/docs/guides/ai/mcp/tools)、[MCP troubleshooting](https://directus.com/docs/guides/ai/mcp/troubleshooting)、[Security best practices](https://directus.com/docs/guides/security/best-practices)、[Agent Skills](https://directus.com/docs/guides/ai/agent-skills)。
- NocoBase 与 cool-admin：NocoBase 工作流节点覆盖集合操作、聚合、数据库事务、人工处理、HTTP、延时、循环、子流程、并行、Webhook 触发、通知；cool-admin 模块化内置用户、菜单、角色、参数、字典、日志、定时任务、文件管理、回收站与插件。来源：[NocoBase workflow nodes](https://docs.nocobase.com/workflow/nodes/)、[NocoBase plugins](https://docs.nocobase.com/pt/plugins)、[cool-admin Node](https://node.cool-admin.com/)、[@cool-midway/core](https://www.npmjs.com/package/@cool-midway/core)。
- Backstage：Software Templates / Scaffolder 用 `template.yaml` 声明参数与步骤，加载骨架、填变量、发布生成物；模板测试与 dry-run 能力有限，需自建验收。来源：[Scaffolder](https://backstage.spotify.com/docs/portal/core-features-and-plugins/scaffolder)、[Troubleshooting](https://roadie.io/docs/scaffolder/troubleshooting/)。
- 事务一致性：状态变更与事件同本地事务写入 outbox，独立 relay 异步投递、至少一次、消费端按事件 ID 幂等去重；回滚不发事件；跨服务才用 saga。来源：[AWS Transactional Outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html?language=en_US)、[Microsoft Transactional Outbox](https://learn.microsoft.com/en-us/samples/azure-samples/cosmos-db-design-patterns/transactional-outbox/)。

**更好线定位**：在 CRUD、权限、自动化上对标行业公开能力，并进一步做到“契约同源驱动后端/页面/权限/测试/文档/AI 工具”，保持零依赖纯 `.mjs`、可审查、可门禁。

**拍板边界**：

1. 不做可视化拖拽低代码平台；用配置页、声明式元数据与只读流程/拓扑预览替代。
2. 不做完整 BPMN 引擎；用轻量多级审批、或签/会签、转办/撤回/催办与声明式工作流替代。
3. 不做运行期插件热加载与任意服务端脚本执行；用编译期模块清单与白名单动作替代。
4. 不引入第三方依赖；XLSX 用 Node 内置 `zlib` 自研最小 OOXML 读写，打印用浏览器原生打印/PDF，图表用纯 SVG；若实测性能或兼容性不达标，再单独立项评估第三方库并走许可登记。
5. 不在生产自动 DDL；不内置模型供应商调用；不改壳体既有交互与侧栏展开方式，只加槽位。

## 二、14 维覆盖表

线位：合格线＝基本可用；行业线＝对标成熟开源公开能力；更好线＝在 AI 原生/单契约派生上超出。不把合格说成最优。

| # | 维度 | 行业线锚点 | 现状（S27）与线位 | 全案落点 |
|---|---|---|---|---|
| 1 | 理念与目标 | Directus 统一数据模型/权限层驱动 API/Studio/MCP | 8 资源试点＋契约 v2＋81/81 门禁；CRUD 核心行业线，业务交付合格线 | 目标“三零一可”：新资源零重复 CRUD 代码、零手写派生、零默认放权；页面、流程、自动化、报表、AI 可操作；以新资源接入成本与重复代码率验收 |
| 2 | 结构与边界 | Frappe apps、Directus extensions、NocoBase plugins 模块化 | 10 域 83 层；能力在 B07/D01/C01/C05/A01/A02/A03/A06/I02；页面、自动化、系统管理域未模块化；行业线但业务层不足 | 不新增层；C01 放用例/审批，C05 放自动化/异步任务，D01 放模板规则，A01/A02/A03/A06 做页面运行时，F/E 域复用既有引擎；壳体只加槽位 |
| 3 | 契约与接口 | Directus collections/fields 字段级权限；Frappe DocType 驱动视图/报表 | resource v2 385 行，支持 file/sensitive/softDelete/relations/workflow；CRUD 行业线，业务扩展合格线 | v3 加法扩展：业务用例、行级条件、字段条件、报表/打印/通知/连接器/模块清单；同源派生 REST/OpenAPI/权限点/菜单/迁移/AI/测试/文档/SDK |
| 4 | 命名与术语 | Directus/Frappe 文档统一 collection/field/doctype/flow | resource/verb/action/relations/workflow 清晰；行业合格 | 统一词表：资源契约、业务用例、工作流、审批、自动化订阅、连接器、模块清单、报表模板、打印模板；门禁禁止同义词散落 |
| 5 | 单一真源 | Directus 数据模型/权限/Flows 合一；Backstage `template.yaml` 模板化生成 | 契约已派生 OpenAPI/菜单/AI/迁移/脚手架；派生面不全，J10 单页 3.9M 逼近 4MiB；行业线但有承载隐患 | 补齐 SDK/JSON Schema/测试夹具/文档派生；手写文档只留 ADR 与规范，不复制生成内容；J10 拆包/按需加载并保持 ≤4MiB 门禁；生成物不手改 |
| 6 | 代码书写 | cool-admin 模块化、NocoBase 插件化、Directus SDK 生态 | 纯 `.mjs` 零依赖＋`node:test`；crud-kit 874 行；A02 有纯行为层但 A01 未接 DOM 运行时；行业线代码规范，合格交互 | 新能力保持零依赖、纯函数、无 `.ts`、不跨层；DOM/交互接线落 A01/A02＋A10 tokens；生成器输出可过 lint 的骨架；不写重复胶水 |
| 7 | 测试与验收 | Frappe 自动化步骤 savepoint/错误策略；Backstage 模板 dry-run 支持有限需自建 | 81/81 门禁、v2 单测＋8 资源试点测试、干净 worktree 通过；单测行业线，业务验收合格线 | 每卡四层验收：单测/契约测试/跨层 E2E/门禁负例；补浏览器级走查、性能基准、安全矩阵、AI 评测集；契约变更自动挑回归；干净 worktree 复跑 |
| 8 | 可访问性与合规 | Frappe/Directus 管理后台具备表单/菜单/审计基础；Directus 权限默认从严 | A01 语义 HTML/ARIA；A02 有 focus/keyboard/form/dialog 纯行为；页面尚未接线；合格线 | 通用页键盘可达、焦点圈定、Escape、`aria-live`、错误摘要、对比度 AA；审计脱敏/留存/导出；敏感字段读脱敏已做，补落库加密与合规留痕；无障碍用例进门禁 |
| 9 | 性能与体积 | Directus Insights、Frappe 报表构建与打印、NocoBase 聚合/事务节点 | 分页/批量/CSV 已有；J10 3.9M/4MiB；合格线 | 异步任务队列＋进度/错误报告；E03 缓存与事件失效；游标分页与索引建议；报表读模型；XLSX 流式可控内存；前后端体积预算与压测门禁 |
| 10 | 安全与权限 | Directus 字段级权限、Flow 高权限服务账号需谨慎；Frappe Webhook secret 且拒绝私网；MCP 工具受权限约束 | v2 敏感脱敏/写 403、租户 fail-closed、AI 写需审批、CSV 防公式注入；CRUD 安全行业线，运营安全合格线 | 行级条件 DSL（结构化 AST，不 `eval`）＋部门树＋共享协作者＋字段条件权限；敏感字段落库加密与轮换；幂等/审批/审计 diff；Webhook 签名＋SSRF 白名单＋重定向上限；CSRF/CSP/限流；安全负例门禁 |
| 11 | 文档与上手 | Directus Agent Skills 按需加载保持上下文精简；Backstage Software Templates | ADR-0027/ADR-0028、resource.md、README、试点说明、教学栏齐全；文档行业线，生态合格线 | 契约开发者包：模板、示例库、Agent Skills（按需加载）、契约地图、影响分析报告、迁移手册；教学三件套随卡更新；同一内容只一处承载 |
| 12 | 治理与演进 | Directus 环境同步/版本升级；Backstage 模板与目录版本化 | ADR/规则/承载点/门禁/J10 齐全；缺契约版本废弃策略与全案总图；行业线 | ADR-0029 总案＋S28–S31 卡；按卡追加规则与门禁；v3 加法兼容＋废弃窗口＋迁移门禁；每卡一次提交 `[card:Sxx]`、推分支、CI 核验；J10 重生成 |
| 13 | 生态与工具链 | cool-admin 插件/AI 流程、Directus 原生 MCP、NocoBase 工作流节点、Frappe 自动化动作 | F01/F03/F05/F06/G06/E03/E09 引擎已有，装配套未全接；合格线 | 事件订阅→通知/任务/Webhook/白名单动作；死信与手动重放；连接器清单（邮件/短信/存储/支付适配）；AI 工具＋审批回执＋幂等＋MCP 入口；编译期模块组合；不开放任意脚本执行 |
| 14 | 多端与可移植 | Directus REST/GraphQL/SDK；cool-admin 多语言/多端；NocoBase 插件化 | A06 CrudClient＋OpenAPI v2＋服务端渲染 HTML；无 i18n/离线/移动/打印；合格线 | 契约派生 OpenAPI/SDK/JSON Schema；多语言覆盖字段/枚举/错误/菜单/通知/打印；响应式移动端；离线队列＋E09 复制＋冲突策略；打印 HTML＋浏览器 PDF；一套契约多端投影 |

## 三、批次与执行卡

| 卡 | 波次 | 覆盖方向 | 规模 | 依赖 |
|---|---|---|---|---|
| S28 | 可用性底座 | P0② 通用页真正可操作；P0③ 系统管理域产品化；基础附件上传控件 | 中-大 | S27 |
| S29 | 业务闭环 | P0① 主从表/跨资源事务；P1④ 事件订阅与自动化；P2⑩ 轻量多级审批/待办；连接器 | 大 | S28（需要系统域与通知模板时） |
| S30 | 数据运营 | P1⑤ 文件/XLSX/异步导入导出；P1⑥ 权限进阶与敏感保护；P1⑦ 报表/看板/打印；性能缓存/配额/审计留存 | 大 | S29（事件与用例钩子） |
| S31 | 规模化与智能 | P1⑧ 契约 DX；P1⑨ AI 操作闭环/MCP；P2⑪ 多语言/离线/移动/跨租户运营；P2⑫ 编译期插件；J10 体积治理 | 大-超大 | S28–S30 |

### S28 可用性底座

- 通用页运行时：筛选/排序/分页、新建/编辑/删除、批量、弹窗/抽屉表单、字段控件、关联选择器、子表、文件控件、流程/恢复按钮、确认对话、加载/空态/错误；接 A02 纯行为、A01 DOM 绑定、A03 状态、A06 客户端，不改壳体原交互。
- 系统管理域：用户/角色/菜单/组织/部门/字典/参数/通知模板/审计日志；F04 会话同步；租户初始化种子与权限点自动派生；审计只读脱敏。
- 基础附件闭环：F05 上传/下载/校验/权限接进表单控件；预签名直传与超大文件放 S30。

### S29 业务闭环

- 用例与跨资源事务：主从表、库存扣减、取消回补、原子提交、版本乐观锁、幂等键；事务内统一守卫、审计、事件。
- Transactional Outbox：状态与事件同事务写入，独立 relay，至少一次投递，消费端按事件 ID 去重；回滚不发事件；跨库/外部系统才用补偿。
- 自动化：声明式订阅→通知/站内信、待办、Webhook、白名单用例；步骤日志、默认失败即停、纯库步骤 savepoint、外部调用成功后不从头重放；退避重试、死信、手动重放。
- Webhook 与连接器：签名、超时、拒绝私网地址、限制重定向、secret 不入日志；连接器清单化，不开放任意脚本执行。
- 轻量审批：多级、或签/会签、转办、撤回、催办、超时、待办中心；走状态机与守卫，不做 BPMN。

### S30 数据运营

- XLSX/CSV 与异步任务：Node 内置 `zlib`＋纯 `.mjs` 实现 ZIP/OOXML 最小读写；映射、dry-run、唯一键 upsert；万行级导入导出走异步任务，进度/错误报告/失败重试；严格行列表大小上限与坏文件负例。
- 报表/看板/打印：声明式报表（聚合/分组/时间桶/过滤/排序）、纯 SVG 图表、CSV/XLSX 导出；声明式栅格看板（无拖拽设计器）；打印模板安全转义、页眉页脚、页码、水印、浏览器 PDF、批量打印；大报表走 E05 读模型。
- 权限进阶与敏感保护：行级条件 DSL（结构化 AST 编译，不 `eval`）、部门树、共享协作者与过期、字段条件读/写；敏感字段 AES-256-GCM 落库加密与密钥轮换；审计 diff 脱敏；留存清理；导出同口径。
- 性能与租户：E03 缓存与事件失效；索引建议；每租户配额与限流；慢查询与任务基准。

### S31 规模化与智能

- 契约 DX：字段说明/表格→契约草案；lint（命名、类型、关联、工作流可达、敏感保护、权限默认、索引建议、缺失测试）；影响分析（字段/动作→OpenAPI/UI/AI/迁移/菜单/测试/报表/订阅）；一键派生种子/迁移/权限/测试/OpenAPI/SDK/AI 工具；契约版本与废弃窗口；示例库扩展。
- AI 操作闭环：AI 写动作强制 `requiresApproval`、幂等键、dry-run/差异预览、AI 操作审计；可撤销动作回滚由用例提供，否则生成补偿任务；自然语言筛选先转结构化 DSL 再走权限层；AI 评测集与回放。
- MCP 与 Agent Skills：经 MCP 入口暴露工具，工具列表按用户权限过滤，schema 操作仅管理员，删除受独立开关；按需加载 Agent Skills。
- 多语言/移动/离线：字段/枚举/校验/菜单/通知/打印文案走多语言目录；通用页响应式；PWA 离线读缓存＋带幂等键的离线写队列，冲突 409；复用 E09。
- 编译期模块组合：模块清单声明依赖/资源/菜单/权限点/订阅/连接器/迁移；启动/构建时校验依赖 DAG；不做运行期热加载。
- 跨租户运营台：租户、套餐/配额/功能开关、审计导出；与租户管理员隔离，不绕过业务权限。
- J10 体积治理：从单页 3.9M 改为壳＋按需加载分片或拆分页面，保留生成口径与 ≤4MiB 门禁。

## 四、P0–P2 全量映射

| 原方向 | 卡 |
|---|---|
| P0-1 主从表/跨资源事务 | S29 |
| P0-2 通用页真正可操作 | S28 |
| P0-3 系统管理域产品化 | S28 |
| P1-4 事件订阅/通知/自动化 | S29 |
| P1-5 文件/XLSX/异步导入导出 | S30 |
| P1-6 权限进阶与敏感保护 | S30 |
| P1-7 报表/看板/打印 | S30 |
| P1-8 契约 DX | S31 |
| P1-9 AI 操作闭环 | S31 |
| P2-10 轻量审批/待办/催办 | S29 |
| P2-11 多语言/离线/移动/跨租户运营 | S31 |
| P2-12 编译期插件/模块组合 | S31 |
| 连接器 | S29 |
| 性能/缓存/配额/审计留存 | S30 |
| J10 体积治理 | S31 |

## 五、共同验收与治理约束

1. 每卡四层验收：单测、契约测试、跨层 E2E、门禁负例；每卡必须接回 `J_governance/J06_scripts/脚本/检查全部.mjs`，运行 `--fix --status` 全绿。
2. 每卡独立分支/worktree，基于前一卡或 main 明确基线，一次提交带 `[card:Sxx]`，push 后核对远端哈希；共享源单写者串行。
3. 默认拒绝与 fail-fast：未声明能力不启用；权限、租户、字段脱敏、行级条件、AI 调用同口径；新增安全负例进门禁。
4. 文档单一承载：全案只在本文件；ADR-0029 只记决策与边界；四张卡只写本卡范围/交付/验收/禁改；J10 只挂摘要与链接。
5. 保持零依赖、纯 `.mjs`、无 `.ts`、不新增层、不改壳体既有交互、生产不自动 DDL、不内置模型供应商调用。

## 六、完整性与退出条件

- 覆盖：14 维全部展开；上轮 P0–P2 共 12 项全部映射到 S28–S31，另补连接器、性能/配额/审计留存、J10 体积治理的落位。
- 排除：拖拽低代码设计器、完整 BPMN 引擎、运行期插件热加载、任意服务端脚本执行、生产自动 DDL、内置模型供应商调用。
- 前提：S27 `84db78b` 为起点；零依赖自研优先；浏览器级 E2E 若受零依赖约束无稳定运行器，先用本机浏览器/验收台脚本，仍不达标再单独立项评估依赖。
- 退出条件：四卡全部完成并通过各自验收后，新增业务资源默认走业务装配套与模块清单，手写重复 CRUD/页面/权限胶水退役；未达标项登记技术债并明确复审日期。