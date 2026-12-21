# 内化案例 · cool-admin（2026-12-21）

> 第二案例、首个「按六边形外圈/内核映射」的规则层内化。深度 refactor；本批只内化权限判定规则 checkPerm，属长期资产。

## 1. 判深度（7R）

- 选择：`refactor`（规格重实现，默认深度）。
- 理由：只取其「权限判定规则」（业务规则），按六边形抽进 D09 内核；框架/页面不搬。
- 未选：rehost（Vue 前端 + Midway 后端整套搬会绑死框架）、replatform（外部语义污染内核）。

## 2. 准入与风险读数

- 来源：https://github.com/cool-team-official/cool-admin-vue
- commit：`a2d4ee9bbfd6bfce880382f0bf6f8dd8f3397a2d`（2025-12-17，只读 clone 核验）。
- 许可：MIT（LICENSE 原文核验，Copyright 厦门闪酷科技开发有限公司）。宽松，不传染。
- 活跃度：模块化/插件化后台框架，演示站 show.cool-admin.com。
- provenance：只读 clone 到 /tmp 取证（取证副本不入库、验收后不在仓库留 vendor）；`permission.ts` sha256=`bc53cb7bc0d2fb82d90f5970cbebf2874ee03233005ed4eef9a00925409c2bb5`。

## 3. 取证快照与删除

- 取证方式：只读公开源码里的权限判定规则（`src/modules/base/utils/permission.ts`）与其前端调用（directives/permission.ts），不取实现源码入库。

## 4. 映射与隔离（isolation 契约）

| 契约字段 | 值 |
|---|---|
| kernel_layers | D09（纯内核） |
| port_contract | D08_port/contracts/auth.md（冻结，不改） |
| adapters | F04_auth/src/policy.mjs（框架/运行时侧） |
| forbidden_imports | vue/element-plus/pinia/node:fs/node:path/lodash-es（非空） |
| verify_command | 检查依赖方向.mjs（内核纯性实证） |

ACL 翻译：cool-admin 的权限字符串/对象（`string` 或 `{or:[...]}`/`{and:[...]}`）翻译为 D09 `checkPerm(can, value)` 纯函数；`v-permission` 指令不进内核。

## 5. 规格重实现

- 产出：`D_domain/D09_policy/src/enforcer.mjs` 的 `checkPerm(can, value)` 纯函数（导出经 index.mjs）。
- 实现范围：单权限点、`{or:[...]}` 任一满足、`{and:[...]}` 全部满足、空值失败关闭。

## 6. 等价与双跑

- 等价证据：`D_domain/D09_policy/tests/policy-kernel.test.mjs` 第 9 组 8 个断言覆盖 or/and/空值/失败关闭，全绿；内核纯性与依赖方向门禁绿。
- 表现契约：`example/absorb-cooladmin/表现契约.md`（登录页结构/文案/字段、主界面布局）；像素级截图因本环境无浏览器工具如实标「未取证」。

## 7. 责任、保修与资产存亡

- owner：S17/S19 治理自施工 / D09_policy 域；Trusted Committer：治理者。
- 保修期：30 天（2026-12-21 至 2027-01-21），责任期非资产寿命。
- 资产存亡：长期资产 status=active；多套可并存配置装配；用户/开发者判定无价值才 retired。

## 8. 退出条件

用户/开发者判定本规则已无价值并明确决定下线；或被更成熟的多套之一取代且不再装配。换引擎时按 isolation 契约重写 adapters，内核不动。

## 9. 未完成（如实）

- cool-admin 的 Vue 前端与 Midway 后端**未整体改造**（本批只到权限规则层）。
- 表现契约的像素级截图未取证（环境无浏览器工具）。
- 相关决策见 ADR-0002。

## 10. 完整后台内化 · 权限模型（用户-角色-菜单/按钮）

- 追加来源：cool-admin-midway（后端），commit `e545ef6f3b0c08581e34bd3207ca57d851ccc3ae`（2026-07-17），MIT；取证件 `perms.ts` sha256 `7a4a590d…5d15f31`、`menu.ts` `63914909…1cff918`。
- 模型：用户 →(user_role)→ 角色 →(role_menu)→ 菜单；菜单字段 parentId/name/router/perms/type(0目录1菜单2按钮)/orderNum/isShow；`getPerms` 拆 perms 逗号去重；`roleIds` 含超管(1) → 全部菜单；`isAdmin` 看角色 label 含 admin。
- 重实现：`D_domain/D09_policy/src/sets/cooladmin/menu-model.mjs` —— `collectPerms` / `visibleMenus` / `buildMenuTree` / `isAdminRole` / `isSuperRole` / `allowedMenuIds`（纯函数，零 IO；S22 归入 cooladmin 权限套）。
- 等价测试：`D_domain/D09_policy/tests/menu-model.test.mjs` 全绿（角色过滤/超管特例/去重/排序/树）。
- 映射方案：`example/absorb-cooladmin/映射方案.md`（前后端逐层归位；其余部件为规划）。
- 未做：数据权限（部门/数据范围）、Vue 前端页面、Midway 控制器/适配器等——记 TD-0003/TD-0004，后续分批。
- 相关决策见 ADR-0003。
