# AGENTS.md — 项目结构索引（先读我）

> 本项目按六边形（端口与适配器）+ DDD 分层：**物理顶层按 15 个产品级 System 组织（platform/<system>/<layerDir>），层码前缀保序（A01…J10）承载逻辑环位，依赖只能朝内**。软件目录真源：`governance/J02_docs/software-catalog/catalog.json`。
> 完整层表与规则：`governance/J02_docs/分层标准.md`；学习导读：`governance/J02_docs/认知地图.md`。
> **开工加载顺序（必须）**：先读本页 → 再读 `governance/J09_control_plane/加载协议.md` → 再按任务按需读对应层 README / 文档。**任何按卡施工/派工会话同样先读本页与加载协议：第一回合只出归口回执（加载协议 §七）并停下，等用户回「开工」后再建 worktree/改文件。**
> **通用流程**：`governance/J04_skills/流程/交付与复盘流程.md`（开工→计划→执行→验证→复盘回写，每轮走完）；文档纪律见 `governance/J02_docs/分层标准.md` §十二。

## 四条总则

1. **依赖朝内**：按层码首字母的逻辑环位守方向——`A（端侧视图/外壳）/ B（接入与契约） → C（应用编排） → D（领域内核与端口）`；`E（数据）/ F（外部适配）/ G（AI）` 依赖 `contracts/D08_port` 并实现它；`H（横切）` 可被任何层用；`I（交付）/ J（治理）` 属开发期，不被运行时依赖。跨层只准用 `#层码` 别名（根 `package.json` imports 由 imports-map 生成，Node 原生拒绝内部子路径，R-ARCH-05）。
2. **内核是纯的**：`D` 环内核层只写业务规则（聚合、实体、值对象、领域服务、领域事件、不变量、策略），不 import 框架/数据库/网络/UI/时间/随机，不产生副作用；需要外部能力只在 `contracts/D08_port` 声明接口。
3. **外圈做适配**：界面、接口、数据库、消息、模型、文件等具体实现全部住在外圈层，经端口接入；`host/C05_composition_root` 是唯一允许认识所有层的地方（只接线，不写规则）。
4. **对标行业标准**：代码命名、目录结构、架构模式、契约接口、工程实践、交互与视觉一律用行业通用说法与顶级共识做法，不自创叫法、不凑合；常态对标方法唯一源＝`governance/J04_skills/技能/industry-best-practice/SKILL.md` §零，默认生效、不必用户提醒。

## 目录 = 系统（15 个）+ 层组件（83 个；层码 A01…J10 保序，物理归位以 catalog.json 为唯一真源）

| System 目录 | 中文名 | 包含层组件 |
|---|---|---|
| `design-system` | 设计系统 | A02、A08、A10 |
| `app-shell` | 外壳与导航 | A01 |
| `client-runtime` | 端侧运行时 | A03、A04、A05、A06、A07、A09 |
| `iam` | 身份与权限 | D09、F04 |
| `contracts` | 契约与协议 | B07、D08 |
| `resource-engine` | 资源引擎 | C01、C02、D01、D02、D03、D04、D05、D06、D07、I02 |
| `data` | 数据与持久化 | E01、E02、E03、E04、E05、E06、E07、E08、E09 |
| `integration` | 接入与集成 | B01、B02、B03、B04、B05、B06、F01、F02、F03、F05、F06 |
| `host` | 宿主与运行时 | C03、C04、C05、F07、I06 |
| `delivery` | 交付与发布 | I01、I04、I05、I07、I08、I09 |
| `cross-cutting` | 运行支撑 | H01、H02、H03、H04、H05、H06、H07、H08 |
| `quality` | 质量与测试 | I03、J06、J07 |
| `governance` | 治理与知识 | J01、J02、J03、J04、J05、J08、J09 |
| `developer-portal` | 开发者门户 | J10 |
| `ai-platform` | AI 能力 | G01、G02、G03、G04、G05、G06、G07、G08、G09 |

