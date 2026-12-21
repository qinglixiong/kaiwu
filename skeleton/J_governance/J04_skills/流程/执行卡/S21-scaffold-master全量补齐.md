# S21 · scaffold-master 全量补齐（codegen／日志／CRUD／GSAP／珍珠玻璃，治理自施工批次）

> 拍板：用户 2026-12-21 引用 S20「诚实边界」段＋前缀「全量完成」，要求把延后五大块全做掉，「按内化方式从前到后每步循环执行做到完全达标，我早上打开运行使用，不要再老是停了」——豁免逐步过目停等，授权连续自主执行。技能依据：governance-role §二默认生效／§三 card 级（内化）／§六内化编排；内化 SKILL.md ⓪→⑨。门禁：R-CN-19（isolation 契约）、检查依赖方向.mjs（内核纯性）、R-CN-20/23。开工必读 `加载协议.md`。

## 开工必读（先于第 0 步）
根 `AGENTS.md` → `J09_control_plane/加载协议.md` → 本卡 → `J04_skills/技能/内化/SKILL.md` → `references/内化外部资产.md`／`内化映射逐层推演.md`／`内化标准与方式.md` → ADR-0004（承接）→ D09 既有套（data-scope/scaffold-permission/menu-model）→ `projects/admin-scaffold`（S20 可运行样例）。治理自施工，主树 main 直接执行，不走工人停等「开工」。

## 归口回执（第一回合）
- **归类**：内化外部资产（card 级），refactor 深度，治理自施工批次，偿还 TD-0005。
- **查承载**：codegen/日志/CRUD 规则承载点＝D09_policy 策略层（新增三套纯内核，与既有套多套并存）；可运行消费样例承载点＝projects/admin-scaffold（全页面＋GSAP＋珍珠玻璃）；登记承载＝内化登记.json/技术债台账.json/adr。
- **改哪层为何改**：改 D09（codegen/log-query/crud-rules 纯函数化，脱离 Spring JDBC/MyBatis/AOP）＋example（全模块编排消费＋前端重建）＋J02 登记＋J04 案例＋J10 产物重建；不改 D08 冻结契约、不改既有套字节。
- **影响投影**：J10 验收台需重建（新文件进树）；门禁 D09 测试注册行追加三测试；TD-0005 偿还；ADR-0005 新增。
- **不做范围**：外部源码不搬只重实现；不宣称字节级像素一致（设计语言级还原，诚实口径）；GSAP 不进内核（仅表现层 CDN）。
- 第一回合先出本归口回执再施工；治理自施工不走工人派工口令停等，但开工入口结构（加载协议＋归口回执＋第一回合）不缺。

## 第 0 步（不做不开工）
主树 main 施工，开工前 git status 基线干净。取证快照 `.local/vendor/scaffold-master/`（gitignore，sha256 00953a4c… 与 S20 一致），refactor 验收后删（删取证副本，不删重实现资产）。

## 目标源（核实锁定）
`https://github.com/wbr664393425-lgtm/scaffold-master`，MIT，copyright 用户本人，commit 577079e（2026-10-11）。**非**桌面 `酷炫后台管理`（tkb000111/admin，误认目标勿用）。

## 范围与禁改
- 可写：`D_domain/D09_policy/`（三套新内核＋测试＋index 导出）、`projects/admin-scaffold/`（core/server/zip/seed/public/tests/README/映射方案）、`J02_docs/内化登记.json`／`技术债台账.json`／`adr/`、`J04_skills/技能/内化/references/内化案例/`、`J06_scripts/脚本/检查全部.mjs`（D09 测试注册行）、`J10_console` 产物（重建）。
- 只读：D08 冻结契约、D06 不变量、检查依赖方向.mjs、cool-admin/casbin/scaffold 既有套字节。
- 禁改：外部源码（只重实现不搬）、既有套行为、验收台无关源。

## 全量 scope（用户明确「全量完成」）
**做**：①代码生成器（列元数据→7 文件模板→预览→ZIP）②操作/登录日志完整查询 UI（筛选/分页/统计/趋势/热力/告警/泳道/CSV）③GSAP 酷炫可视化六图④全页面珍珠玻璃设计语言还原⑤增删改完整闭环（用户/角色/部门/岗位/菜单/字典/参数 CRUD＋校验守卫）。
**诚实口径**：全页面 parity＝设计语言忠实还原（令牌/配色/圆角/阴影/布局范式一致），非认证字节级像素一致（源 Vue3+Element Plus 组件库渲染 vs 本零依赖原生 DOM，组件级像素客观不可能逐字节相同）。

## 交付物（缺一门禁红；骨架范式 .mjs＋纯断言 harness）
1. D09 内核 `codegen.mjs`＋`log-query.mjs`＋`crud-rules.mjs`（纯函数，零 IO，零 node: 依赖），index.mjs 追加导出（codegenPreview 等避撞）。
2. 等价测试 `codegen.test.mjs`/`log-query.test.mjs`/`crud-rules.test.mjs`（纯断言 harness，因依赖门禁把 node:test/node:assert 判 IO）。
3. 可运行样例升级 `projects/admin-scaffold`：zip.mjs（最小 ZIP）/seed.mjs（5 用户＋日志种子＋库表）/core.mjs（mutable＋全 CRUD＋日志＋codegen 编排）/server.mjs（全端点＋权限门＋ZIP/CSV）/public（珍珠玻璃 style.css＋app.js＋pages.js＋viz.js）/tests（10）。
4. 登记：TD-0005 偿还、ADR-0005、内化登记 note 更新、案例更新。
5. 门禁 D09 测试注册行追加；验收台产物重建。

## 验收口径
- 全量门禁绿（73/73）；D09 零框架 import、零 IO（检查依赖方向.mjs 334 文件绿）。
- D09 三新测试全绿；demo tests 10 绿（admin 可见[1,2,3,4,5]；CRUD 守卫/闭环；日志统计热力告警；codegen 导入→7 文件→幂等；双跑）。
- 可运行 demo：`node server.mjs` 启动，18 端点 200，CRUD roundtrip，越权 403，守卫 400，CSV 带 BOM，ZIP unzip 7 文件，进程稳定。
- 精确 git add → commit `[card:S21]` → push → CI 核验。
- 教学义务：每步人话三件套＋轮末 teach-back；概念钉格＝规格重实现（spec-reimplementation，非翻译）、表现层/内核隔离（GSAP 外圈）。

## 过渡与退出
重实现成果（D09 三新套＋demo 全模块）是长期资产，多套并存按配置装配；30 天保修是 owner 责任期非资产寿命；vendor 快照验收后删（Git 留痕）；status=active=在用，只有明确判定无价值下线才改 retired。