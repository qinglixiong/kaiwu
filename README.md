# 开物（Kaiwu）· AI-Native 软件生产底座

Kaiwu 是面向 AI 协作的软件生产底座：通过可移植能力资产、机器可读契约、独立产品仓库、开发工具和 Control Center，帮助个人与小团队低成本构建、部署、运营和演进多个独立软件产品。**项目是主体，平台能力按需选用；平台不是产品必须依赖的统一运行时。**

当前目标架构与规范入口：[`platform/governance/J02_docs/架构与治理索引.md`](platform/governance/J02_docs/架构与治理索引.md)；已接受的目标架构见 [ADR-0071](platform/governance/J02_docs/adr/ADR-0071-Kaiwu项目自治能力资产化与AI-Native目标架构.md)，语言政策见 [ADR-0070](platform/governance/J02_docs/adr/ADR-0070-TypeScript-First与ESM-First语言决策.md)。历史 15-System / 83-Layer 目录和 MJS-only 决策不再定义新架构；存量代码正按消费者、依赖和风险分批审计，不做机械改名。

本仓库当前同时包含平台源码、工具、能力资产和若干架构样板/验证项目；这些项目不自动代表已确定的商业产品。每个未来商业产品默认拥有独立 Git 仓库、代码、数据、部署和生命周期。

本仓是独立顶层仓库 `/Users/mac/Desktop/kaiwu`，不依赖旧外层 `headless-shell`；默认开发端口为 `5180`（避开旧 foundation 的 5173），上下文与加载顺序见根 `AGENTS.md`。

## 怎么启动（最常用）

```bash
node 启动.mjs              # 开发入口：一个服务自动发现 projects/ 全部项目 → http://localhost:5180（页面右下角项目切换；监听 0.0.0.0，手机用启动时打印的局域网地址）
node 启动.mjs open /console/  # 复用已运行的默认开发服务打开验收台；没有才启动默认 dev 服务（打开验收台.command 即走此入口）
node 启动.mjs list         # 文本版应用地图：7 个项目 / 模块 / 页面 / 统一入口 / 剖面
node 启动.mjs new <id> [标题]  # 仅生成平台内参考/验证项目；独立商业产品使用 kaiwu product create
node 启动.mjs cockpit      # 仅按 shell.config.mjs 的 apps.cockpit 剖面起（驾驶舱 + 商城前台），用于单独调试/交付
node 启动.mjs lab          # 仅挂驾驶舱 business 分区（内部台剖面）
node 启动.mjs demo         # 仅挂三个独立界面示例（/admin-demo/、/admin-scaffold/、/cooladmin/）
node 启动.mjs console      # 仅挂验收台剖面（/console/），用于单独调试/交付；日常开发统一用默认 node 启动.mjs，不另起单项目进程
node 启动.mjs build all    # 交付构建到 output/cockpit、output/lab、output/demo、output/console（进目录 node server.mjs 可独立运行）
```

首次启动会用种子数据初始化 `projects/<id>/data/*.json`（本地文件持久化，已 gitignore）。默认管理员账号 `admin` 无固定弱口令：首次启动生成一次性随机口令（只在启动日志输出），首次登录强制改密。改主题/数据/剖面只改根 `shell.config.mjs`，不用动业务代码；`backends.data` 可在 `file`（默认 JSON 文件）与 `sqlite`（node:sqlite 文件库）间切换，业务项目零改动（实证见 `projects/storefront/tests/backend-switch.test.mjs`）。

## 创建独立商业产品

未来商业产品默认独立于本平台仓库。先在工作区或其他独立目录准备一个已存在的父目录，再运行：

```bash
mkdir -p ../products && node kaiwu.mjs product create --id my-product --title "My Product" --out ../products/my-product --git-init
```

该命令只生成本地独立产品目录并可选初始化本地 Git；不会创建 GitHub 远端仓库、推送、部署或创建付费资源。生成后在产品目录内执行 npm install，随后提交生成的 package-lock.json；CI 与后续安装使用 npm ci。

旧的 node 启动.mjs new 入口只用于本仓架构样板和验证项目，不代表未来商业产品的默认仓库结构。

## 应用地图

全部独立项目都在 `projects/`（一项目一目录，各自按需选用平台系统并按需声明）；本仓开发期由 `node 启动.mjs` 统一发现并按 `/<id>/` 前缀同源托管，方便单地址联调与项目切换——这是开发工具行为，不代表项目归属平台。

