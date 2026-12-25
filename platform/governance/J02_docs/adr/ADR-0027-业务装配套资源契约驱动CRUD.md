# ADR-0027 · 业务装配套：资源契约驱动的全链 CRUD

- 状态：accepted
- 日期：2026-12-21
- deciders：用户（「完整开执行卡，按最高标准全面落，最大化减少重复开发成本」）＋治理 AI
- next_review_due：2027-03-21
- 关联：S26 执行卡；ADR-0003/0004（D09 菜单权限与数据范围套）、ADR-0007（归位判定唯一源）、ADR-0008（imports 入口封装）；技术债 TD-0003 保留（不整体内化 cool-admin）


> **架构范围更新（2026-12-26，ADR-0071/0072）**：资源契约、CRUD 用例、统一授权/租户/审计边界可作为可选业务 capability 参考；不意味着所有产品必须采用完整业务装配套。S36/J10 等物理层码、MJS-only 和零第三方依赖不是目标约束；新实现使用 TypeScript、Ports/Adapters，并按实测收益选择成熟依赖。

---

## 背景

用户要求对照 cool-admin「一个资源声明即可获得增删改查/页面/权限」的理念，在开物 10 域 83 层内做出**最大化减少业务重复开发**的通用能力，同时不违反冻结契约、不新增层、不做低代码平台。现状是每做一个业务资源，需要手写路由、字段校验、权限判断、数据范围过滤、分页查询、审计、页面列/表单，`projects/admin-scaffold` 手写版已达 2173 行（后端 996 + 前端 1177），重复度高且规则容易漏。

行业一手对标：
- cool-admin（Midway/Node）模块声明与 AI/流程文档：https://node.cool-admin.com/src/guide/ai.html 、https://node.cool-admin.com/src/guide/flow.html
- Frappe 文档模型与 REST 自动派生：https://docs.frappe.io/framework/user/en/basics 、https://docs.frappe.io/framework/user/en/api/rest
- Django Admin 声明式 ModelAdmin：https://docs.djangoproject.com/en/6.0/ref/contrib/admin/
- Rails 资源路由约定：https://guides.rubyonrails.org/v4.1.6/routing.html
- Nx 生成器与 OpenAPI Generator 契约生成：https://nx.dev/docs/features/generate-code 、https://openapi-generator.tech/#try

结论：行业成熟做法不是复制某个框架，而是**一份声明作为唯一业务事实源（资源契约）**，再由框架按约定派生校验、路由、权限、页面与生成物；本项目的优势是已有 B07 契约、D01 规则、D09 策略、D04 查询、D06 乐观锁、C01/C05 编排与 E04 多源适配，可以直接在既有层内拼成「业务装配套」，无需引入外部框架或新层。

## 决策

采用**资源契约驱动的业务装配套**（按开物层表分落，不新增层）：

1. **B07** 新增 `contracts/resource.md` 与 `defineResourceContract`：字段类型/必填/只读/唯一/查询/搜索/排序/枚举/默认值/时间戳/审计/数据范围字段，派生四权限点与六动作 `api/<name>/{list,page,info,add,update,remove}`；`createCrudProtocol` 统一 `{ error, code?, fields? }` 错误信封与状态映射（400/401/403/404/409/422/500）。既有 `server.md`/`remote-wire.md` 冻结不改。
2. **D01** 新增通用字段规则与纯守卫编排（`validateResourceInput`/`runResourceGuards`/`assertGuardMap`，零 IO）；业务守卫仍由业务写纯函数注入。
3. **C01** 新增 `defineCrudModule(contract, deps)` 通用六动作用例，固定顺序「鉴权→输入校验/白名单→数据范围→守卫/唯一性→版本/时间戳/保存→审计」；缺策略/时钟/审计/守卫映射装配期 fail-fast；数据范围无法表达时 fail-closed 返回空集。
4. **C05** 新增 `createCrudApplication` 装配根：由 StoreRegistry + defineRoutes 取源，按契约装配 C01 模块与 B07 协议；多租户路由按租户缓存并强制落章 `tenantKey`。
5. **端侧 A06/A03/A01**：`CrudClient` 动作路由与错误映射；`A03` 通用 CRUD thunk 与资源 total/page/pageSize 元数据；`A01` `buildCrudView` + 纯语义 HTML 渲染（无脚本/内联样式，HTML 转义）。
6. **E02/E04**：E02 列类型补 `REAL`（金额/单价等非整数保真），其余类型行为不变；内存与 SQLite 双源由 I03 契约测试证明等价。
7. **I02** 新增 `tableFromContract`/`menuSeedFromContract`/`openApiFromContract`/`resourceScaffold`，契约生成表声明、权限菜单种子、OpenAPI 3.1 与资源骨架。
8. **试点与治理**：新建 `projects/crud-kit` 验证「一份契约 + C05 装配 → 六动作 API + 通用页」；`检查业务装配套.mjs` 做结构检查与安全默认负例自测，接回统一入口与 R-CRUD-01/02。

## 考虑过的选项

- **整体内化 cool-admin 前后端**：功能全但引入外部框架/构建链，违背零依赖纯 `.mjs` 硬约束与分层边界，且需要长期维护 vendor 快照；TD-0003 明确保留不整体内化。弃用。
- **做低代码拖拽平台**：面向非开发者建模，偏离「AI 写代码减重复」和单源码可审查；用户明确不要低代码平台。弃用。
- **继续手写 CRUD 模板并复制**：短期快，长期每个资源重复校验/权限/审计，正是要消除的成本；无单一事实源。弃用。
- **资源契约驱动（本方案）**：把「业务声明」集中在一份契约，其余由现有层派生；保留手写代码可审查、可测试、可生成，不新增层、不改冻结契约，符合零依赖与 imports 正门。采用。

## 后果

- 正面：新增业务资源从多文件手写变为一份契约 + 一处 C05 装配；权限/数据范围/校验/审计/页面只实现一次；同一契约可派生表、OpenAPI、菜单种子；内存与 SQLite 行为等价；安全默认由装配期 fail-fast 与契约测试兜底。
- 负面/成本：契约成为新资源的事实源，字段变更需同步契约（生成物由 I02 派生不手改）；新增门禁与测试；`REAL` 属 E02 列类型扩展（仅新增）。
- 边界：不做低代码拖拽、不在生产自动建表（表声明只生成 DDL 供迁移流程）、不替换存量 `projects/admin-scaffold`（并存过渡）；软删除/导入导出/动态插件等未做能力记入技术债台账并写触发条件。
- 过渡/退出：存量手写路由并存；当 CRUD 套成为默认路径、旧手写重复模板退役后，本 ADR 的契约仍保留为唯一业务声明源。