/** 验收台静态种子：真实文档正文与目录结构元数据（自包含，不读平台运行态）。 */
export const DOCUMENTS = [
  {
    "id": "platform/governance/J02_docs/README.md",
    "label": "治理文档入口",
    "group": "governance",
    "path": "platform/governance/J02_docs/README.md",
    "kind": "doc",
    "body": "# J02 文档与契约层\n\n- 目录：`governance/J02_docs/`\n- 六边形环位：开发期/治理（不参与运行时）\n- 放什么：文档体系、设计说明、ADR、操作指南\n- 不放什么：不被运行时依赖；不进入业务运行时依赖环。\n- 允许依赖：开发期可读任意域；生成物不手改。\n- 完成检查：运行时不依赖它；产物与检查可机器复跑；文档/规则可追溯唯一事实源。\n- 行业参考：文档归位、契约文档\n- 详则：`governance/J02_docs/工程治理域对标标准.md`（层表见 `governance/J02_docs/分层标准.md`）\n"
  },
  {
    "id": "platform/governance/J02_docs/目标态与全链条迁移规划.md",
    "label": "目标态与全链条迁移规划",
    "group": "governance",
    "path": "platform/governance/J02_docs/目标态与全链条迁移规划.md",
    "kind": "doc",
    "body": "# 目标态与全链条迁移规划（16 条决策综合）\n\n> 性质：全链条重构的唯一施工蓝图。把 2026-12-24 用户拍板的 16 条决策合成一个目标态，逐条写明对迁移后的影响，再综合迁移后的整体形态与执行顺序。\n> 口径：`准入定义.json`（封闭定义唯一事实源）、`资产版本清单.json`、`R-ADM-01`。\n\n## 一、目标态一句话\n\n仓库退化为**两个彼此独立的目录**：\n- `platform/` 只是**带版本的纯资产仓库**（消费侧三分桶 → 封闭种类 → 一能力一包），不运行、不装配、不构建、不是任何项目的必经关口；\n- 每个项目是**独立主体、完全自包含**（前端/后端/契约三目录 + 拷进来的资产 + 自带构建与启动），拷资产进来就能独立构建运行，脱离平台照样工作；\n- 工程治理域从「管住 15 系统 83 层与统一装配」退成「管住目录准入、资产准入、契约一致」的定义式轻量门禁。\n\n## 二、16 条目标态 → 迁移后的影响\n\n| # | 目标态 | 迁移后的直接影响 |\n|---|---|---|\n| 1 | 无头内核统一 TS | 源码区 `.ts` + `.d.ts`，`.mjs` 只在构建产物；Node 24 原生 `stripTypeScriptTypes` 零依赖编译 |\n| 2 | 项目前后端/契约恒定分离 | 项目不再有 `modules/{business,manage}`、`shared/`；三目录一眼可辨，按职责不按部署形态 |\n| 3 | 平台纯资产、项目独立主体 | `project.json.systems`、`R-ARCH-08`、`统一启动器` 自动发现、`装配配置文件`、`平台锁文件` 全部退出项目运行路径；项目可拷到任意目录独立运行 |\n| 4 | 构建归项目 | `build-all.mjs` 集中构建退为可选预设；每个项目自带 `package.json`/`build.mjs`，本地执行 |\n| 5 | 项目三目录、逻辑不共享（AHA） | 删 `shared/` 与 `modules/`；重复代码允许；`contracts/` 只放声明不放逻辑 |\n| 6 | 规范按「是什么」封闭准入定义 | 规则清单从事件枚举触发器改为封闭目录定义；定义数=目录数恒定；`准入定义.json` 是唯一事实源 |\n| 7 | 资产准入三条件 | 无版本/无契约面/不可退出的资产逐出资产区（联网 SDK、远程配置、注册上报、私有 API） |\n| 8 | 资产消费侧三分 | `platform/frontend|backend|public` 替代 15 系统横切；前端禁装后端资产，门禁强制 |\n| 9 | 拷源码分发（shadcn 式） | 资产拷进项目 `assets/` 留 `.provenance.json`；升级走显式同步，修复不自动传播 |\n| 10 | 设计资产竖切 | 一组件一文件夹（内核/契约/外观/测试），废 A02/A08/A10 跨 4 层 5 系统；仅带状态交互组件配无头内核 |\n| 11 | 全平台竖切三级封顶 | 桶→种类→能力包；新增种类须用户拍板；`catalog.json` 83 层退为包内结构或退役 |\n| 12 | 重构提速口径 | 结构门禁随改造同步改写，不冻结/不跳过/不放宽；迭代期只跑受影响测试，整卡才全量 |\n| 13 | 同仓 worktree 整片重组 | 迁移在同仓独立分支/worktree 整片搬运，不原地小改、不另建仓，保住 Git 历史 |\n| 14 | 壳能力底线全量统一 | 删 `requiredFeatures`/能力预检/降级协商机器；换布局=纯外观切换 |\n| 15 | 壳改称布局、6 种封闭形态 | `shells/` → `layouts/`（侧边栏/顶部导航/混合/工作台/双列导航/极简）；变体与主题不算新布局 |\n| 16 | 令牌三层 DTCG | L1 基础刻度（只被引用）+ L2 语义角色（页面组件唯一可用）+ L3 组件令牌（写包内）；颜色三层、间距排版两层 |\n\n## 三、迁移后的综合形态\n\n```\nkaiwu/\n├── platform/                          # 纯资产库：不运行、不装配、不是关口\n│   ├── frontend/                      # 桶 → 种类（components/tokens/themes/layouts/bindings/icons）→ 能力包\n│   │   └── <能力包>/                   # 一能力一包：内核(.ts) + 契约(.d.ts) + 外观 + 测试 + version\n│   ├── backend/adapters/<能力包>/\n│   ├── public/{contracts,build-presets,test-suites}/\n│   └── governance/                    # 工程治理域（不入资产桶）：定义式准入规则与轻量门禁\n├── projects/<id>/                     # 或任意目录：独立主体、完全自包含\n│   ├── frontend/  backend/  contracts/\n│   ├── assets/<能力包>/ + .provenance.json\n│   ├── package.json  build.mjs  server.mjs  check.mjs  tests/\n└── 无 统一启动器 / 装配配置文件 / 平台锁文件 / build-all.mjs 作为项目必经关口\n```\n\n运行方式：`cd <项目目录> && node build.mjs && node server.mjs && node check.mjs`。多项目各跑各的，零互相影响；项目级检查秒级，不触发平台全量门禁。\n\n## 四、全链条执行顺序（按依赖，不零敲碎打）\n\n1. **目标态定义与封闭准入**（已完成）：`准入定义.json`、`资产版本清单.json`、`检查准入定义.mjs`、`R-ADM-01`。\n2. **平台资产库重建**：`platform/` 下 15 系统 83 层真实能力按三分桶竖切重组成能力包，内核 TS 化，补版本清单、契约面与卸载测试；与 S82/S83 汇合。\n3. **存量项目批量迁移**：7 个项目全部迁成三目录自包含，拷资产留凭证，自带构建/启动/轻量门禁；`storefront` 已完成样板。\n4. **旧关口退役与门禁改写**：`统一启动器`、`装配配置文件`、`平台锁文件`、`build-all.mjs`、`catalog.json`、`R-ARCH-08`、`检查系统装配`、`检查目录结构`、`检查依赖图` 按第 12 条同步改写或退役；验收台与发布链路改为按项目独立发布。\n5. **全链条终验**：7 项目独立启动 + 各自 check/测试 + 资产凭证核验 + 定义式门禁自检 + CI 干净检出。\n\n## 五、已识别风险与解法\n\n| 风险 | 解法 |\n|---|---|\n| S82/S83 在主树并行建设资产桶，双树漂移 | 本轮在 worktree 整片重组，汇合时按 `资产版本清单.json` 与 `.provenance.json` 显式同步 |\n| 15 系统 83 层与 59 门禁 154 规则不能一夜清零 | 按第 12 条同步改写不冻结，每迁完一批项目即改写该批涉及的旧门禁，旧资产桶逐批清空 |\n| TS 迁移担心引入新工具 | Node 24 `stripTypeScriptTypes` 已在样板验证，零外部依赖 |\n| 项目脱离平台后鉴权/持久化/权限需自带 | 拷源码资产（backend adapters / public contracts）提供，逻辑重复是 AHA 允许的代价 |\n"
  },
  {
    "id": "platform/governance/J02_docs/认知地图.md",
    "label": "认知地图",
    "group": "governance",
    "path": "platform/governance/J02_docs/认知地图.md",
    "kind": "doc",
    "body": "# 认知地图（学习导读）\n\n> 给零基础、靠 AI 开发的人：本文只解决\"怎么看懂层、怎么找到该改的地方\"。\n> 层表与规则的唯一事实源是 `分层标准.md`（10 个层码环位组、83 个层组件）；本文**不重复层表、不维护第二份清单**。\n\n## 三张图\n\n| 地图 | 回答什么 | 怎么用 |\n|---|---|---|\n| 第一张 · 运行时分层 | 代码放哪层、改哪层 | 路径 = `<域目录>/<层目录>/`（如 `contracts/D08_port/`），层码 A01–J09 即目录前缀 |\n| 第二张 · 生命周期 | 现在该干什么 | 立项→需求→设计→开发→测试→发布→运行→维护→退役，每步过质量门；维护会不断回到开发，是个环 |\n| 第三张 · 计算机纵深 | 为什么是这样 | 硬件→操作系统→网络→运行时→语言→框架→应用→业务；慢/卡先往底层追 |\n\n### 三张图各治什么（例：打开页面转圈几秒）\n\n| 图 | 治什么 | 这个例子里它回答 | 不负责 |\n|---|---|---|---|\n| 第一张 空间 | 在哪儿改 | 嫌疑层：`design-system/A08_rendering`、`A06_data_access`、`integration/B02_cdn`、`data`（E 码层·查询）、`ai-platform/G03_model_gateway` | 不解释为什么慢 |\n| 第二张 时间 | 现在该干什么 | 处于运行/维护期：先看 `cross-cutting/H01_observability` 监控，确认是否发布后变慢、要不要回滚，而不是立刻改代码 | 不告诉你改哪个文件 |\n| 第三张 因果 | 为什么会这样 | 硬件（磁盘随机读比内存慢，无索引全表扫）→ 网络（DNS+TLS+RTT，没上 CDN）→ 运行时（浏览器主线程单线程，长任务卡渲染）→ 业务（首屏一次拉太多） | 不替你选文件、定流程 |\n\n用法：**定位类回复固定按三图输出**——第一张在哪层 / 第二张什么阶段 / 第三张根因（规则见 `governance/J09_control_plane/加载协议.md` §五）。\n\n## 依赖方向口诀（细则见 `分层标准.md` §四）\n\n```\nA–B（界面/契约）→ C（应用）→ D（内核）\nE–G（数据/基础设施/AI）依赖 contracts/D08_port 实现端口\nH（横切）任何层可用；I–J（交付/治理）开发期，不参与运行时依赖\nA–J 为逻辑层码环位；物理目录按 15 个系统归位（见 software-catalog/catalog.json）\n```\n\n靠外只能依赖靠内；内层只通过端口认识外层。编号是阅读/主链路顺序 + 排列索引，**不是严格依赖序**；并列层没有先后。\n\n## 现象 → 先找哪层\n\n| 现象 | 先看哪层 |\n|---|---|\n| 字大了/样式乱、按钮长相 | `design-system/A10_design_system`、`app-shell/A01_view` |\n| 点击/表单/页面跳转 | `design-system/A02_interaction`、`A03_state`、`A04_use_case` |\n| 业务规则算错、流程不对 | `D_domain`（D01–D09）、`C_application`（C01–C04） |\n| 数据读写出错、换库/换模型 | `E_data`、`F_infrastructure`、`G_ai` |\n| 接口、网关、鉴权、消息、通知 | `integration/B05_api_gateway`、`B07_contract`、`iam/F04_auth`、`F06_notification` |\n| 日志监控、配置、安全、开关 | `H_cross_cutting`（H01–H08） |\n| 页面卡、慢 | 先看监控/瓶颈，再按层定位（渲染/查询/网络/外部） |\n| 门禁红灯、检查不过 | `quality/I03_test`、`governance/J03_rules` |\n\n## 学习法（AI 在开发中帮你长认知）\n\n你说现象 → AI 按图定位到层、进目录改 → 改完告诉你\"这是哪一层、为什么\" → 你记一格\"现象→层\"。每改一次钉牢一格，慢慢你自己就能说出\"这像是数据层或领域层的问题\"。\n\n行业依据与适配：AI 教育里的**脚手架与渐隐（scaffolding & fading）**、**最近发展区（ZPD，Vygotsky）**、**认知学徒制（cognitive apprenticeship）**，以及观察学习（vicarious learning）；AI 编程里的 **learning-oriented pair programming / learning-driven development**。**但你的角色不是动手写代码**：你不用敲代码、不用实现、不用做技术决定——动手永远是 AI 的事。你要长的是\"看懂结构、判断对错、指挥与验收\"的系统心智模型。所以这里的\"渐隐\"撤掉的只是 AI 解释的脚手架：从细讲到底、由你复述或指出疑问，让你越来越能自己预判\"这像哪层、为什么会这样\"；**不是把操作交给你**。\n\n### 说人话三件套与 teach-back（方法唯一源；义务与汇报契约见 governance-role §九）\n\n- **说人话三件套**（每步汇报必给）：①一句人话结论——发生了什么、为什么，不用术语堆砌；②一个你能对照判断的点——看什么算对、看什么算错（对照验收台/门禁读数/线上现象）；③一个概念钉格——这像哪层、对应哪个行业词，往上面的\"现象→层\"表里钉一格。\n- **chunk-and-check**：信息切小块、每块查一次理解，不攒到交付最后才讲。\n- **teach-back**：每轮末邀请你用自己的话说一句或指出疑问；这是检查 AI 讲没讲清，不是考你；你复述偏了＝AI 换一种讲法再讲。\n- **渐隐计数**：同一概念细讲过两次且你复述对过→下次只给一句提示不再展开；计数与复述记录进复盘末段第④行。撤的是解释脚手架，不撤动手与验证义务。\n- 行业出处（2026-12-21 核）：认知学徒制\"把思考外显\"（Collins/Brown/Newman）https://www.isls.org/wp-content/uploads/pdfs/cognitive-apprenticeship.pdf ；新手看完整范例更有效的**工作样例效应**（Sweller 认知负荷理论）https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-what-every-teacher-should-know-about-cognitive-load-theory-ashman-sweller.pdf ；teach-back/chunk-and-check（AHRQ）https://www.ahrq.gov/sites/default/files/wysiwyg/professionals/quality-patient-safety/quality-resources/tools/literacy-toolkit/healthlittoolkit2_tool5.pdf ；解释要服务于**校准信任/恰当依赖**而非抬高盲从 https://academic.oup.com/jamia/advance-article/doi/10.1093/jamia/ocag082/8694719 。注意：**渐进式披露**是界面/上下文设计术语（先给最重要、其余按需展开，NN/g https://www.nngroup.com/articles/progressive-disclosure/ ），不等于\"逐步把你教会\"，两者不混用。\n\n## 分支说明\n\n- 项目规模差异 → 规模档；平台差异 → 平台档（都在 `分层标准.md`）。\n- 行业专属层（嵌入式、音视频、游戏、金融、区块链…）→ 按\"行业分支层\"登记，不占主干。\n"
  },
  {
    "id": "platform/governance/J02_docs/活文档地图.md",
    "label": "活文档地图",
    "group": "governance",
    "path": "platform/governance/J02_docs/活文档地图.md",
    "kind": "doc",
    "body": "# 活文档地图\n\n> 口径正本（承载 id：`live-docs.map`，登记在 `governance/J02_docs/承载点登记.json`）。用途：先分清一篇文档属于哪种形态，再按对应规则产出与守门。\n> 行业依据：Docs-as-Code 同变更改文档、Spec-Driven Development 规格先于实现、Diátaxis 按用途分型、ISO/IEC/IEEE 29148 需求追溯、ADR、contract-first（OpenAPI）。落到本仓的映射与取舍见 `governance/J02_docs/adr/ADR-0042-活文档机制与生成门禁.md`。\n\n## 零、全仓文档四形态总账（先看这篇属于哪一形态）\n\n| 形态 | 回答什么问题 | 住哪 | 怎么产生与保鲜 |\n|---|---|---|---|\n| 规范正本 | 规则、口径、决策是什么 | `governance/J02_docs/`（不含层内结构、adr）、`governance/J03_rules/规则清单.md`、`governance/J01_product/`、`governance/J04_skills/流程/`、`governance/J04_skills/技能/` | 手写在登记表列出的 owner 文件里；改动走归口回执；ADR 成文不改写，只被新 ADR 取代 |\n| 生成投影 | 从源头自动算出来的读本 | 83 层 README、`governance/J02_docs/层内结构/`、根 `package.json`、验收台文档树与生成视图、各项目 `docs/generated/` | 只由生成器产出并带生成头，禁止手改；`--check` 与字节一致门禁守漂移 |\n| 项目活文档 | 某个项目这一轮定下了什么 | `projects/<id>/docs/`；底座线住 `governance/J01_product/需求规格.md` | 随下面四个时点增量生长；`检查活文档.mjs` 守业务项目那一半 |\n| 流程与技能 | 每轮按什么步骤、怎么做 | `governance/J04_skills/`（流程卡、技能说明、执行卡、模板） | 手写；每轮复盘回写；旧执行卡清掉、历史留 Git |\n\n门禁统计的 269 篇受管 Markdown 都能落进上面四格；**四个时点的链路只作用于「项目活文档」这一格**，规范正本与生成投影各有自己的保鲜方式，不按每轮改一节。逐篇索引以验收台「文档树」为准（自动收录全部受管 Markdown），本页不重复抄录。\n\n## 一、项目活文档的四个时点（先问「现在处在哪一步」）\n\n| 时点 | 业务项目这一轮要落的 | 底座这一轮要落的 |\n|---|---|---|\n| ① 立项（项目第 1 轮） | 一页纸、需求清单（第一批条目）、接口契约、本项目活文档地图 | 产品一页纸改版；新能力先在需求规格立 `RB-xx` 条目再开执行卡 |\n| ② 规格先行（动手前） | 需求条目展开：验收现象＋接口契约＋字段，写死再过代码 | 层内结构标准数据、端口契约、规则清单先改 |\n| ③ 每次改动（收尾） | 同一改动里同步受影响的活文档；重跑生成器刷新 `docs/generated/` | 重生成层卡、层内结构、imports-map、验收台；跑统一门禁；回来更新需求规格对应行状态 |\n| ④ 上线或交付前 | 部署运行手册、安全与运维说明、验收记录 | 部署清单、流水线、发布后验证 |\n\n## 二、底座侧落点（框架仓的文档形态）\n\n| 文档 | 形态 | 住哪 | 产出方式 | 改什么会触发它 | 谁守门 |\n|---|---|---|---|---|---|\n| 产品一页纸（底本需求锚） | 规范正本 | `governance/J01_product/产品一页纸.md` | 手写 | 问题、用户、范围、验收现象变 | `governance/J03_rules/门禁/检查承载点.mjs` |\n| 需求规格（能力需求清单） | 项目活文档·底座线 | `governance/J01_product/需求规格.md` | 手写 | 新能力先立条目；执行卡收尾改状态 | 复盘第五问、承载点登记 |\n| 能力条目（本卡规格＋验收口径） | 流程与技能 | `governance/J04_skills/流程/执行卡/` | 手写 | 新增能力、改口径 | `quality/J06_scripts/脚本/检查PR回执.mjs` |\n| 架构与层说明 | 规范正本＋生成投影 | `governance/J02_docs/分层标准.md`、`governance/J02_docs/层内结构/data/`、83 层 README | 手写＋生成 | 加层、改层规则或环位 | `governance/J03_rules/门禁/检查层表口径.mjs`、`governance/J03_rules/门禁/检查层内标准.mjs` |\n| 导出面参考（层别名） | 生成投影 | 根 `package.json` | 生成（imports-map） | 改层公开面 `src/index.mjs` | `governance/J03_rules/门禁/检查依赖方向.mjs`、`governance/J03_rules/门禁/检查项目.mjs` |\n| 端口与资源契约 | 规范正本 | `contracts/D08_port/contracts/`、`contracts/B07_contract/contracts/resource.md` | 手写 | 改端口、改资源契约 | 契约测试（层内 tests） |\n| 决策记录（ADR） | 规范正本 | `governance/J02_docs/adr/`（含 README 索引） | 手写 | 选型、权衡、方向变化 | `quality/J06_scripts/脚本/检查内化与教学.mjs` |\n| 规则与门禁清单 | 规范正本 | `governance/J03_rules/规则清单.md`、`governance/J03_rules/门禁/` | 手写＋脚本 | 新增或退役规则 | `governance/J03_rules/门禁/检查规则追溯.mjs` |\n| 部署与发布说明 | 规范正本 | `delivery/I05_deploy/部署清单.yaml`、`governance/J02_docs/密钥与运行态.md` | 手写＋清单 | 改部署、端口、发布链路 | `governance/J03_rules/门禁/检查部署清单.mjs`、`governance/J03_rules/门禁/检查流水线.mjs` |\n| 上手导航 | 规范正本 | 根 `README.md`、`governance/J09_control_plane/加载协议.md`、`governance/J02_docs/认知地图.md` | 手写 | 入口、加载顺序、流程变化 | `governance/J03_rules/门禁/检查文档.mjs`、`governance/J03_rules/门禁/检查承载点.mjs` |\n| 活文档地图（本页） | 规范正本 | `governance/J02_docs/活文档地图.md` | 手写 | 形态、活文档增删与触发条件变化 | `governance/J03_rules/门禁/检查活文档.mjs` |\n\n## 三、业务项目行（`projects/<id>/` 内）\n\n| 活文档 | 位置（项目内） | 产出方式 | 改什么会触发它 | 谁守门 |\n|---|---|---|---|---|\n| 一页纸 | `docs/一页纸.md` | 手写（首轮按模板建） | 范围、非目标、验收现象变 | `governance/J03_rules/门禁/检查活文档.mjs` |\n| 需求清单 | `docs/需求清单.md` | 手写（一条一编号，含验收现象与状态） | 新增、变更、完成一条需求 | 同上 |\n| 接口契约 | `docs/contracts/*.openapi.json` | 手写（规格先行，按模板） | 新增或修改动作、入参、字段 | 同上（契约与 `server.mjs` 动作一致） |\n| 接口参考 | `docs/generated/接口参考.md` | 生成（live-docs） | 契约变化 | 同上（生成物一致） |\n| 数据字典 | `docs/generated/数据字典.md` | 生成（live-docs） | 契约 `components.schemas` 变化 | 同上 |\n| 测试用例 | `tests/` | 手写（验收现象转成可跑用例） | 每条需求完成前 | 统一入口的 `node --test` 步骤 |\n| 部署运行手册 | `docs/runbook.md` | 手写（里程碑轮补实） | 部署方式、环境变量、密钥位变 | 上线前人工过目 |\n| 安全与运维说明 | `docs/安全与运维.md` | 手写（按需补） | 权限面、敏感数据、监控与备份变化 | 上线前人工过目 |\n\n存量过渡：当前只有 storefront 已建 `docs/`（试点）；其余 5 个演示项目没有 `docs/`，不进门禁，第一次改到该项目时按第一节补齐。\n\n## 四、模板（第 1 轮初始化就用）\n\n- `governance/J04_skills/流程/模板/活文档/一页纸模板.md`\n- `governance/J04_skills/流程/模板/活文档/需求清单模板.md`\n- `governance/J04_skills/流程/模板/活文档/接口契约模板.openapi.json`\n- `governance/J04_skills/流程/模板/活文档/部署运行手册模板.md`\n\n## 五、使用规矩\n\n1. 动手前先按第零节定形态，再查第二节与第三节的「改什么会触发它」列；命中几份同步几份，和代码放在同一轮改动。\n2. 当轮来不及同步的，写进 `governance/J02_docs/技术债台账.json` 并写明利息与到期，不许静默欠账。\n3. 新建项目从第 1 轮起建齐 `docs/` 骨架；存量项目在第一次改到它时补齐；已带 `docs/` 的项目由 `检查活文档.mjs` 强制校验。\n4. 业务项目只放上面八类文档；出现新类型先并入最接近的一类，确实没有归属才回写本表并登记。"
  },
  {
    "id": "platform/governance/J02_docs/密钥与运行态.md",
    "label": "密钥与运行态",
    "group": "governance",
    "path": "platform/governance/J02_docs/密钥与运行态.md",
    "kind": "doc",
    "body": "# 密钥与运行态 · 口径（唯一事实源）\n\n> 本文只回答两件事：**密钥放哪、谁能读**；**`.local` 是什么、受什么约束**。\n> 部署形态在 `delivery/I05_deploy/部署清单.yaml`，流水线在 `delivery/I08_pipeline/deploy.workflow.yml`，两边都引本文与同一份密钥位清单，不各写一套。\n\n## 一、密钥值只存三处\n\n| 存放处 | 放什么 | 谁能读到 | 什么时候用 |\n|---|---|---|---|\n| GitHub 仓库 Secrets | 发布用 Key（`RTH_API_KEY`） | 只有 Actions 运行时；仓库成员看不到值 | 每次 push 自动发布 |\n| 本机 `.local/env.local`（600、git 忽略） | 同一把 Key + 站点名/URL | 只有这台机器的当前用户 | 应急补发（`LOCAL_PUBLISH=1`）、对账 |\n| 发布平台后台 | 站点访问密码 | 只有平台账号持有者 | 站点鉴权（未认证返回 401） |\n\n仓库里**只存密钥位清单**，不存值：名字、去向、用途写在 `delivery/I05_deploy/部署清单.yaml` 的 `secrets:` 段。\n\n## 二、谁能读，谁不能\n\n- 验收台（静态产物、公开站点）**只读清单，不读值**：显示\"名字 / 去向 / 是否已配 / 时间\"，永不显示值，也不显示值的任何片段。\n- 门禁 `检查密钥.mjs` 只看形状（UUID、`LTAI`/`AKIA`、`RTH_API_KEY=` 实值），命中即红，不认白名单——因为\"先提交再删\"已经等于泄漏。\n- 任何文档、截图、issue、聊天记录都不得出现值的片段；要说明\"配好了\"，只说\"已配\"。\n\n## 三、换 Key 的固定动作\n\n1. 平台后台生成新 Key；\n2. 用 API 写入 GitHub 仓库 Secrets（不要求成员登后台）；\n3. 更新本机 `.local/env.local`（600）；\n4. 跑一次 `检查全部 --quiet --fix --status`，确认密钥位显示\"已配\"，再 push 一次让 CI 用新 Key 发布；\n5. 旧 Key 在平台作废。\n\n顺序不能倒：先作废旧的再配新的，会有一段时间发不出去。\n\n## 四、运行态区 `.local/`\n\n- 定位：仓库根的**运行态区**，不是任何一层，不进层表、不上验收台目录树。\n- 允许放：`env.local`（密钥）、`publish.json`（发布记录）、`publish.log`（发布日志）。\n- 硬约束：gitignore；目录 600；不进产物、不进构建指纹；不进文档正文。\n- 为什么单独划出来：这些东西\"只属于这台机器、且每次都会变\"。放进任何一层都会污染那一层的\"可复现\"判定，也会让别人的克隆看起来\"有脏东西\"。\n\n## 五、状态怎么算\"已配\"\n\n- 本机：`.local/env.local` 里存在该键 → 已配，时间取文件的最后修改时间。\n- CI：工作流把 `secrets.<name>` 注入成同名环境变量，存在 → 已配，时间显示\"CI 运行时\"（CI 侧不落时间戳，避免每次构建都变）。\n- 两边都不在 → 未配。验收台上\"未配\"是红，不是灰：它意味着下一次发布一定会失败。\n"
  },
  {
    "id": "platform/governance/J02_docs/准入定义.json",
    "label": "准入定义",
    "group": "admission",
    "path": "platform/governance/J02_docs/准入定义.json",
    "kind": "doc",
    "body": "{\n  \"schema\": \"kaiwu.admission-definition/1\",\n  \"note\": \"封闭准入定义唯一事实源：每条只写「是什么」的判定式，不枚举事件触发器；默认单路径，例外须用户明示，禁止灵活判断；定义式规则数=目录数，恒定。\",\n  \"form\": {\n    \"statement\": \"是什么\",\n    \"triggerEnumeration\": false,\n    \"singlePathDefault\": true,\n    \"exceptions\": \"须用户明示\",\n    \"flexibleJudgment\": false\n  },\n  \"invariants\": {\n    \"definitionCountEqualsDirectoryCount\": true,\n    \"directoryCount\": 6,\n    \"organizationLevels\": [\"bucket\", \"kind\", \"capabilityPackage\"],\n    \"verticalSliceFirst\": true,\n    \"layersAreInternalStructure\": true,\n    \"newKindRequiresUserDecision\": true\n  },\n  \"project\": {\n    \"topLevelDirs\": {\n      \"is\": \"项目顶层目录集合恒为 frontend/backend/contracts/assets/tests 五类；frontend、backend、contracts 三者恒在；shared 与 modules 不是合法项目目录；顶层文件集合恒为登记的入口文件。\",\n      \"allowed\": [\"frontend\", \"backend\", \"contracts\", \"assets\", \"tests\"],\n      \"required\": [\"frontend\", \"backend\", \"contracts\"],\n      \"forbidden\": [\"shared\", \"modules\"],\n      \"allowedEntryFiles\": [\"package.json\", \"project.json\", \"server.mjs\", \"check.mjs\", \"build.mjs\", \"README.md\", \".gitignore\"]\n    },\n    \"assetSideRule\": {\n      \"is\": \"项目消费侧由 project.json 的已登记字段唯一声明；frontend 项目的资产侧集合为 frontend|public，backend 项目的资产侧集合为 backend|public；frontend 项目装 backend 资产与 backend 项目装 frontend 资产均不是合法准入。\",\n      \"projectSideFields\": [\"assetSide\", \"consumerSide\", \"side\", \"assets.side\", \"assets.consumerSide\"],\n      \"allowedAssetSidesByProjectSide\": {\n        \"frontend\": [\"frontend\", \"public\"],\n        \"backend\": [\"backend\", \"public\"]\n      },\n      \"undeclaredSide\": {\n        \"policy\": \"side-set-only\",\n        \"is\": \"无 project.json 或未声明消费侧的项目，仅校验资产 side 属于封闭三分词表；跨侧判定以显式消费侧声明为前提，报告标注「消费侧未声明」。\"\n      }\n    }\n  },\n  \"platform\": {\n    \"bucketAliases\": {\n      \"common\": \"public\"\n    },\n    \"buckets\": {\n      \"frontend\": {\n        \"side\": \"frontend\",\n        \"is\": \"前端桶是消费侧为 frontend 的平台资产目录，直接子目录仅为已登记的前端种类词表。\",\n        \"kinds\": {\n          \"components\": {\n            \"zh\": \"组件\",\n            \"is\": \"组件种类是一组件一能力包，内核/契约/外观/测试是包内部结构。\"\n          },\n          \"tokens\": {\n            \"zh\": \"令牌\",\n            \"is\": \"令牌种类是设计令牌与几何契约一能力一包的目录。\"\n          },\n          \"themes\": {\n            \"zh\": \"主题\",\n            \"is\": \"主题种类是语义令牌填值一能力一包的目录。\"\n          },\n          \"shells\": {\n            \"zh\": \"壳\",\n            \"is\": \"壳种类是外壳契约与壳实现一能力一包的目录。\"\n          },\n          \"bindings\": {\n            \"zh\": \"绑定\",\n            \"is\": \"绑定种类是宿主渲染与水合薄绑定一能力一包的目录。\"\n          },\n          \"icons\": {\n            \"zh\": \"图标\",\n            \"is\": \"图标种类是 svg 图标库一能力一包的目录。\"\n          }\n        }\n      },\n      \"backend\": {\n        \"side\": \"backend\",\n        \"is\": \"后端桶是消费侧为 backend 的平台资产目录，直接子目录仅为已登记的后端种类词表。\",\n        \"kinds\": {\n          \"adapters\": {\n            \"zh\": \"适配器\",\n            \"is\": \"适配器种类是外部端口实现一能力一包的目录。\"\n          }\n        }\n      },\n      \"public\": {\n        \"side\": \"public\",\n        \"is\": \"公共桶是消费侧为 public 的平台资产目录，直接子目录仅为已登记的公共种类词表。\",\n        \"kinds\": {\n          \"contracts\": {\n            \"zh\": \"契约\",\n            \"is\": \"契约种类是技术中立端口与协议声明一能力一包的目录。\"\n          },\n          \"build-presets\": {\n            \"zh\": \"构建预设\",\n            \"is\": \"构建预设种类是构建与交付预设一能力一包的目录。\"\n          },\n          \"test-suites\": {\n            \"zh\": \"测试套件\",\n            \"is\": \"测试套件种类是可复用一致性契约测试一能力一包的目录。\"\n          }\n        }\n      }\n    },\n    \"capabilityPackage\": {\n      \"is\": \"能力包是消费侧桶→资产种类→能力包三级封顶的末端目录，一能力一包，层码只作包内部结构而非第四级组织目录；其结构由 version、source、contractSurface、removable 四项封闭声明组成。\",\n      \"descriptorFile\": \".capability.json\",\n      \"requiredFields\": [\"version\", \"source\", \"contractSurface\", \"removable\"],\n      \"version\": \"SemVer 版本字符串（X.Y.Z），与资产版本清单登记一致。\",\n      \"source\": \"能力包在平台桶内的唯一路径 platform/<bucket>/<kind>/<capability>。\",\n      \"contractSurface\": \"布尔，声明包公开面仅由契约面文件与契约测试组成。\",\n      \"removable\": \"布尔，声明该包已通过卸载测试并可从消费侧干净退出。\",\n      \"sourcePattern\": \"^platform/(frontend|backend|public|common)/[^/]+/[^/]+$\",\n      \"contractSurfacePatterns\": [\n        \"(^|/)(contract|contracts|manifest|schema|schemas)(/|$)\",\n        \"(contract|manifest|schema|index)\\\\.(json|mjs|js|yaml|yml)$\",\n        \"\\\\.test\\\\.(mjs|js)$\",\n        \"README\\\\.md$\"\n      ],\n      \"versionFileNames\": [\"VERSION\", \"VERSION.txt\", \"version.txt\", \"version.json\", \"package.json\"],\n      \"packageNamePattern\": \"^[A-Za-z0-9][A-Za-z0-9._-]*$\"\n    }\n  },\n  \"asset\": {\n    \"admission\": {\n      \"is\": \"平台资产准入是 versioned、contractSurface、removable 三条件同时为真的封闭判定；三条件未全真者不是合法资产，逐出资产区。\",\n      \"conditions\": {\n        \"versioned\": {\n          \"is\": \"凭证 version 为 SemVer，或按 asset+source 在资产版本清单唯一解析为 SemVer；unknown 且清单无命中即非版本化存在。\"\n        },\n        \"contractSurface\": {\n          \"is\": \"资产包公开面仅暴露契约面：包内存在契约面文件/契约测试证据，且凭证与版本清单的 contractSurface 声明均为 true。\"\n        },\n        \"removable\": {\n          \"is\": \"资产包可退出：凭证与版本清单的 removable 声明均为 true，且临时目录拷贝-删除卸载测试后不留残留。\"\n        }\n      },\n      \"allConditions\": [\"versioned\", \"contractSurface\", \"removable\"],\n      \"requiredProvenanceFields\": [\"asset\", \"version\", \"date\", \"source\", \"sha256\", \"side\"],\n      \"provenanceFile\": \".provenance.json\",\n      \"semverPattern\": \"^(0|[1-9]\\\\d*)\\\\.(0|[1-9]\\\\d*)\\\\.(0|[1-9]\\\\d*)(?:-[0-9A-Za-z.-]+)?(?:\\\\+[0-9A-Za-z.-]+)?$\",\n      \"sha256Pattern\": \"^[0-9a-f]{64}$\",\n      \"datePattern\": \"^\\\\d{4}-\\\\d{2}-\\\\d{2}$\",\n      \"unknownVersion\": \"unknown\",\n      \"provenanceFormat\": \"kaiwu-copy-asset/1\"\n    }\n  },\n  \"governance\": {\n    \"excluded\": {\n      \"is\": \"工程治理目录是平台建造与守门资产，不属于前端/后端/公共消费侧资产桶，不是能力包，不得入桶分发。\",\n      \"paths\": [\"platform/governance\", \"platform/quality\", \"platform/delivery\"]\n    }\n  },\n  \"definitions\": [\n    {\n      \"id\": \"D1.project-root\",\n      \"directory\": \"项目顶层目录\",\n      \"is\": \"项目顶层只允许登记的五类目录与入口文件，frontend/backend/contracts 恒在，shared/modules 恒禁。\",\n      \"source\": \"project.topLevelDirs\"\n    },\n    {\n      \"id\": \"D2.project-asset-pack\",\n      \"directory\": \"项目资产包目录（assets/<能力包>）\",\n      \"is\": \"项目资产包是带六字段出处凭证且同时满足准入三条件的能力包目录，其 side 必须在项目消费侧允许集合内。\",\n      \"source\": \"asset.admission+project.assetSideRule\"\n    },\n    {\n      \"id\": \"D3.platform-bucket\",\n      \"directory\": \"平台消费侧桶目录（platform/<bucket>）\",\n      \"is\": \"平台桶只存在 frontend/backend/public 三种消费侧，桶内直接子目录只收本桶已登记种类。\",\n      \"source\": \"platform.buckets\"\n    },\n    {\n      \"id\": \"D4.platform-kind\",\n      \"directory\": \"资产种类目录（platform/<bucket>/<kind>）\",\n      \"is\": \"资产种类是封闭查表词表，共前端六种/后端一种/公共三种，新增种类须用户明示拍板。\",\n      \"source\": \"platform.buckets.*.kinds\"\n    },\n    {\n      \"id\": \"D5.capability-package\",\n      \"directory\": \"能力包目录（platform/<bucket>/<kind>/<capability>）\",\n      \"is\": \"能力包是三级封顶末端的一能力一包目录，结构由 version/source/contractSurface/removable 四项声明组成，层只作包内部结构。\",\n      \"source\": \"platform.capabilityPackage\"\n    },\n    {\n      \"id\": \"D6.governance-excluded\",\n      \"directory\": \"工程治理目录（platform/governance 等）\",\n      \"is\": \"工程治理目录在消费侧资产桶之外，不是资产桶也不是能力包。\",\n      \"source\": \"governance.excluded\"\n    }\n  ]\n}\n"
  },
  {
    "id": "README.md",
    "label": "仓库入口说明",
    "group": "root",
    "path": "README.md",
    "kind": "doc",
    "body": "# 开物（Kaiwu）· 分层重构仓\n\n**开物（Kaiwu）· 万能开发脚手架**：按 15 个产品级系统组织的可复用平台能力库（`platform/`，83 个层组件）＋使用平台能力开发的独立项目（`projects/`，含产品、示例演示、验收台）。项目在 `project.json` 中声明自己选用的系统与外观；根 `装配配置文件` 与 `统一启动器` 负责本仓开发/交付时的统一装配，不改变项目归属。零依赖纯 ESM（Node 22+）。\n\n本仓是独立顶层仓库 `/Users/mac/Desktop/kaiwu`，不依赖旧外层 `headless-shell`；默认开发端口为 `5180`（避开旧 foundation 的 5173），上下文与加载顺序见根 `AGENTS.md`。\n\n## 怎么启动（最常用）\n\n```bash\nnode 统一启动器              # 开发入口：一个服务自动发现 projects/ 全部项目 → http://localhost:5180（页面右下角项目切换；监听 0.0.0.0，手机用启动时打印的局域网地址）\nnode 统一启动器 open /console/  # 复用已运行的默认开发服务打开验收台；没有才启动默认 dev 服务（打开验收台.command 即走此入口）\nnode 统一启动器 list         # 文本版应用地图：7 个项目 / 模块 / 页面 / 统一入口 / 剖面\nnode 统一启动器 new <id> [标题]  # 生成最小可跑项目骨架并埋点（起项目黄金路径，见 RB-11）\nnode 统一启动器 cockpit      # 仅按 装配配置文件 的 apps.cockpit 剖面起（驾驶舱 + 商城前台），用于单独调试/交付\nnode 统一启动器 lab          # 仅挂驾驶舱 business 分区（内部台剖面）\nnode 统一启动器 demo         # 仅挂三个独立界面示例（/admin-demo/、/admin-scaffold/、/cooladmin/）\nnode 统一启动器 console      # 仅挂验收台剖面（/console/），用于单独调试/交付；日常开发统一用默认 node 统一启动器，不另起单项目进程\nnode 统一启动器 build all    # 交付构建到 output/cockpit、output/lab、output/demo、output/console（进目录 node server.mjs 可独立运行）\n```\n\n首次启动会用种子数据初始化 `projects/<id>/data/*.json`（本地文件持久化，已 gitignore）。默认管理员账号 `admin` 无固定弱口令：首次启动生成一次性随机口令（只在启动日志输出），首次登录强制改密。改主题/数据/剖面只改根 `装配配置文件`，不用动业务代码；`backends.data` 可在 `file`（默认 JSON 文件）与 `sqlite`（node:sqlite 文件库）间切换，业务项目零改动（实证见 `projects/storefront/tests/backend-switch.test.mjs`）。\n\n## 应用地图\n\n全部独立项目都在 `projects/`（一项目一目录，各自按需选用平台系统并按需声明）；本仓开发期由 `node 统一启动器` 统一发现并按 `/<id>/` 前缀同源托管，方便单地址联调与项目切换——这是开发工具行为，不代表项目归属平台。\n\n| 项目 | 访问地址 | 运行形态（项目自选） | 说明 |\n|---|---|---|---|\n| 驾驶舱 `projects/cockpit` | `http://localhost:5180/cockpit` | host（选用通用宿主壳） | business：设计资产（7 页）/ 项目台账（5 页）/ 帮助（4 页）；manage：系统管理＋服务与适配器；21 页 |\n| 商城前台 `projects/storefront` | `http://localhost:5180/storefront` | host（选用通用宿主壳） | business：商品目录、订单列表（增删改、状态流转、筛选、权限） |\n| 业务装配套 `projects/crud-kit` | `http://localhost:5180/crud-kit/` | host（选用通用宿主壳） | 契约驱动业务装配套：CRUD/权限/系统域/业务闭环/数据运营/AI/多语言/模块组合 |\n| 管理后台演示 `projects/admin-demo` | `http://localhost:5180/admin-demo/` | standalone（自带登录与界面） | 权限内核演示：admin / manager / viewer 看不同菜单与按钮 |\n| Scaffold 管理后台 `projects/admin-scaffold` | `http://localhost:5180/admin-scaffold/` | standalone（自带登录与界面） | scaffold-master 全量内化：权限/数据范围/CRUD/日志/代码生成/GSAP 可视化 |\n| CoolAdmin 内化版 `projects/cooladmin` | `http://localhost:5180/cooladmin/` | standalone（自带登录与界面） | cool-admin 像素级界面内化 + D09 权限内核 |\n| 验收台 `projects/console` | `http://localhost:5180/console/` | standalone（派生站点） | 工程验收唯一入口；派生站点只有这一个，导航模块声明在 `projects/console/modules/derived/*/module.json`，由平台生成器构建到 `projects/console/out/`（统一壳 + 各模块独立侧栏树 + 同源分片；目录树只做结构映射、文档树拥有 Markdown 正文）。开发期由统一开发服务托管（`node 统一启动器` 全部项目可切换；`打开验收台.command` 走 `统一启动器 open /console/`，已有服务则复用、不另起进程）；线上按静态站点独立发布 `projects/console/out/` |\n\n- **host 运行形态（项目选用 `host` 系统）**：项目在 `project.json` 选择 `runtime: host`（缺省）并在 `systems` 中包含 `host`；由 `host` 系统提供通用宿主内核——统一登录（首次启动输出一次性随机口令，首登强制改密）、C05 五区外壳 SSR、`/api/<项目>/<动作>` 同源 JSON、权限与审计上下文。\n- **standalone 运行形态（项目自带界面与入口）**：同样使用标准目录（`project.json`/`modules`/`pages`/`server.mjs`/`assets`/`tests`），但自带客户端界面与原登录页；`project.json` 写 `runtime:\"standalone\"`、`entry:\"/<id>/\"`。本仓开发工具仍按 `/<id>/` 前缀托管便于联调，项目不因此属于平台。\n- **能力选用**：项目是主体，平台 15 个系统是可选能力库；只声明实际选用或使用的系统（`runtime: host` ⇒ `host`；页面用 `平台系统门面/app-shell` ⇒ `app-shell`；用到其他系统按引用声明）。8 个 runtime+production 系统经 `平台系统门面/<system>` 系统门面引用（按层命名空间），实验性系统仍用 `#层码` 且须在 `project.json.experimentalAcknowledgements` 写明确认；新项目可用黄金路径配方 `--recipe admin-crud|storefront|landing-site` 起步（ADR-0048）。\n- **交付剖面**：`装配配置文件` 的 `apps` 是本仓交付聚合配置——`cockpit` = cockpit + storefront；`lab` = cockpit 仅 business；`demo` = 三个独立界面示例；`console` = 验收台。\n\n## 仓库结构\n\n```\nkaiwu/\n├── AGENTS.md                # 独立仓上下文入口与旧仓边界（固定加载顺序）\n├── 统一启动器                 # 唯一运行/构建入口（dev / list / <剖面> / build）\n├── 装配配置文件         # 唯一装配开关：design.theme / backends / deploy / dev / apps 剖面\n├── package.json             # 根公开面 imports（#层码 正门 + 平台系统门面/<system> 系统门面 + #shell-config；由 imports-map 生成）\n├── platform/                # 可复用平台能力库：15 个 System / 83 个 Component（不写死任何项目名）\n│   ├── design-system/       # 设计系统：A02 交互 / A08 渲染 / A10 设计系统与外壳\n│   ├── app-shell/           # 外壳与导航：A01 视图\n│   ├── client-runtime/      # 端侧运行时：A03–A07、A09\n│   ├── iam/                 # 身份与权限：D09、F04\n│   ├── contracts/           # 契约与协议：B07、D08\n│   ├── resource-engine/     # 资源引擎：C01/C02、D01–D07、I02\n│   ├── data/                # 数据与持久化：E01–E09（E04 含本地 JSON 文件仓）\n│   ├── integration/         # 接入与集成：B01–B06、F01–F03/F05/F06\n│   ├── host/                # 宿主与运行时：C03/C04、C05 组合根、F07、I06\n│   ├── delivery/            # 交付与发布：I01/I04/I05/I07/I08/I09\n│   ├── cross-cutting/       # 运行支撑：H01–H08\n│   ├── quality/             # 质量与测试：I03、J06、J07\n│   ├── governance/          # 治理与知识：J01–J05、J08、J09（J05 内含黄金路径配方 recipes/）\n│   ├── developer-portal/    # 开发者门户：J10（验收台层口径；界面由 projects/console 承载）\n│   ├── ai-platform/         # AI 能力：G01–G09\n│   └── AGENTS.md            # 平台结构索引（顶层 15 系统 + 层表/门禁说明）\n├── projects/                # 使用平台能力开发的独立项目区：一项目一目录，互不复制平台代码（data/ 与 output/ 不进 Git）\n│   ├── cockpit/             # 驾驶舱（host：modules/{business,manage}/<模块>/pages/<页>/{page.json,view.mjs}）\n│   ├── storefront/          # 商城前台（host）\n│   ├── crud-kit/            # 业务装配套（host）\n│   ├── admin-demo/          # 管理后台演示（standalone：assets + server.mjs handler + 功能页声明）\n│   ├── admin-scaffold/      # Scaffold 管理后台（standalone）\n│   ├── cooladmin/           # CoolAdmin 内化版（standalone）\n│   └── console/             # 验收台（standalone 派生项目；声明导航片，本地 out/ 由平台生成器产出）\n├── output/                  # 交付构建产物（gitignore）\n└── .local/                  # 本机运行态（账号审计/密钥，gitignore）\n```\n\n项目内部约定（`project.json`、`runtime: host|standalone`、`modules/{business,manage}`、`pages`、`server.mjs`、`assets`、`tests/`、引用边界）见 `platform/governance/J02_docs/分层标准.md` §五·二 与 `platform/governance/J02_docs/adr/ADR-0012-统一装配与项目层规范.md`、`platform/governance/J02_docs/adr/ADR-0013-全部可运行资产收编projects标准项目.md`、`platform/governance/J02_docs/adr/ADR-0047-项目为主体与地基能力选用口径.md`；各项目的端到端测试在各自 `projects/<id>/tests`；7 个项目＝admin-demo、admin-scaffold、cockpit、console、cooladmin、crud-kit、storefront。设计/治理口径见 `platform/governance/J02_docs/分层标准.md`、`platform/governance/J03_rules/规则清单.md`、`platform/AGENTS.md`。\n\n## 增项目 / 改页面\n\n**新项目起步（推荐，一条命令）**：\n\n```bash\nnode platform/quality/J06_scripts/脚本/新建项目.mjs --id demo-shop --title \"示例小店\"\n# 默认生成 runtime:host 的项目，systems 自动含 app-shell（外壳）与 host（通用宿主）；其余系统按实际引用再加；目录已存在时拒绝覆盖\nnode platform/quality/J06_scripts/脚本/新建项目.mjs --id demo-admin --title \"示例后台\" --recipe admin-crud\n# 按黄金路径配方起步：必选 app-shell+host，--systems 只能追加该配方的可选系统（如 data）；project.json 记录 recipe\n```\n\n生成的 `projects/<id>/` 已含 `project.json`（`runtime: host`、`systems` 必填并含 `app-shell`/`host`，R-ARCH-08）、`docs/{一页纸,需求清单}.md`、`docs/contracts/<id>.openapi.json`、`modules/business/main/pages/home/`、`server.mjs`、`tests/<id>.test.mjs`。生成后直接改文档与页面；`node 统一启动器` 会自动发现并托管，交付剖面仍手动挂进 `装配配置文件` 的 `apps`。`--help` 可看全部参数（`--description/--order/--icon/--root/--systems/--recipe`）。\n\n**手工增改（在已有项目里加页面，或 standalone 项目）**：\n\n1. 在 `projects/<id>/modules/business` 或 `modules/manage` 下建模块（`module.json`）与页面（`pages/<页>/page.json` + `view.mjs`，从 `平台系统门面/app-shell` 取 `view.h` 返回 VNode）。\n2. 写 `server.mjs`（host：`seed` + `actions`，动作内用 `ctx.require('write', 分区)` 守权，数据用 `ctx.db`；standalone：导出 `handler(req,res,ctx)` 并把自带界面放 `assets/`，在 `project.json` 写 `\"runtime\":\"standalone\",\"entry\":\"/<id>/\"`）；写 `tests/*.test.mjs`。\n3. 项目用到的每个 System 都要写进 `project.json.systems`（`平台系统门面/<system>` 或实验性系统的 `#层码` 引用都算；`runtime: host` 还必须声明 `host`）；预留未用的必须写 `systemReservations` 理由、选用实验性系统必须写 `experimentalAcknowledgements` 确认，否则 `检查系统装配` 判红；已开门面系统不得再用 `#层码`（`检查项目` 判红）。\n4. 重启 `node 统一启动器` 即会被开发工具发现并托管（host 走 `/<id>/<分区>/<模块>/<页>`，standalone 走 `/<id>/`）；要进交付剖面就挂进 `装配配置文件` 的 `apps`。\n\n## 质量门与验证\n\n```bash\ncd platform && node quality/J06_scripts/脚本/检查全部.mjs      # 全量门禁（含项目层与端到端测试）\ncd platform && node governance/J03_rules/门禁/检查项目.mjs        # 项目结构 / 引用边界 / 装配开关\ncd platform && node governance/J03_rules/门禁/检查依赖图.mjs      # 真实依赖图：源码 import 实况须被 catalog 声明覆盖\ncd platform && node governance/J03_rules/门禁/检查配方.mjs        # 黄金路径配方：正本、版本范围、示例项目与生成项目一致性\nnode platform/delivery/I01_build/generators/derived-project/build.mjs  # 重建派生验收台产物（统一壳 + 同源分片，守 4MiB 上限；新增「平台系统总览」视图）\nnode --test projects/*/tests/*.test.mjs\nnode --test projects/storefront/tests/backend-switch.test.mjs  # 换装实证：file/sqlite 业务零改动（RB-05）\n```\n\n架构决策见 `platform/governance/J02_docs/adr/ADR-0012-统一装配与项目层规范.md`、`platform/governance/J02_docs/adr/ADR-0013-全部可运行资产收编projects标准项目.md`、`platform/governance/J02_docs/adr/ADR-0047-项目为主体与地基能力选用口径.md` 与 `platform/governance/J02_docs/adr/ADR-0048-平台能力化五层补齐.md`，执行记录见 `platform/governance/J04_skills/流程/执行卡/S29-统一装配与驾驶舱恢复.md`、`platform/governance/J04_skills/流程/执行卡/S30-全部可运行资产收编projects.md`。\n\n## 开放设计：层状态是公共契约\n\n状态不是界面细节，是这套骨架对外承诺的一部分（唯一真源：`分层标准.md` §十四）。\n\n- **词表封闭四态**：`ok` 已实现·全绿 / `fail` 有红 / `todo` 仅层卡 / `none` 已实现但无层内门禁，判定优先级固定，不许私自扩展。\n- **唯一生产者**：只有统一检查入口 `--status` 能写状态；端侧只做映射，不许看文件多少自行推断。\n- **表现可替换**：状态到语义令牌 `--color-badge-state-*`，换品牌只改主题包，词表与门禁不动；同一词表可映射成网页徽标、CLI 前缀 `[ok]`、CI 注解。\n- **扩展要四处同步**（词表 / 门禁 R-CN-12 / 图例 / 主题），少一处即红灯——这是防漂移的硬约束。\n\n## 许可与贡献\n\n- 许可：**AGPL-3.0**，全文见 `LICENSE`。可自由使用、修改、分发；改造后通过网络对外提供服务，须按第 13 条开放对应源码。闭源商用需另行取得商业授权（见 `NOTICE`）。\n- 贡献：提交规则、贡献者授权条款（CLA）、收益分享政策、品牌使用规则统一见 `CONTRIBUTING.md`。\n- 品牌：**开物 / Kaiwu** 名称与标识由维护者持有；fork 后请更名，不得暗示官方背书。"
  },
  {
    "id": "AGENTS.md",
    "label": "独立仓入口",
    "group": "root",
    "path": "AGENTS.md",
    "kind": "doc",
    "body": "# AGENTS.md · 开物（Kaiwu）独立仓入口\n\n本目录 `/Users/mac/Desktop/kaiwu` 是**独立顶层仓库**（`origin = git@ssh.github.com:qinglixiong/kaiwu.git`）。\n\n- **边界**：本仓不在旧仓 `/Users/mac/Desktop/headless-shell` 之下；**不得读取或依赖**旧仓的 `AGENTS.md`、`AGENTS/`、`.workbuddy/memory/`、`foundation/` 契约或旧服务（如 5173）。历史文档/迁入账本里出现的旧路径、旧端口只作历史记录。\n- **固定加载顺序**：本文件 → `README.md` → `platform/AGENTS.md` → `platform/governance/J09_control_plane/加载协议.md`；通用画像、沟通规范与全部技能统一由平台层工程治理域 `platform/governance/J04_skills/` 承载，按任务意图加载，不凭记忆套旧流程。**作业流程唯一正本**＝`platform/governance/J04_skills/流程/交付与复盘流程.md`（开工→计划→执行→验证→复盘）；**加载顺序与 J09 加载协议一致**：`AGENTS.md` → `README.md` → `platform/AGENTS.md` → `platform/governance/J09_control_plane/加载协议.md`。\n- **日常开发与发布**：唯一入口 `node 统一启动器`（默认 5180，自动发现 `projects/`，右下角切项目）；验收台双击 `打开验收台.command`（复用同仓统一服务）；剖面、静态发布（`https://layered-console.rth1.xyz`）、密钥存放见 `README.md`。\n- **改动纪律**：先复述需求并确认、不超范围；行业成熟标准与单一事实源；改端口/入口/构建/发布/分层规则时同步更新 ADR、规则清单与门禁；本地至少跑 `node platform/quality/J06_scripts/脚本/检查全部.mjs`；提交带 `[std]`/`[card:S<n>]`/`[emg]` 分级标签；历史由 Git 跟踪，废弃资产直接清理不归档。\n"
  }
];

