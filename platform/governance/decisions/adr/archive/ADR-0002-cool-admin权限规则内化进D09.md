# ADR-0002 · cool-admin 权限判定规则内化进 D09

- 状态：accepted / scoped historical capability reference; not a global product mandate
- 日期：2026-12-21
- deciders：用户（方向：按六边形拿成熟项目等价内化）＋治理者（技术落点）
- next_review_due：2027-06-21
- supersedes / superseded_by：无

> **架构范围更新（2026-12-26，ADR-0071/0070/0072）**：本文的权限/菜单/数据范围/生成器业务语义、来源追溯和行为测试仍作为历史能力资产参考；D09 物理层归属、旧层码、MJS-only 实现和硬编码套装配不再是目标规范。后续重构按真实消费者将权限/身份能力归入独立 capability（优先评估 IAM/authorization 边界），长期维护业务逻辑使用 TypeScript，外部引擎通过 Ports/Adapters 接入。存量实现继续兼容，迁移前必须审计消费者、数据语义、权限边界和回滚，不得直接搬目录或机械改扩展名。

> **适用范围澄清（2026-12-26，ADR-0071/0075）**：本文仅记录当时权限/菜单/数据范围/CRUD/代码生成等样例能力的来源、业务语义与验证经验。它不要求所有 Kaiwu 产品采用 Casbin、CoolAdmin、scaffold-master 或完整管理后台套件；新产品只按真实需求消费相关能力，技术实现遵循当前 TypeScript、Ports/Adapters 和独立产品边界。

---

## 背景（Context）

cool-admin 是「一看就懂」的成熟后台，其权限判定规则 checkPerm 简单直接（单权限点、or/and 组合），但规则写在 Vue 组件与指令里。按六边形，业务规则属内核，不该留在前端框架里。

## 决策（Decision）

只把 cool-admin 的权限判定规则（`checkPerm`：string、`{or}`、`{and}`）等价重实现为 D09 策略层纯函数 `checkPerm(can, value)`；cool-admin 的 Vue 前端、Midway 后端、组件库不进内核。表现契约另存 `example/absorb-cooladmin/表现契约.md`。

## 考虑过的选项及利弊

| 选项 | 优 | 劣 | 不选原因 |
|---|---|---|---|
| 把 cool-admin 权限规则抽进 D09 | 规则纯函数、框架无关、可双跑 | 需翻译语义、写测试 | 选定 |
| 直接调 cool-admin 的 permission.ts | 快 | 绑 Vue/Cool 工具链、无法内核纯 | 违反 isolation 契约 |
| 自己另编一套规则 | 无依赖 | 无成熟参照、易错 | 违背「拿成熟项目」初衷 |

## 后果（Consequences）

- 正：D09 内核多一条 checkPerm 纯函数，前端 v-permission 只是其表现层；可被任何项目装配。
- 负：ABAC 等复杂规则不在本批；Vue/Midway 整体未改（见技术债）。
- 相关：`内化登记.json` cool-admin 条目；案例 `references/内化案例/cool-admin.md`。

## 自动化验证

- `D09_policy/tests/policy-kernel.test.mjs`（checkPerm 8 断言）绿；`检查依赖方向.mjs` 绿；R-CN-19/R-CN-23 绿。
