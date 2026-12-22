---
card: S26
title: 业务装配套 CRUD——资源契约驱动的全链快速开发
level: card
status: doing
date: 2026-12-21
deciders: 用户（「完整地开执行卡，按执行卡高标准、最高标准全面落，最大化减少重复开发成本」）＋治理 AI
supersedes_note: 吸收 cool-admin「一个资源一次声明→增删改查/页面/权限」的机制，按开物层表重实现为业务装配套；不整体内化 cool-admin 前后端
---

# S26 · 业务装配套 CRUD——资源契约驱动的全链快速开发（治理自施工批次）

> 拍板：2026-12-21 用户要求「完整地开执行卡，然后按执行卡去高标准、最高标准的全面落，把每一方面都按照这个指导，理念是最大化减少开发重复开发成本……对每一层做到真正最优」。法定依据：治理自施工批次（governance-role §三·normal 级，commit 带 `[card:S26]`）。
> 门禁：R-ARCH-01/02/03/04/05（分层与入口封装）、R-DOC-01（承载点）、R-CN-20（开工入口）、R-CN-21（提交标签）、新增 R-CRUD-01/02。

## 开工必读（先于第 0 步）
先读根 `AGENTS.md` → `governance/J09_control_plane/加载协议.md` §七 → 本卡 → `governance/J04_skills/流程/并行施工流程.md` → 目标层 README；第一回合只输出归口回执四行（归类→查承载→改哪层为何改→影响投影与不做范围）并停下，不调用工具、不建 worktree/改文件；等用户回「开工」后再做第 0 步。本卡为治理自施工批次，用户已在本轮明确授权全面施工；回执已在对话与卡内给出，直接执行第 0 步。

## 第 0 步（不做不开工）
已建独立 worktree：`../kaiwu-crud`，分支：`wave2/crud`；只改本卡认领域；主树他人未提交改动（`example/absorb-cooladmin/**`、A10 外观套运行产物等）不触碰。

## 范围与禁改
- 可写：
  - `contracts/B07_contract/`（**仅新增** `contracts/resource.md`、`src/resource-contract.mjs`、`src/crud-protocol.mjs`、`src/index.mjs`、`tests/`；既有冻结 `contracts/server.md`、`contracts/remote-wire.md` 只读不改）
  - `resource-engine/D01_service/`（新增通用字段规则/守卫编排；不改已有 codegen/log-stats 行为）
  - `resource-engine/C01_service/`、`host/C05_composition_root/`
  - `client-runtime/A06_data_access/`、`client-runtime/A03_state/`、`app-shell/A01_view/`（新增通用资源页投影，不改既有契约与生成壳）
  - `data/E02_orm/`（列类型补 REAL，供业务金额/单价等非整数数值；既有 TEXT/INTEGER 行为不变）
  - `resource-engine/I02_codegen/`、`quality/I03_test/`
  - `projects/crud-kit/`（新建试点，不改 `projects/admin-scaffold/**`、`example/absorb-cooladmin/**`）
  - `J_governance/**`（执行卡、ADR、承载点登记、规则/门禁、选型套/内化登记如涉及、J05 资产台账、J10 产物重生成）
- 只读：D08 既有冻结契约（`contracts/D08_port/contracts/**`）、B07 既有 `server.md`/`remote-wire.md`、其他层表/生成层卡、A10 既有组件与主题基线。
- 禁改：不整体内化 cool-admin 前后端（TD-0003 仍保留）；不把 entity/controller/service 混进同一层目录；不新增层；不做低代码拖拽平台；不在生产自动建表；不改主树未提交文件；遇契约冲突/范围外停下问治理。

