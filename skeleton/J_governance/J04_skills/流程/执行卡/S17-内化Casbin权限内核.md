# S17 · 内化 Casbin 权限内核（治理自施工批次）

> 拍板：用户 2026-12-21「拿一个真项目重实现」「我要最好的」＋行业核验结论（node-casbin 是「可内化/配置驱动/零框架依赖/JS-TS」四条件唯一全满足者）。技能依据：governance-role §二默认生效／§三 normal 卡改（内化）／§六内化编排。门禁：R-CN-19（isolation 契约）、检查依赖方向.mjs（内核纯性）。开工必读 `加载协议.md`。

## 开工必读（先于第 0 步）
先读根 `AGENTS.md` → `J_governance/J09_control_plane/加载协议.md` §七 → 本卡 → `governance-role/SKILL.md` §六 → `references/内化外部资产.md` → `D_domain/D08_port/contracts/auth.md`（冻结契约）→ `F_infrastructure/F04_auth/src/policy.mjs`（现有 RBAC 雏形）。本卡治理自施工，治理者显式声明后直接执行；第一回合的归口回执见首段与汇报（归类→查承载→改哪层为何改→影响投影与不做范围），治理自施工不走工人派工口令的停等「开工」，但开工入口结构不缺。

## 第 0 步（不做不开工）
治理自施工：主树 `main` 施工，开工前 `git status` 记录基线（本批开始时工作树干净，仅 .workbuddy/ 未跟踪）。取证用 `vendor/casbin/` 临时快照，验收后删除（rehost 才留，refactor 不留）。

## 范围与禁改
- 可写：`D_domain/D09_policy/`（权限策略内核落点）、`D_domain/D08_port/contracts/auth.md`（**仅追加**扩展声明，冻结面不改）、`F_infrastructure/F04_auth/src/policy.mjs`（接入点）、`J02_docs/内化登记.json`（登记条目）、`J10_console` 产物（重建）。
- 只读（查承载，禁改）：`D_domain/D08_port/contracts/auth.md` 冻结条款、`D06_invariant`、`检查依赖方向.mjs`。
- 禁改：外部开源项目源码（只重实现不搬）、现有 `AuthFacade` 冻结接口签名、验收台无关源、基线套字节。遇契约冲突停下问治理。

## 交付物（缺一门禁红；一律骨架范式 .mjs＋node:test，禁 .ts/生成 spec）
1. **取证快照**：`vendor/casbin/` 存 node-casbin 的 model.conf 机制参考（README/关键 .conf 示例），sha256 与 commit 进登记；验收后删快照。
2. **权限内核**（D09_policy，纯 .mjs）：把 Casbin「模型即配置 + 策略即数据 + enforce 判定」重实现为纯函数内核——
   - `model.conf` 的 PERM 元模型（request/policy/role_definition/effect/matchers）解析为配置对象；
   - 策略行（p/g）为数据，可注入；
   - `enforce(sub, obj, act)` 纯判定（先支持 RBAC + 带 domain 的多租户 + 通配/角色继承，ABAC matcher 留扩展点不实现）；
   - 内核零外部依赖、零 IO（过 检查依赖方向.mjs 的 D 域纯性）。
3. **接入点**：`F04_auth/src/policy.mjs` 的 `createRolePolicy` 保留为兼容适配器，新增基于 D09 内核的工厂；`AuthService.can` 两实现行为一致（双跑证明）。
4. **等价双跑**：control=现有 `createRolePolicy`、candidate=新内核，同输入比对返回值，差异记录；差异清零才切。
5. **内化登记**：`内化登记.json` 增一条 active/refactor，字段齐全（source/license_spdx/owner/warranty_until/exit_condition）＋ isolation 契约（kernel_layers=[D09]、port_contract、adapters、forbidden_imports 非空、verify_command 指向 检查依赖方向.mjs）。
6. **案例沉淀**：`references/内化案例/casbin.md`（深度/读数/差异/退出）。
7. **验收台产物**重建（新目录/新文件进树）。

## 验收口径
- 全量门禁绿（R-CN-19 isolation、R-CN-20/21、检查依赖方向.mjs、验收台产物一致）；内核纯性：D09 层零外部 import、零 IO。
- 双跑差异记录为零或已登记已知差异；现有 auth 契约测试全绿、行为不变。
- 精确 git add（禁夹带）→ commit 带 `[card:S17]`（R-CN-21）→ push 另行拍板。
- 教学义务：每步人话三件套＋每轮末 teach-back；概念钉格＝模型即配置（model-as-config）、策略即数据。

## 教学栏（义务，方法见认知地图·学习法）
每步汇报人话三件套＋每轮末 teach-back 一句；渐隐计数记入复盘。

## 过渡与退出（开发期手法 ≠ 资产存亡）
- **重实现成果是长期资产**：D09 Casbin 内核实现好后长期保留、可复用，不因保修期满或时间流逝删除/退役。30 天保修是 owner 的责任期，不是资产寿命。
- **多套并存、配置装配**：本套按选型套机制登记为权限内核的一个「套」；以后可画其它成熟权限内核（如 RuoYi 模型），成熟的多套并存，通过配置开关装配，开新项目时选一套作基座。多套是资产组合，不是缺陷。
- **双跑只是开发期手法**：何时切、切不切由开发者按双跑验证结果定，不是资产存亡规则。旧的 `createRolePolicy` 是半成品——若被本套完全取代且无保留价值，删除；若仍有场景用，留作可装配的另一套。删除只按价值判断（用户/开发者）。
- **vendor 快照 ≠ 重实现资产**：`vendor/casbin/` 是原始取证副本，验收后删除（Git 留痕）；删的是取证副本，重实现资产（D09 内核）长期留。
- **status 语义**：本套登记 `active`＝在用（长期）；只有用户/开发者明确判定该套已无价值、决定下线时才改 `retired`，与保修期无关。
