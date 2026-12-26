# ADR-0005 · scaffold-master 全量补齐：代码生成器／日志查询／CRUD 守卫／GSAP 可视化／珍珠玻璃还原

- 状态：accepted / scoped historical capability reference; not a global product mandate
- 日期：2026-12-21
- deciders：用户（方向：把 S20 延后的五大块「全量完成」，早上可打开运行使用，连续自主执行豁免停等）＋治理者（技术落点与等价口径）
- next_review_due：2027-06-21
- supersedes / superseded_by：无（承接 ADR-0004，偿还其登记的 TD-0005）

> **架构范围更新（2026-12-26，ADR-0071/0070/0072）**：本文的权限/菜单/数据范围/生成器业务语义、来源追溯和行为测试仍作为历史能力资产参考；D09 物理层归属、旧层码、MJS-only 实现和硬编码套装配不再是目标规范。后续重构按真实消费者将权限/身份能力归入独立 capability（优先评估 IAM/authorization 边界），长期维护业务逻辑使用 TypeScript，外部引擎通过 Ports/Adapters 接入。存量实现继续兼容，迁移前必须审计消费者、数据语义、权限边界和回滚，不得直接搬目录或机械改扩展名。

> **适用范围澄清（2026-12-26，ADR-0071/0075）**：本文仅记录当时权限/菜单/数据范围/CRUD/代码生成等样例能力的来源、业务语义与验证经验。它不要求所有 Kaiwu 产品采用 Casbin、CoolAdmin、scaffold-master 或完整管理后台套件；新产品只按真实需求消费相关能力，技术实现遵循当前 TypeScript、Ports/Adapters 和独立产品边界。

---

## 背景（Context）

ADR-0004（S20）已把 scaffold-master 的权限判定＋五种数据范围等价重实现进 D09，并交付可运行骨架，但把五大块登记为 TD-0005 延后：代码生成器、操作/登录日志完整查询 UI、GSAP 酷炫可视化、全页面像素级 parity、写操作 CRUD 闭环。用户引用该「诚实边界」段并明确要求「全量完成」，且授权连续自主执行（「不要再老是停了」）。本批（S21）即偿还 TD-0005。

## 决策（Decision）

把五大块的业务规则继续规格重实现为 D09 纯函数（非源码翻译），表现层在 example 消费：

1. **代码生成器** `codegen.mjs`：moduleName/businessName/javaType/formType/queryField/tableRow/columnRow/renderFiles（7 文件：entity/mapper/service/controller/api.ts/index.vue/menu.sql）/preview。列元数据以普通对象传入（替代 information_schema JDBC 读取），ZIP 打包在 example/zip.mjs（store＋CRC32，零依赖）。
2. **日志查询统计** `log-query.mjs`：parseTime（UTC 纯算法，不用 Date 构造）/normalizePage/paginate/filterOperLogs/filterLoginLogs/operStats/loginStats/loginHeatmap（星期×小时＋失败告警）/operTimeline（模块泳道，≤15min 合块）/operLogsCsv/loginLogsCsv（带 BOM）。时间由入参 now 注入保证确定性。
3. **CRUD 校验守卫** `crud-rules.mjs`：required/pattern/maxLength/minLength/phone/email/validate＋guardPassword/guardUserStatus/guardUsernameUnique/guardBuiltinAdmin/guardRoleCodeUnique/guardBuiltinRole/guardRoleInUse/guardPostCodeUnique/guardDeptHasChildren/guardDeptInUse/guardDictTypeUnique/guardConfigKeyUnique。
4. **GSAP 可视化六图**：PermissionTrace/MenuStarMap/PostLadder/DictSwatchbook/GeneratorPipeline/NeuralNet，在 example/public/viz.js 用 GSAP（CDN）驱动 SVG/canvas，数据取自真实内核接口。**GSAP 只在表现层**，D09 内核 forbidden_imports 含 gsap。
5. **珍珠玻璃设计语言还原**：example/public/style.css 取自源 tokens.css 逐字令牌（蓝 #236de9／青柠 #82dd2d／红 #ff5a50，玻璃 surface/e1-e3 阴影/r-xs~xl 圆角/rail-w232/topbar-h64）。**诚实口径：设计语言忠实还原，非认证的字节级像素一致**——源是 Vue3+Element Plus 组件库渲染，本实现是零依赖原生 DOM，组件级像素不可能逐字节相同，但令牌/配色/圆角/阴影/布局范式一致。

## 考虑过的选项及利弊

| 选项 | 优 | 劣 | 不选原因 |
|---|---|---|---|
| 规则进 D09 纯函数＋example 表现层（本决策） | 内核纯/可单测/可装配，GSAP 隔离在外圈 | 需翻译字段语义 | 选定 |
| 直接搬源 Vue/Java 文件 | 少写代码 | 绑框架、违反内核纯、许可未消除 | 不选 |
| 宣称字节级像素一致 | 听起来完整 | 不诚实（组件库渲染差异客观存在） | 不选，改诚实口径 |
| GSAP 进内核 | 省事 | 污染纯性、门禁红 | 不选，CDN 仅表现层 |

## 后果（Consequences）

- 正：**偿还 TD-0005**。D09 拥有 scaffold-master 完整套（权限＋数据范围＋codegen＋日志＋CRUD 守卫）；projects/admin-scaffold 全模块可运行（全页面 CRUD 闭环＋日志查询统计热力泳道 CSV＋代码生成导入预览 ZIP＋GSAP 六图＋珍珠玻璃主题）。
- 负：全页面 parity 是设计语言级而非字节级（已诚实声明）；GSAP 依赖 CDN（离线时静态降级，内核不受影响）。
- 相关：`内化登记.json` scaffold-master 条目、`技术债台账.json` TD-0005(repaid)、`projects/admin-scaffold/映射方案.md`、`references/内化案例/scaffold-master.md`。

## 自动化验证

- D09 新增 `codegen.test.mjs`/`log-query.test.mjs`/`crud-rules.test.mjs`（纯断言 harness，零 node: 依赖）全绿；既有 data-scope/scaffold-permission 测试不变绿。
- `projects/admin-scaffold/tests/app.test.mjs`（10）全绿：登录鉴权（含停用账号）、超管/非超管权限门、数据范围过滤（admin[1,2,3,4,5]/chensy[1,2]/wumin[3]）、CRUD 守卫（内置管理员/部门占用/角色占用/编码唯一）、CRUD 闭环（新增→编辑→重置密码→新密码登录→删除）、日志统计热力告警、代码生成导入→7 文件预览→幂等重导、双跑确定性。
- HTTP 实证：18 端点 200；CRUD roundtrip 201/200；越权 403；守卫失败 400；CSV 带 BOM；ZIP unzip 7 文件齐全。
- `检查依赖方向.mjs` 绿（D09 零框架零 IO，334 文件）；门禁 73/73；R-CN-19/20/23 绿。