**HISTORICAL CASE STUDY.** Records an earlier permission-engine research/adoption case. It is not a universal requirement to use Casbin. Current external asset and licensing review follows `外部资产评估与接入.md`.

---

# 内化案例 · casbin（S17，2026-12-21）

> 首个完整走通 S16 架构隔离契约的内化案例。深度 refactor；重实现成果为长期资产、可多套并存。

## 1. 判深度（6 类 DEPTHS）

- 选择：`refactor`（规格重实现，默认深度）。
- 理由：要长期可控、进基线、不被框架绑死；只借 PERM 元模型范式，不搬实现源码。
- 未选：rehost（会绑 Apache Casbin 的 Go/TS 实现与运行时）、replatform（外部语义会污染内核）。

## 2. 准入与风险读数

- 来源：https://github.com/apache/casbin（原 casbin/casbin，2026-02 进入 Apache 孵化器）。
- commit：`7b6a390`（master，2026-12-15，页面核验）。
- 许可：Apache-2.0（SPDX）。copyleft 传染评估：无（宽松许可），与本项目 AGPL-3.0 商业双许可不冲突。
- 活跃度：2026-12 仍在高频提交；社区维护健康（对照 OPA/Cerbos/Permify/OpenFGA 后选定，Permify 已改 AGPL-3.0 且被收购，排除）。
- provenance：取证副本 `vendor/casbin/` 曾存 `rbac_model.conf` / `rbac_with_domains_model.conf` / README，sha256 已记入登记（rbac_model.conf = `280b90d2…9c46`）。

## 3. 取证快照与删除

- 取证方式：只取两个公开 `.conf` 模型定义（PERM 元模型的配置格式），不取任何实现源码。
- 验收后：`vendor/casbin/` 已删除（Git 留痕）——删的是取证副本，重实现资产 D09 内核长期保留。

## 4. 映射与隔离（isolation 契约）

| 契约字段 | 值 |
|---|---|
| kernel_layers | D09（纯内核） |
| port_contract | D08_port/contracts/auth.md（冻结，不改） |
| adapters | F04_auth/src/policy.mjs（框架/运行时侧） |
| forbidden_imports | vue/react/express/node:fs/node:path/casbin（非空） |
| verify_command | 检查依赖方向.mjs（内核纯性实证） |

ACL 翻译：Casbin 的 `r/sub/obj/act` 与 `p/g` 行翻译为 D09 的 model 配置对象 + policy 数据，内核不认 Casbin 的类名/模块名。

## 5. 规格重实现

- 产出：`iam/D09_policy/src/{model,policy,enforcer,index}.mjs` —— 全部自写纯函数，零外部依赖、零 IO。
- 实现范围：`some(allow)` effect + RBAC + domain RBAC + 通配 `*` + 角色继承环安全 + 失败关闭。
- 未实现（扩展点）：ABAC matcher、多 effect、策略热加载——避免把简单契约做复杂。

## 6. 等价与双跑

- control：旧 `createRolePolicy`（直接查表）；candidate：`createD09RolePolicy`（D09 内核）。
- 方法：全组合比对 `can()` / `permissionsOf()`，3 组角色集 × 6 角色探点 × 11 权限探点。
- 结果：**360 个组合，差异 0**（`F04_auth/tests/policy-parity.test.mjs`）。

## 7. 责任、保修与资产存亡

- owner：S17 治理自施工 / D09_policy 域；Trusted Committer：治理者。
- 保修期：30 天（2026-12-21 至 2027-01-21），owner 修缺陷——**责任期，非资产寿命**。
- 资产存亡：本套为长期资产，`status=active`；后续可画其它权限内核并存为多套，按配置装配。只有用户/开发者明确判定无价值才改 retired。

## 8. 退出条件

用户/开发者判定本套已无价值并明确决定下线；或被更成熟的多套之一取代且不再装配。换引擎时按 isolation 契约重写 adapters，内核不动。

## 附：cool-admin 权限规则等价内化（2026-12-21）

- 来源：cool-team-official/cool-admin-vue，commit a2d4ee9（2025-12-17），MIT 许可，只读 clone 到 /tmp 取证。
- 内化内容：其权限判定业务规则 `checkPerm(值)` —— 单权限点 / `{or:[...]}` 任一满足 / `{and:[...]}` 全部满足 —— 按六边形抽进 D09 内核（`checkPerm` 纯函数），前端 `v-permission` 指令只是该规则的表现层调用，不进内核。
- 等价证据：D09 层内测试 8 个断言覆盖 or/and/空值/失败关闭，全绿；内核纯性与依赖方向门禁绿。
- 表现契约已固化 `example/absorb-cooladmin/表现契约.md`（登录页结构/文案/字段、主界面布局）；像素级截图因本环境无浏览器工具，如实标注「未取证」。
- 这是等价内化的第一小块（权限规则层）；cool-admin 的 Vue 前端与 Midway 后端尚未整体改造，不作为本次交付。
