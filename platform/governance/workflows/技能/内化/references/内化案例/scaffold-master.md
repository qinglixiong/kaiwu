**HISTORICAL CASE STUDY.** Records an earlier scaffold-master research/adoption case. It is not a universal product scaffold or mandatory capability suite. Current product structure follows ADR-0075.

---

# 内化案例 · scaffold-master（权限＋数据范围＋codegen＋日志＋CRUD 全套）

- 批次：S20（权限＋数据范围）→ S21（全量补齐）→ S22（结构归位＋选型套机制）｜ADR-0004/0005/0006｜深度：refactor｜状态：active
- 源：`github.com/wbr664393425-lgtm/scaffold-master`（Spring Boot 3.5 + Vue3，MIT，用户自有版权），commit 577079e（2026-10-11）
- 落点：权限/数据范围套在 D09_policy（变体点 D09_permission_rules：基线 sets/scaffold，变体 sets/cooladmin，casbin 内核共享）；codegen/log-stats/crud-rules 在 D01_service（S22 归位）；分页/CSV 在 example/log-view.mjs
- 可运行样例：projects/admin-scaffold（零依赖 Node http＋珍珠玻璃前端＋GSAP 六图）

## 1. 为什么内化它
用户要把这个完整开源脚手架按内化技能做到「早上可打开运行使用」。其核心业务规则（权限判定＋五种数据范围）是内核，应从 Spring AOP/MyBatis 抽出为纯函数，可被任何项目装配。

## 2. 深度判定（6 类 DEPTHS）
refactor：源是 Java/MyBatis/MySQL/Redis 绑定的完整框架项目，不能 rehost（搬运行）；规则可规格重实现为纯函数 → refactor。许可 MIT＋用户自有版权 → 准入平凡满足（owner 同意）。GSAP 第三方许可风险通过「仅表现层 CDN、内核 forbidden_imports 含 gsap」隔离规避（S21 已落地六图）。

## 3. 取证
codeload tarball（git clone github.com:443 超时，tarball 可用）。sha256 00953a4c…，快照 .local/vendor/scaffold-master（gitignore），refactor 验收后删。

## 4. 关键规格读数
- 权限：用户缺失/status≠1→false；roleCodes 含 super_admin→true；否则 permissions.includes(code)。
- 数据范围：ALL/DEPT/DEPT_AND_CHILD/CUSTOM/SELF；任一启用角色 ALL→all；DEPT_AND_CHILD 用 ancestors 逗号链 FIND_IN_SET 子树；行过滤 allScope OR row.id=userId OR deptId∈deptIds（自身按 u.id 非 create_by）。
- 超管按 role_code（区别于 cool-admin 套 label/roleId=1）；菜单类型 dir/menu/btn。

## 5. 重实现差异（源 → 内核）
- DataScopeAspect thread-local → 函数式传判据（rowInScope/filterByScope）。
- 别名导出 scaffoldAllowedMenuIds/scaffoldVisibleMenus/scaffoldBuildMenuTree 避撞 cool-admin 套同名。
- 演示种子给非超管样例菜单授权（原种子仅超管有菜单），使数据范围可观察；内核 Golden Master 仍用原始种子。
- S21 codegen：GeneratorService 的 JDBC information_schema 读列 → 列元数据普通对象入参；moduleName/businessName/javaType/formType/queryField/columnRow 规格逐条重实现；7 文件模板里的 import 语句是文本产物，S22 门禁字符串感知后正常书写（不再拆字）。
- S21 日志：MonitorStatsService 聚合 → 纯函数；parseTime 用 UTC 纯算法不用 Date 构造（确定性）；时间由入参 now 注入；operTimeline 同模块间隔≤15min 合块、BLOCK_ID_LIMIT=50；loginHeatmap 失败≥threshold（默认 5）告警。S22 拆分：领域统计/过滤归 D01 log-stats.mjs，分页/CSV 序列化归 example/log-view.mjs。
- S21 crud-rules：SystemManagementService 写保护守卫 → 纯守卫函数（guardBuiltinAdmin id=1/guardBuiltinRole builtin=1/guardRoleInUse/guardDeptHasChildren/guardDeptInUse/编码唯一）；validate 规则组合 required/pattern/phone/email。S22 归 D01，守卫用 D06 invariant 原语表达（rule.validate(subject)?.message ?? null），错误文案逐字不变。
- S21 表现层：GSAP 仅 example/public/viz.js（CDN），D09 禁 gsap；珍珠玻璃 style.css 取源 tokens.css 逐字令牌；零依赖原生 DOM 替代 Vue3+Element Plus（设计语言级还原，非字节级像素）。

