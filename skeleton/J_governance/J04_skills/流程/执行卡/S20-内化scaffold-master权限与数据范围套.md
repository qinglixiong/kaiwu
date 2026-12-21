# S20 · 内化 scaffold-master 权限与数据范围套（治理自施工批次）

> 拍板：用户 2026-12-21「把完整开源项目 scaffold-master 按内化方式从前到后每步循环执行做到完全达标，我早上打开运行使用，不要再老是停了」——豁免逐步过目停等，授权连续自主执行。技能依据：governance-role §二默认生效／§三 card 级（内化）／§六内化编排；内化 SKILL.md ⓪→⑨。门禁：R-CN-19（isolation 契约）、检查依赖方向.mjs（内核纯性）、R-CN-20/23。开工必读 `加载协议.md`。

## 开工必读（先于第 0 步）
根 `AGENTS.md` → `J09_control_plane/加载协议.md` → 本卡 → `J04_skills/技能/内化/SKILL.md` → `references/内化外部资产.md`／`内化映射逐层推演.md`／`内化标准与方式.md` → `D08_port/contracts/auth.md`（冻结契约）→ D09 既有 `menu-model.mjs`/`enforcer.mjs`（多套范式）→ `example/admin-demo`（可运行消费样例范式）。治理自施工，主树 main 直接执行，不走工人停等「开工」。

## 归口回执（第一回合）
- **归类**：内化外部资产（card 级），refactor 深度，治理自施工批次。
- **查承载**：权限/数据范围规则承载点＝D09_policy 策略层（已有 casbin/cool-admin 套，本批新增 scaffold-master 套，多套并存）；可运行消费样例承载点＝projects/admin-scaffold；登记承载＝内化登记.json/技术债台账.json/adr。
- **改哪层为何改**：改 D09（内核规则纯函数化，脱离 Spring AOP/MyBatis）＋example（编排消费）＋J02 登记＋J04 案例＋J10 产物重建；不改 D08 冻结契约、不改既有套字节。
- **影响投影**：J10 验收台需重建（新文件进树）；门禁 D09 测试注册行追加新测试；TD-0004 偿还、TD-0005 新增。
- **不做范围**：codegen/日志完整 UI/GSAP 可视化/全页面 parity/写 CRUD（TD-0005 延后）；外部源码不搬只重实现。
- 第一回合先出本归口回执再施工；治理自施工不走工人派工口令停等，但开工入口结构（加载协议＋归口回执＋第一回合）不缺。

## 第 0 步（不做不开工）
主树 main 施工，开工前 git status 基线干净（仅 .workbuddy/ 未跟踪）。取证快照 `.local/vendor/scaffold-master/`（gitignore），refactor 验收后删（删取证副本，不删重实现资产）。

## 目标源（核实锁定）
`https://github.com/wbr664393425-lgtm/scaffold-master`，MIT，copyright 用户本人，commit 577079e（2026-10-11），tarball sha256 00953a4c…。**非**桌面 `酷炫后台管理`（那是 tkb000111/admin 多租户迁移项目，误认目标勿用）。

## 范围与禁改
- 可写：`D_domain/D09_policy/`（新套内核＋测试）、`projects/admin-scaffold/`（可运行消费样例）、`J02_docs/内化登记.json`／`技术债台账.json`／`adr/`（登记）、`J04_skills/技能/内化/references/内化案例/`（案例）、`J10_console` 产物（重建）。
- 只读：D08 冻结契约、D06 不变量、检查依赖方向.mjs、cool-admin/casbin 既有套字节。
- 禁改：外部源码（只重实现不搬）、既有套行为、验收台无关源。

## 首批 scope（治理者自决，用户 broadly 授权「做到达标」）
**做**：认证登录、RBAC 权限判定（super_admin bypass/状态门/权限点）、五种数据范围解析与行过滤、菜单可见与三级树、组织/岗位/角色/字典/参数只读管理面、可运行 demo、等价证据、登记。
**延后登记 TD-0005**：codegen（information_schema→模板→ZIP）、日志完整查询 UI、GSAP 可视化、全页面像素级 parity、写操作 CRUD 闭环。早上如实报告达标范围 vs 剩余债，不冒充全量完成。

## 交付物（缺一门禁红；骨架范式 .mjs＋node:test）
1. 取证快照（sha256/commit 进登记，验收后删）。
2. D09 内核 `data-scope.mjs`＋`scaffold-permission.mjs`（纯函数，零 IO），index.mjs 别名导出避撞 cool-admin 套。
3. Golden Master 夹具 `tests/scaffold-seed.mjs`（原始种子，仅超管有菜单）。
4. 等价测试 `data-scope.test.mjs`（12）＋`scaffold-permission.test.mjs`（9）：Golden Master＋plant-violation＋双跑＋纯性。
5. 可运行样例 `projects/admin-scaffold`（core/server/public/tests/README，零依赖）。
6. 内化登记 scaffold-master 条目（active/refactor，isolation 齐全）；TD-0004 偿还、TD-0005 新增；ADR-0004。
7. 映射方案＋表现契约＋案例沉淀；验收台产物重建。

## 验收口径
- 全量门禁绿（73 项＋本批新增测试）；D09 零框架 import、零 IO。
- Golden Master 锁种子三用户：admin 全权限/allScope/可见[1,2,3]；chensy deptIds[5]/可见[1,2]；wumin deptIds[6]/可见[3]。plant-violation 自证子树展开路径覆盖（破坏即红）；双跑逐字节一致。
- 可运行 demo：`node server.mjs` 启动，登录/菜单/数据范围过滤/越权 403 后端强制，进程稳定不崩溃。
- 精确 git add → commit `[card:S20]` → push → CI 核验。
- 教学义务：每步人话三件套＋轮末 teach-back；概念钉格＝数据范围判据（scope-as-criterion）、超管按 role_code。

## 过渡与退出
重实现成果（D09 新套＋demo）是长期资产，多套并存按配置装配；30 天保修是 owner 责任期非资产寿命；vendor 快照验收后删（Git 留痕）；status=active=在用，只有明确判定无价值下线才改 retired。