export const DIRECTORY = [
  {
    "path": "projects/",
    "kind": "dir",
    "files": 7,
    "lines": 0,
    "children": [
      {
        "path": "projects/admin-demo/",
        "kind": "dir",
        "files": 1,
        "lines": 0
      },
      {
        "path": "projects/admin-scaffold/",
        "kind": "dir",
        "files": 1,
        "lines": 0
      },
      {
        "path": "projects/cockpit/",
        "kind": "dir",
        "files": 1,
        "lines": 0
      },
      {
        "path": "projects/console/",
        "kind": "dir",
        "files": 1,
        "lines": 0
      },
      {
        "path": "projects/cooladmin/",
        "kind": "dir",
        "files": 1,
        "lines": 0
      },
      {
        "path": "projects/crud-kit/",
        "kind": "dir",
        "files": 1,
        "lines": 0
      },
      {
        "path": "projects/storefront/",
        "kind": "dir",
        "files": 1,
        "lines": 0
      }
    ]
  },
  {
    "path": "platform/governance/J02_docs/",
    "kind": "dir",
    "files": 8,
    "lines": 582,
    "children": [
      {
        "path": "platform/governance/J02_docs/README.md",
        "kind": "doc",
        "files": 1,
        "lines": 10
      },
      {
        "path": "platform/governance/J02_docs/目标态与全链条迁移规划.md",
        "kind": "doc",
        "files": 1,
        "lines": 68
      },
      {
        "path": "platform/governance/J02_docs/认知地图.md",
        "kind": "doc",
        "files": 1,
        "lines": 65
      },
      {
        "path": "platform/governance/J02_docs/活文档地图.md",
        "kind": "doc",
        "files": 1,
        "lines": 69
      },
      {
        "path": "platform/governance/J02_docs/密钥与运行态.md",
        "kind": "doc",
        "files": 1,
        "lines": 43
      },
      {
        "path": "platform/governance/J02_docs/准入定义.json",
        "kind": "doc",
        "files": 1,
        "lines": 191
      }
    ]
  },
  {
    "path": "examples/",
    "kind": "dir",
    "files": 2,
    "lines": 0,
    "children": [
      {
        "path": "examples/migrated-storefront/",
        "kind": "dir",
        "files": 1,
        "lines": 0
      },
      {
        "path": "examples/standalone/",
        "kind": "dir",
        "files": 1,
        "lines": 0
      }
    ]
  }
];