## 交付物（缺一门禁红；一律骨架范式 .mjs＋node:test，禁 .ts/生成 spec）
1. **契约层（B07）**：`contracts/resource.md`（资源契约 + CRUD 动作 wire 形状）＋`defineResourceContract` 冻结校验 ＋ `createCrudProtocol`（NormalizedRequest→模块调用→ApiResult，错误状态映射 400/401/403/404/409/422/500）＋单测。
2. **领域规则（D01）**：字段类型/必填/长度/数值/枚举/只读白名单校验与纯守卫编排（零 IO）＋单测。
3. **通用用例（C01）**：`defineCrudModule(contract, deps)` 提供 `list/page/info/add/update/remove`；统一执行 校验→鉴权→数据范围→唯一性/自定义守卫→读写（版本比较/时间戳/ID 端口）→审计；错误类 400/401/403/404/409/422；单测覆盖双存储等价、越权、数据范围、唯一冲突、乐观锁、审计。
4. **装配根（C05）**：`createCrudHandler(s)` 从 `StoreRegistry + defineRoutes + sourceResolver` 取源，按 `contract` 装配 C01 模块并返回 `NormalizedRequest → ApiResult` 协议处理器（支持租户 hint 解析、角色/权限解析注入）；单测。
5. **端侧（A06/A03/A01）**：`CrudClient`（动作路由客户端，错误带 status/fields）；`A03` 通用分页/增删改 thunk + 资源状态保留 total/page/pageSize；`A01` 纯投影 `buildCrudPage`（契约→列/筛选/表单/按钮/空载错三态）＋渲染骨架（不写业务规则）；单测。
6. **生成器（I02）**：契约→`E02` 表声明、菜单/权限种子、OpenAPI 投影、资源骨架文件清单；`--check` 可由 I02 自身测试比对；单测/golden。
7. **跨层契约测试（I03）**：`crud_kit_e2e.test.mjs` 用内存 DataSource + 假策略 + D01 守卫 + C01 + B07 protocol + C05 装配 + A06 CrudClient 跑通增删改查/权限/数据范围/409/审计全链；接回统一入口。
8. **试点示例（projects/crud-kit）**：一个 `products` 资源仅凭契约 + C05 装配即获得 6 动作 API；内置通用页调用 API；附 README 与可跑测试，展示与手写 CRUD 的代码量对比（不含框架源码）。
9. **治理落位**：ADR-0027（业务装配套决策）；`承载点登记.json` 登记资源契约/业务套口径；`规则清单.md` 新增 R-CRUD-01/02 + 对应门禁 `检查业务装配套.mjs` 并接回统一入口；`J05_assets/资产台账.yaml` 建账登记该资产；如新增层内标准/词典则重生成投影；J10 验收台产物重生成。
10. **验证**：层内测试全绿；`检查全部.mjs --fix --status` 全绿；干净检出/worktree 复跑 + 产物字节一致；一次提交带 `[card:S26]`；push 后 CI 异步核验。

## 验收口径
- 单测/golden：B07、D01、C01、C05、A06、A03、A01、I02、I03 新测试全部接入 `检查全部.mjs` 并绿。
- 行为等价：同一契约在两套 DataSource（内存 + 另一适配器/假源）下 list/page/add/update/remove 结果一致；未授权 403、缺用户 401、缺记录 404、版本冲突 409、校验/守卫 400/422、数据范围外不可见且不可改删。
- 安全默认：任何动作必须过权限检查；写动作必须过数据范围与输入白名单；不得把无策略的模块直接挂到路由；错误响应沿用 B07 `{ error }` 并附 `code/fields`（对既有 `{ error }` 兼容）。
- 项目提效证据：`projects/crud-kit` 中新增 `products` 资源的手写业务代码 ≤ 契约 1 份 + C05 装配 1 处（可选守卫），无手写 CRUD 路由/页面；记录前后行数对比。
- 门禁全绿→干净 worktree 复跑＋产物字节一致→一次提交→push→CI 异步核验。
- 提交标签：本卡批次 commit message 带 `[card:S26]`（R-CN-21）。

## 教学栏（义务，方法见认知地图·学习法）
每步汇报人话三件套（一句结论＋一个用户可判断点＋一个概念钉格）＋每轮末 teach-back 一句；渐隐计数记入复盘。

## 过渡与退出
- 过渡：新装配套与手写路由并存；不删除既有 `projects/admin-scaffold` 路由，先在 `projects/crud-kit` 验证；若某项能力（软删除/回收站、导入导出、动态插件）本轮未做，记入技术债台账并写清触发条件。
- 退出条件：CRUD 套的契约/协议/用例/生成/页面五件套在真实项目成为默认路径，旧手写重复模板退役；若未来引入编译级框架/生成器，保留同一资源契约作为唯一源。