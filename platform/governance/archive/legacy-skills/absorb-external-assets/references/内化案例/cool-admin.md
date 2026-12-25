**HISTORICAL CASE STUDY.** Records an earlier CoolAdmin reference implementation. It is not a product template or universal UI/permission requirement. Current licensing and adoption rules follow `外部资产评估与接入.md`.

---

# 内化案例 · cool-admin（2026-12-21）

> 第二案例、首个「按六边形外圈/内核映射」的规则层内化。深度 refactor；本批只内化权限判定规则 checkPerm，属长期资产。

## 1. 判深度（6 类 DEPTHS）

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

- 产出：`iam/D09_policy/src/enforcer.mjs` 的 `checkPerm(can, value)` 纯函数（导出经 index.mjs）。
- 实现范围：单权限点、`{or:[...]}` 任一满足、`{and:[...]}` 全部满足、空值失败关闭。

## 6. 等价与双跑

- 等价证据：`iam/D09_policy/tests/policy-kernel.test.mjs` 第 9 组 8 个断言覆盖 or/and/空值/失败关闭，全绿；内核纯性与依赖方向门禁绿。
- 表现契约：`example/absorb-cooladmin/表现契约.md`（登录页结构/文案/字段、主界面布局）；S25 已取证像素基准三图（show.cool-admin.com 1440×900@2x，evidence/baseline）＋设计值 getComputedStyle 逐项对照差异=0。

## 7. 责任、保修与资产存亡

- owner：S17/S19 治理自施工 / D09_policy 域；Trusted Committer：治理者。
- 保修期：30 天（2026-12-21 至 2027-01-21），责任期非资产寿命。
- 资产存亡：长期资产 status=active；多套可并存配置装配；用户/开发者判定无价值才 retired。

## 8. 退出条件

用户/开发者判定本规则已无价值并明确决定下线；或被更成熟的多套之一取代且不再装配。换引擎时按 isolation 契约重写 adapters，内核不动。

## 9. 未完成（如实）

- cool-admin 的 Midway 后端控制器/适配器**未整体改造**（内核只到权限规则层）；Vue 前端不搬码，但 S25 已把界面规格重实现为 A10 外观套（见 §11）。
- 逐模块全像素还原（S26 已补齐 14 页基准，见 §12；后端仍为规划见 §9）。
- 相关决策见 ADR-0002/0009。

## 10. 完整后台内化 · 权限模型（用户-角色-菜单/按钮）

- 追加来源：cool-admin-midway（后端），commit `e545ef6f3b0c08581e34bd3207ca57d851ccc3ae`（2026-07-17），MIT；取证件 `perms.ts` sha256 `7a4a590d…5d15f31`、`menu.ts` `63914909…1cff918`。
- 模型：用户 →(user_role)→ 角色 →(role_menu)→ 菜单；菜单字段 parentId/name/router/perms/type(0目录1菜单2按钮)/orderNum/isShow；`getPerms` 拆 perms 逗号去重；`roleIds` 含超管(1) → 全部菜单；`isAdmin` 看角色 label 含 admin。
- 重实现：`iam/D09_policy/src/sets/cooladmin/menu-model.mjs` —— `collectPerms` / `visibleMenus` / `buildMenuTree` / `isAdminRole` / `isSuperRole` / `allowedMenuIds`（纯函数，零 IO；S22 归入 cooladmin 权限套）。
- 等价测试：`iam/D09_policy/tests/menu-model.test.mjs` 全绿（角色过滤/超管特例/去重/排序/树）。
- 映射方案：`example/absorb-cooladmin/映射方案.md`（前后端逐层归位；其余部件为规划）。
- 未做：数据权限（部门/数据范围）、Vue 前端页面、Midway 控制器/适配器等——记 TD-0003/TD-0004，后续分批。
- 相关决策见 ADR-0003。

## 11. 表现面补齐 · A10 独立外观套（S25，2026-12-21）

- 起因：用户打开 demo 发现样式/组件与源相差远——内化至今未解决的是表现面。用户选路径 A（落地 A10 外观套）＋目标 cool-admin。
- 取证：登录 show.cool-admin.com 截 login/main-dashboard/user-list 三张像素基准（1440×900@2x，evidence/baseline）；读源 theme/config.ts＋element-ui/css＋slider/main/topbar/process/views 取精确色值/几何。
- 产出（值照源、格式按我们）：
  - 主题包 `design-system/A10_design_system/themes/admin-blue`（44 语义角色由 light/dark 分片覆值；用途命名，来源 cool-admin 记 description）。
  - 壳 `shells/cooladmin`（四区 slider/topbar/process/views；几何为壳自持 `--ca-*`，geometry.mjs ↔ look.css 三方对账＋单测守门；look.css 只消费语义角色）。
  - button 增 plain 描边变体＋色调感知禁用态（color-mix）。
  - demo `example/absorb-cooladmin` 经 /a10/* live 消费外观套，重建完整 SPA（登录/仪表盘/用户列表 CRUD/角色/菜单），权限走 D09（等价测试 5/5 绿）。
- 等价证明：设计值 getComputedStyle 逐项对照源值差异=0（表现契约.md 对照表）＋同视口实际渲染 evidence/actual；A10 五门禁全绿＋cooladmin 壳单测 6/6。
- 已知差异（登记非缺陷）：菜单/用户为演示数据；登录弧形/仪表盘迷你图为规格重实现占位；逐模块全像素另批。
- 相关决策见 ADR-0009。


## 12. 全页面像素补齐（S26，2026-12-21）

- 起因：用户实测 S25 页面「各种效果相差非常远」；追问「不是有源码为什么靠截图？」，取证方式改为**先读源 Vue 模板＋SCSS＋源站 computedStyle**，截图只作对照。
- 基准扩为 14 页：`evidence/baseline/`（login/main-dashboard/user-list/menu/role/param-list/log/task-list/dict/file/recycle/plugin/userlist/crud），同视口 `evidence/actual/` 由 `run/scripts/shot.mjs` 自动截取并跑交互冒烟（增删闭环/折叠/用户下拉/退出登录，0 console error）。
- 重实现：demo 前端改为无依赖单页 `run/public/app.js`（约 1700 行）＋`index.html` live 引入 A10 令牌/主题/壳/组件 CSS；13 个页面全部带真实增删改查弹窗与 `/admin-api` 闭环；权限走 D09 permmenu（超管返回 `*` 通配）。
- A10 校正（值照源、格式按我们）：cooladmin 壳目录图标 18px 圆章＋展开行不加深；button text 变体主色蓝字浅蓝边；input/tag 按源值；语义角色分片 `space.inset.control→{space.16}`、`field→{space.12}` 归入节奏刻度（源 15/11 差 1px 登记）。
- 门禁/体积：统一门禁 76/76；J10 验收台把 `tokens/generated/{tokens,themes}.css`、`令牌对照表.md` 纳入 VIEW_PROJECTED_SOURCE，单页 3.33MiB < 4MiB。
- 已知差异（登记非缺陷）：演示数据；弧形背景为等价 SVG；仪表盘图表为手写 SVG；跨平台字体亚像素差异。
- 相关决策见 ADR-0009（S26 补记）。