> 物理顶层系统与逻辑层码（A–J）不是一一对应：一个 System 可含多层组件，一个层码环位组也可拆到多个 System（如 D 环位组分别归 resource-engine / iam / contracts）。查归位只看 `catalog.json`；系统自描述（系统 README/catalog-info）由生成器从 catalog 投影，勿手写。

## 硬规则

- 代码属于哪层就放对应 System 下的层目录（`platform/<system>/<layerDir>`，以 catalog.json 为准）；空层不建目录。
- 平台提供的层不建目录、不写代码：`B01_dns`、`B02_cdn`、`B04_load_balancer`、`I06_runtime`；只在 `delivery/I05_deploy` 配置与清单登记。
- 禁止反向依赖、禁止跨层直穿：视图层不得直接 import 数据层；内核只经 `D08_port` 认识外部。
- 业务规则只住 D 环内核层；C 环只编排；A（端侧）、E（数据）、F（外部适配）、G（AI）、H（横切）不藏业务规则。
- 单测随层住（`<层目录>/*.test.*`）；跨层集成、契约、端到端、验收测试放 `quality/I03_test`。
- 进任何一层前先读该层 `README.md`（层约定卡：环位 / 放什么 / 不放什么 / 允许依赖 / 检查）；层约定卡均由层表生成，不手改。
- 新层：先过准入五问 → 登记进 `governance/J02_docs/分层标准.md` → 再建目录；默认追加到本域末尾。
- 门禁：`governance/J03_rules` 按层表与软件目录校验目录结构、import 方向、内核禁 IO、文档白名单与链接；分层入口 `node kaiwu.mjs check`（L1 局部）/ `verify --integration`（L2）/ `verify --full`（L3 全量，显式），默认不跑全量，红灯不得合并（详见 ADR-0067）。
- 验收台：`projects/console` 已是自包含应用（自带 `build.mjs`/`server.mjs`/`check.mjs`），派生静态站点按 ADR-0066 在仓库内退役；历史产物与恢复说明见 `archive/2026-12-layered-console/`。本地日常开发统一走默认开发服务 `node 启动.mjs`（一个服务托管全部项目、页面右下角可切换，默认 `http://localhost:5180`，`/healthz` 以 `root` 标识本仓（启动器只复用同仓统一服务），端口被占用自动顺延；`打开验收台.command` 走 `启动.mjs open /console/`，已有默认开发服务直接复用、不另起单项目进程；`启动.mjs console` 剖面只用于单独调试/交付，原 8787 本地预览已下线）；线上站点 `https://layered-console.rth1.xyz` 的下线或保留属独立授权事项，**CI 不再构建上传 `projects/console/out`**（工作流 `.github/workflows/deploy.yml` 只跑构建与质量门，模板 `delivery/I08_pipeline/deploy.workflow.yml`）；本机 post-commit 只做提示不发布；密钥只在 GitHub Secrets 与本机 `.local/env.local`（不入 Git）。


## AI-Native 全局硬约束

本节适用于 Kaiwu 平台与所有产品/任务，优先于与之冲突的旧约定；完整规范见 governance/J02_docs/Kaiwu开发者平台与ControlCenter目标架构.md 第 14 章。

- 把最终用户视为完全不懂代码的普通人：通过对话表达目标，不承担编程、架构、技术选型、测试、DevOps 或 Agent 调度。
- AI 承担完整技术责任：探索、规划、架构、实现、测试、修复、集成和交付；只把业务目标、成本/风险取舍和必要授权交给用户。
- 不向用户抛技术选择题或要求用户确认 AI 自己应负责的实现计划；默认采用证据最充分、可回退的方案并持续推进。
- 每项工作按 AI 的上下文窗口、检索成本、工具能力、任务分解、子代理协调、环境反馈和可恢复性设计；按需加载最小项目上下文。
- 所有代码按高标准实现和验证；性能优化以测量为依据，优先算法/数据结构/查询/资源效率，而非堆硬件或复杂基础设施。
- AI 推理与工具成本、运行成本均是架构约束；免费/低成本部署优先，只有真实业务瓶颈证明必要时才升级，安全、正确性和可靠性不得为省钱让步。