| 项目 | 访问地址 | 运行形态（项目自选） | 说明 |
|---|---|---|---|
| 驾驶舱 `projects/cockpit` | `http://localhost:5180/cockpit` | host（选用通用宿主壳） | business：设计资产（7 页）/ 项目台账（5 页）/ 帮助（4 页）；manage：系统管理＋服务与适配器；21 页 |
| 商城前台 `projects/storefront` | `http://localhost:5180/storefront` | host（选用通用宿主壳） | business：商品目录、订单列表（增删改、状态流转、筛选、权限） |
| 业务装配套 `projects/crud-kit` | `http://localhost:5180/crud-kit/` | host（选用通用宿主壳） | 契约驱动业务装配套：CRUD/权限/系统域/业务闭环/数据运营/AI/多语言/模块组合 |
| 管理后台演示 `projects/admin-demo` | `http://localhost:5180/admin-demo/` | standalone（自带登录与界面） | 权限内核演示：admin / manager / viewer 看不同菜单与按钮 |
| Scaffold 管理后台 `projects/admin-scaffold` | `http://localhost:5180/admin-scaffold/` | standalone（自带登录与界面） | scaffold-master 全量内化：权限/数据范围/CRUD/日志/代码生成/GSAP 可视化 |
| CoolAdmin 内化版 `projects/cooladmin` | `http://localhost:5180/cooladmin/` | standalone（自带登录与界面） | cool-admin 像素级界面内化 + D09 权限内核 |
| 验收台 `projects/console` | `http://localhost:5180/console/` | standalone（自包含应用） | 工程验收唯一入口：六个布局切片 + 目录树（仅元数据）+ 文档树（Markdown 正文）+ 本地笔记；自带 `build.mjs`/`server.mjs`/`check.mjs`。`打开验收台.command` 走 `启动.mjs open /console/`（复用已在跑的默认开发服务）。派生静态站已退役（ADR-0066） |

- **host 运行形态（项目选用 `host` 系统）**：项目在 `project.json` 选择 `runtime: host`（缺省）并在 `systems` 中包含 `host`；由 `host` 系统提供通用宿主内核——统一登录（首次启动输出一次性随机口令，首登强制改密）、C05 五区外壳 SSR、`/api/<项目>/<动作>` 同源 JSON、权限与审计上下文。
- **standalone 运行形态（项目自带界面与入口）**：同样使用标准目录（`project.json`/`modules`/`pages`/`server.mjs`/`assets`/`tests`），但自带客户端界面与原登录页；`project.json` 写 `runtime:"standalone"`、`entry:"/<id>/"`。本仓开发工具仍按 `/<id>/` 前缀托管便于联调，项目不因此属于平台。
- **能力选用**：项目是主体，平台 15 个系统是可选能力库；只声明实际选用或使用的系统（`runtime: host` ⇒ `host`；页面用 `#platform/app-shell` ⇒ `app-shell`；用到其他系统按引用声明）。8 个 runtime+production 系统经 `#platform/<system>` 系统门面引用（按层命名空间），实验性系统仍用 `#层码` 且须在 `project.json.experimentalAcknowledgements` 写明确认；新项目可用黄金路径配方 `--recipe admin-crud|storefront|landing-site` 起步（ADR-0048）。
- **交付剖面**：`shell.config.mjs` 的 `apps` 是本仓交付聚合配置——`cockpit` = cockpit + storefront；`lab` = cockpit 仅 business；`demo` = 三个独立界面示例；`console` = 验收台。

## 仓库结构

