# ADR-0003 · 内化 cool-admin 菜单权限模型（用户-角色-菜单/按钮）进 D09

- 状态：accepted / scoped historical capability reference; not a global product mandate
- 日期：2026-12-21
- deciders：用户（方向：完整内化 CoolAdmin 管理后台）＋治理者（技术落点）
- next_review_due：2027-06-21
- supersedes / superseded_by：无

> **架构范围更新（2026-12-26，ADR-0071/0070/0072）**：本文的权限/菜单/数据范围/生成器业务语义、来源追溯和行为测试仍作为历史能力资产参考；D09 物理层归属、旧层码、MJS-only 实现和硬编码套装配不再是目标规范。后续重构按真实消费者将权限/身份能力归入独立 capability（优先评估 IAM/authorization 边界），长期维护业务逻辑使用 TypeScript，外部引擎通过 Ports/Adapters 接入。存量实现继续兼容，迁移前必须审计消费者、数据语义、权限边界和回滚，不得直接搬目录或机械改扩展名。

> **适用范围澄清（2026-12-26，ADR-0071/0075）**：本文仅记录当时权限/菜单/数据范围/CRUD/代码生成等样例能力的来源、业务语义与验证经验。它不要求所有 Kaiwu 产品采用 Casbin、CoolAdmin、scaffold-master 或完整管理后台套件；新产品只按真实需求消费相关能力，技术实现遵循当前 TypeScript、Ports/Adapters 和独立产品边界。

---

## 背景（Context）

cool-admin 后端的权限模型是「用户 →(user_role)→ 角色 →(role_menu)→ 菜单（目录/菜单/按钮，perms 逗号分隔）」，含超管特例（roleIds 含 1 拿全部菜单）与 isAdmin（角色 label 含 admin）。这套模型是管理后台的核心业务规则，属内核，不应留在 Midway 框架与 TypeORM 实体里。

## 决策（Decision）

把该模型等价重实现为 D09 策略层纯函数模块 `menu-model.mjs`：`collectPerms`（权限点）、`visibleMenus`（可见菜单，orderNum 排序去重）、`buildMenuTree`（parentId 组树）、`isAdminRole` / `isSuperRole` / `allowedMenuIds`。数据以普通对象/数组传入，不依赖 ORM 与框架。

## 考虑过的选项及利弊

| 选项 | 优 | 劣 | 不选原因 |
|---|---|---|---|
| 抽进 D09 纯函数（本决策） | 规则纯、可单测、可被任何项目装配 | 需翻译字段与语义 | 选定 |
| 直接调 cool-admin 的 service（TypeORM 查询） | 少写代码 | 绑 Midway/TypeORM/数据库 | 违反六边形/内核纯 |
| 只保留前端 checkPerm 不建菜单模型 | 工作量小 | 缺菜单/按钮/角色的全链路模型 | 不完整 |

## 后果（Consequences）

- 正：D09 拥有完整菜单权限模型（角色过滤+超管特例+去重+排序+树），`checkPerm` 可与之配合判按钮。
- 负：数据权限（部门/数据范围）未做（TD-0004）；Vue 前端页面与 Midway 控制器未做（TD-0003）。
- 相关：`内化登记.json` cool-admin 条目 note、`内化案例/cool-admin.md` §10、`example/absorb-cooladmin/映射方案.md`。

## 自动化验证

- `D09_policy/tests/menu-model.test.mjs` 全绿；`检查依赖方向.mjs` 绿（D09 零框架 import）；R-CN-19/R-CN-23 绿。