## 6. 等价证据
- S20：D09 data-scope.test.mjs（12）＋scaffold-permission.test.mjs（9）绿。Golden Master 锁种子（admin 全权限/allScope；chensy deptIds[5]；wumin deptIds[6]）；deptAndChildIds(2)=[2,5,6,7]、(1)=[1..11]、(5)=[5]。plant-violation 自证子树展开（退化为 DEPT 结果不同，破坏即红）；双跑逐字节一致；纯函数不改入参。
- S21：codegen/log-query/crud-rules 三测试（纯断言 harness）全绿。S22 归位后为 D01 codegen/log-stats/crud-rules 三测试＋D09 四测试；依赖门禁已字符串感知并豁免测试 node:，harness 仍保持纯断言风格。
- demo tests 10 绿：登录鉴权（含停用账号 sunhao）、超管/非超管权限门、数据范围过滤（admin[1,2,3,4,5]/chensy[1,2]/wumin[3]）、菜单导航差异、CRUD 守卫（内置管理员/部门占用/角色占用/编码唯一）、CRUD 闭环（新增→编辑→重置密码→新密码登录→删除）、日志统计热力告警（guest@10.0.0.99 失败源可检出）、codegen 导入→7 文件预览→幂等重导、双跑确定性。
- HTTP 实证：18 端点 200；CRUD roundtrip 201/200；wumin 越权 /api/roles→403；守卫失败 400（内置管理员/部门占用/角色占用）；CSV 带 BOM；ZIP unzip 7 文件齐全；进程稳定不崩溃。

## 7. 偿还
- S20 偿还 TD-0004（cool-admin 数据权限未内化）：数据范围套已等价内化。
- S21 偿还 TD-0005（全量）：①codegen.mjs（列元数据→7 文件模板→预览→ZIP，example zip.mjs 最小打包器 store＋CRC32）②log-query.mjs（筛选/分页/统计/趋势/星期×小时热力/失败告警/模块泳道/CSV，时间 now 注入确定性）③crud-rules.mjs（校验＋内置守卫）④GSAP 六图（PermissionTrace/MenuStarMap/PostLadder/DictSwatchbook/GeneratorPipeline/NeuralNet，表现层 CDN，内核禁 gsap）⑤珍珠玻璃设计语言还原（tokens.css 令牌逐字，蓝#236de9/青柠#82dd2d；诚实口径＝设计语言忠实还原非认证字节级像素一致）。

## 8. 退出
重实现成果长期资产，多套并存按配置装配；保修至 2027-01-21（owner 责任期非资产寿命）；只有明确判定无价值下线才改 retired。vendor 快照验收后删（Git 留痕）。

## 9. 教学钉格
数据范围判据（scope-as-criterion）：把「能看哪些行」凝成一个可传递的纯判据对象，查询/过滤共用，替代 thread-local 隐式上下文。超管按 role_code：身份判定锚定稳定编码而非易变 label。

## 10. S22 结构归位与选型套机制（ADR-0006）
结构复核发现六处落点/机制问题，用户选定方案 C（完整套机制）：
- **归位 D01**：codegen/log-stats/crud-rules 是跨对象运行时产品功能（非可插拔策略），从 D09 迁 D01。复核初判守卫归 D06，施工前读 D06.json「不管业务规则内容本身」边界，修正为 D01＋复用 D06 invariant 原语——**归位表与层边界冲突时以层边界 json 为准**。
- **职责拆分**：log-query 混三职责，领域统计/过滤留 D01 log-stats，分页/CSV（表现/导出）挪 example/log-view.mjs。
- **变体点落地**：D09 按套子目录 sets/scaffold（基线）＋sets/cooladmin（变体），casbin 内核共享；permission-sets.mjs＋resolvePermissionSet(config) 把「按配置装配」从口号变成结构；选型套登记新点 D09_permission_rules（基线指纹＋兼容矩阵，cooladmin×admin-scaffold 如实标 blocked）。index 导出名稳定→消费方零改动。
- **门禁诚实化**：依赖门禁正则扫字符串文本逼出 'im'+'port' 畸形写法→改字符串感知扫描（literalRanges，模板 ${} 表达式仍扫）＋测试 node: 豁免，畸形写法删除。
- 教学钉格：**「按配置装配」必须有变体点＋装配开关＋登记指纹三件支撑，否则只是别名导出＋硬 import 的伪多套**；门禁若逼出畸形代码，先修门禁而非迁就。