```
kaiwu/
├── AGENTS.md                # 独立仓上下文入口与旧仓边界（固定加载顺序）
├── 启动.mjs                 # 唯一运行/构建入口（dev / list / <剖面> / build）
├── shell.config.mjs         # 唯一装配开关：design.theme / backends / deploy / dev / apps 剖面
├── package.json             # 根公开面 imports（#层码 正门 + #platform/<system> 系统门面 + #shell-config；由 imports-map 生成）
├── platform/                # 可复用平台能力库：15 个 System / 83 个 Component（不写死任何项目名）
│   ├── design-system/       # 设计系统：A02 交互 / A08 渲染 / A10 设计系统与外壳
│   ├── app-shell/           # 外壳与导航：A01 视图
│   ├── client-runtime/      # 端侧运行时：A03–A07、A09
│   ├── iam/                 # 身份与权限：D09、F04
│   ├── contracts/           # 契约与协议：B07、D08
│   ├── resource-engine/     # 资源引擎：C01/C02、D01–D07、I02
│   ├── data/                # 数据与持久化：E01–E09（E04 含本地 JSON 文件仓）
│   ├── integration/         # 接入与集成：B01–B06、F01–F03/F05/F06
│   ├── host/                # 宿主与运行时：C03/C04、C05 组合根、F07、I06
│   ├── delivery/            # 交付与发布：I01/I04/I05/I07/I08/I09
│   ├── cross-cutting/       # 运行支撑：H01–H08
│   ├── quality/             # 质量与测试：I03、J06、J07
│   ├── governance/          # 治理与知识：J01–J05、J08、J09（J05 内含黄金路径配方 recipes/）
│   ├── developer-portal/    # 开发者门户：J10（验收台层口径；界面由 projects/console 承载）
│   ├── ai-platform/         # AI 能力：G01–G09
│   └── AGENTS.md            # 平台结构索引（顶层 15 系统 + 层表/门禁说明）
├── projects/                # 使用平台能力开发的独立项目区：一项目一目录，互不复制平台代码（data/ 与 output/ 不进 Git）
│   ├── cockpit/             # 驾驶舱（host：modules/{business,manage}/<模块>/pages/<页>/{page.json,view.mjs}）
│   ├── storefront/          # 商城前台（host）
│   ├── crud-kit/            # 业务装配套（host）
│   ├── admin-demo/          # 管理后台演示（standalone：assets + server.mjs handler + 功能页声明）
│   ├── admin-scaffold/      # Scaffold 管理后台（standalone）
│   ├── cooladmin/           # CoolAdmin 内化版（standalone）
│   └── console/             # 验收台（standalone 自包含应用：frontend/ backend/ contracts/ + 自带 build/server/check）
├── output/                  # 交付构建产物（gitignore）
└── .local/                  # 本机运行态（账号审计/密钥，gitignore）
```

项目内部约定（`project.json`、`runtime: host|standalone`、`modules/{business,manage}`、`pages`、`server.mjs`、`assets`、`tests/`、引用边界）见 `platform/governance/J02_docs/分层标准.md` §五·二 与 `platform/governance/J02_docs/adr/ADR-0012-统一装配与项目层规范.md`、`platform/governance/J02_docs/adr/ADR-0013-全部可运行资产收编projects标准项目.md`、`platform/governance/J02_docs/adr/ADR-0047-项目为主体与地基能力选用口径.md`；各项目的端到端测试在各自 `projects/<id>/tests`；7 个项目＝admin-demo、admin-scaffold、cockpit、console、cooladmin、crud-kit、storefront。设计/治理口径见 `platform/governance/J02_docs/分层标准.md`、`platform/governance/J03_rules/规则清单.md`、`platform/AGENTS.md`。

## 增项目 / 改页面

**新项目起步（推荐，一条命令）**：

```bash
node platform/quality/J06_scripts/脚本/新建项目.mjs --id demo-shop --title "示例小店"
# 默认生成 runtime:host 的项目，systems 自动含 app-shell（外壳）与 host（通用宿主）；其余系统按实际引用再加；目录已存在时拒绝覆盖
node platform/quality/J06_scripts/脚本/新建项目.mjs --id demo-admin --title "示例后台" --recipe admin-crud
# 按黄金路径配方起步：必选 app-shell+host，--systems 只能追加该配方的可选系统（如 data）；project.json 记录 recipe
```

生成的 `projects/<id>/` 已含 `project.json`（`runtime: host`、`systems` 必填并含 `app-shell`/`host`，R-ARCH-08）、`docs/{一页纸,需求清单}.md`、`docs/contracts/<id>.openapi.json`、`modules/business/main/pages/home/`、`server.mjs`、`tests/<id>.test.mjs`。生成后直接改文档与页面；`node 启动.mjs` 会自动发现并托管，交付剖面仍手动挂进 `shell.config.mjs` 的 `apps`。`--help` 可看全部参数（`--description/--order/--icon/--root/--systems/--recipe`）。

**手工增改（在已有项目里加页面，或 standalone 项目）**：

