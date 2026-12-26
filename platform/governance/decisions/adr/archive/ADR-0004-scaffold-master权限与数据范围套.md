# ADR-0004 · 内化 scaffold-master 权限与数据范围套进 D09（多套并存）

- 状态：accepted / scoped historical capability reference; not a global product mandate
- 日期：2026-12-21
- deciders：用户（方向：把完整开源脚手架 scaffold-master 按内化技能做到可运行达标）＋治理者（技术落点与首批 scope）
- next_review_due：2027-06-21
- supersedes / superseded_by：无（与 ADR-0002/0003 的 cool-admin 套并存）

> **架构范围更新（2026-12-26，ADR-0071/0070/0072）**：本文的权限/菜单/数据范围/生成器业务语义、来源追溯和行为测试仍作为历史能力资产参考；D09 物理层归属、旧层码、MJS-only 实现和硬编码套装配不再是目标规范。后续重构按真实消费者将权限/身份能力归入独立 capability（优先评估 IAM/authorization 边界），长期维护业务逻辑使用 TypeScript，外部引擎通过 Ports/Adapters 接入。存量实现继续兼容，迁移前必须审计消费者、数据语义、权限边界和回滚，不得直接搬目录或机械改扩展名。

> **适用范围澄清（2026-12-26，ADR-0071/0075）**：本文仅记录当时权限/菜单/数据范围/CRUD/代码生成等样例能力的来源、业务语义与验证经验。它不要求所有 Kaiwu 产品采用 Casbin、CoolAdmin、scaffold-master 或完整管理后台套件；新产品只按真实需求消费相关能力，技术实现遵循当前 TypeScript、Ports/Adapters 和独立产品边界。

---

## 背景（Context）

scaffold-master（`github.com/wbr664393425-lgtm/scaffold-master`，Spring Boot 3.5 + Vue3，MIT，用户自有版权）是完整稳定的通用后台脚手架。其核心业务规则有二：
1. **权限判定** `SystemPermissionResolver.hasPermission`：用户缺失或 status≠1 → false；roleCodes 含 `super_admin` → true（bypass）；否则 permissions.includes(code)。
2. **数据范围** `SystemDataScopeResolver`：五种范围 ALL/DEPT/DEPT_AND_CHILD/CUSTOM/SELF；任一启用角色 ALL 即全部；DEPT_AND_CHILD 用部门 ancestors 逗号链做 FIND_IN_SET 子树展开；行过滤判据 `allScope OR row.id=userId OR deptId∈deptIds`（自身按 u.id，非 create_by）。

这两套规则是内核，不应留在 Spring AOP（DataScopeAspect thread-local）与 MyBatis 查询里。D09 已有 casbin 套与 cool-admin 菜单套；scaffold-master 作为**新的一套**并入，多套并存按配置装配。

## 决策（Decision）

把上述规则等价重实现为 D09 策略层两个纯函数模块（规格重实现，非源码翻译）：
- `data-scope.mjs`：`DATA_SCOPE` 词表、`deptAndChildIds`（子树）、`allScope/selfOnly/limited` 判据构造、`resolveDataScope`（角色→判据）、`rowInScope/filterByScope`（行过滤）。函数式传判据，替代 thread-local。
- `scaffold-permission.mjs`：`SUPER_ADMIN_CODE='super_admin'`、`SCAFFOLD_MENU_TYPE{dir,menu,btn}`、`isSuperAdmin/hasPermission/collectPermissions/visibleMenus/buildMenuTree`。超管按 role_code（区别于 cool-admin 套的 label/roleId=1）。

数据以普通对象/数组传入，零框架零 IO。可运行消费样例 `projects/admin-scaffold`（Node 原生 http + 零依赖前端）演示登录/菜单/数据范围过滤/组织/字典/参数。

## 考虑过的选项及利弊

| 选项 | 优 | 劣 | 不选原因 |
|---|---|---|---|
| 抽进 D09 纯函数新套（本决策） | 规则纯、可单测、可装配、与既有套并存 | 需翻译字段与语义 | 选定 |
| 直接跑 Spring Boot 原项目 | 少写代码 | 绑 Java/MyBatis/MySQL/Redis，违反六边形内核纯 | 不选 |
| 合并进 cool-admin 套 | 少一套 | 超管判定/菜单类型/数据范围语义不同，混套污染 | 不选 |
| 全量等价（含 codegen/GSAP/全页面 parity）一次做完 | 完整 | 多日工程，阻塞可运行交付 | 首批不做，登记 TD-0005 延后 |

## 后果（Consequences）

- 正：D09 拥有 scaffold-master 权限＋数据范围套；**偿还 TD-0004**（数据权限/部门数据范围已内化，cool-admin 与 scaffold-master 两套数据范围语义均可装配）。可运行 demo 早上可启动验收。
- 负：codegen/日志完整 UI/GSAP 可视化/全页面像素级 parity/写操作 CRUD 闭环未做（TD-0005）。
- 相关：`内化登记.json` scaffold-master 条目、`projects/admin-scaffold/映射方案.md`、`references/内化案例/scaffold-master.md`、`技术债台账.json` TD-0004(repaid)/TD-0005。

## 自动化验证

- `D09_policy/tests/data-scope.test.mjs`（12）＋`scaffold-permission.test.mjs`（9）全绿：Golden Master 锁种子三用户、plant-violation 自证子树展开路径覆盖、双跑确定性、纯函数不改入参。
- `projects/admin-scaffold/tests/app.test.mjs`（6）全绿：登录鉴权、超管/非超管权限门、数据范围过滤后可见用户集（admin[1,2,3]/chensy[1,2]/wumin[3]）。
- `检查依赖方向.mjs` 绿（D09 零框架 import）；R-CN-19/20/23 绿。