1. 在 `projects/<id>/modules/business` 或 `modules/manage` 下建模块（`module.json`）与页面（`pages/<页>/page.json` + `view.mjs`，从 `#platform/app-shell` 取 `view.h` 返回 VNode）。
2. 写 `server.mjs`（host：`seed` + `actions`，动作内用 `ctx.require('write', 分区)` 守权，数据用 `ctx.db`；standalone：导出 `handler(req,res,ctx)` 并把自带界面放 `assets/`，在 `project.json` 写 `"runtime":"standalone","entry":"/<id>/"`）；写 `tests/*.test.mjs`。
3. 项目用到的每个 System 都要写进 `project.json.systems`（`#platform/<system>` 或实验性系统的 `#层码` 引用都算；`runtime: host` 还必须声明 `host`）；预留未用的必须写 `systemReservations` 理由、选用实验性系统必须写 `experimentalAcknowledgements` 确认，否则 `检查系统装配` 判红；已开门面系统不得再用 `#层码`（`检查项目` 判红）。
4. 重启 `node 启动.mjs` 即会被开发工具发现并托管（host 走 `/<id>/<分区>/<模块>/<页>`，standalone 走 `/<id>/`）；要进交付剖面就挂进 `shell.config.mjs` 的 `apps`。

## 质量门与验证

```bash
node kaiwu.mjs check                                          # L1 日常局部验证（默认，不跑全量）
node kaiwu.mjs verify --integration                           # L2 集成验证（可 --async）
node kaiwu.mjs verify --full                                  # L3 全量门禁（阶段性验收显式执行）
cd platform && node governance/J03_rules/门禁/检查项目.mjs        # 项目结构 / 引用边界 / 装配开关
cd platform && node governance/J03_rules/门禁/检查依赖图.mjs      # 真实依赖图：源码 import 实况须被 catalog 声明覆盖
cd platform && node governance/J03_rules/门禁/检查配方.mjs        # 黄金路径配方：正本、版本范围、示例项目与生成项目一致性
node projects/console/build.mjs                                 # 构建验收台（TS→mjs，零依赖；产物 frontend/dist、backend/dist）
node --test projects/*/tests/*.test.mjs
node --test projects/storefront/tests/backend-switch.test.mjs  # 换装实证：file/sqlite 业务零改动（RB-05）
```

架构决策见 `platform/governance/J02_docs/adr/ADR-0012-统一装配与项目层规范.md`、`platform/governance/J02_docs/adr/ADR-0013-全部可运行资产收编projects标准项目.md`、`platform/governance/J02_docs/adr/ADR-0047-项目为主体与地基能力选用口径.md` 与 `platform/governance/J02_docs/adr/ADR-0048-平台能力化五层补齐.md`，执行记录见 `platform/governance/J04_skills/流程/执行卡/S29-统一装配与驾驶舱恢复.md`、`platform/governance/J04_skills/流程/执行卡/S30-全部可运行资产收编projects.md`。

## 开放设计：层状态是公共契约

状态不是界面细节，是这套骨架对外承诺的一部分（唯一真源：`分层标准.md` §十四）。

- **词表封闭四态**：`ok` 已实现·全绿 / `fail` 有红 / `todo` 仅层卡 / `none` 已实现但无层内门禁，判定优先级固定，不许私自扩展。
- **唯一生产者**：只有统一检查入口 `--status` 能写状态；端侧只做映射，不许看文件多少自行推断。
- **表现可替换**：状态到语义令牌 `--color-badge-state-*`，换品牌只改主题包，词表与门禁不动；同一词表可映射成网页徽标、CLI 前缀 `[ok]`、CI 注解。
- **扩展要四处同步**（词表 / 门禁 R-CN-12 / 图例 / 主题），少一处即红灯——这是防漂移的硬约束。

## 许可与贡献

- 许可：**AGPL-3.0**，全文见 `LICENSE`。可自由使用、修改、分发；改造后通过网络对外提供服务，须按第 13 条开放对应源码。闭源商用需另行取得商业授权（见 `NOTICE`）。
- 贡献：提交规则、贡献者授权条款（CLA）、收益分享政策、品牌使用规则统一见 `CONTRIBUTING.md`。
- 品牌：**开物 / Kaiwu** 名称与标识由维护者持有；fork 后请更名，不得暗示官方背书。