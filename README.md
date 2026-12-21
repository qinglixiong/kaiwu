# 开物（Kaiwu）· 分层重构仓

**开物（Kaiwu）· 万能开发脚手架**：按层归位的资产地基（`skeleton/`）＋长在地基上的产品项目（`projects/`），靠根 `shell.config.mjs` 一处开关与 `启动.mjs` 一个入口统一装配。零依赖纯 ESM（Node 22+），页面与 `/api` 同进程同源。

## 怎么启动（最常用）

```bash
node 启动.mjs              # 开发入口：自动发现 projects/ 全部项目 → http://localhost:5173（监听 0.0.0.0，手机用启动时打印的局域网地址）
node 启动.mjs list         # 文本版应用地图：项目 / 模块 / 页面 / 入口 / 剖面
node 启动.mjs cockpit      # 按 shell.config.mjs 的 apps.cockpit 剖面起（驾驶舱 + 商城前台）
node 启动.mjs lab          # 只挂驾驶舱 business 分区（内部台剖面）
node 启动.mjs build all    # 交付构建到 output/cockpit、output/lab（进目录 node server.mjs 可独立运行）
```

首次启动会用种子数据初始化 `projects/<id>/data/*.json`（本地文件持久化，已 gitignore）。默认管理员 `admin / admin123`，登录后请在 后台管理 › 系统 › 账号与安全 修改密码。改主题/数据/剖面只改根 `shell.config.mjs`，不用动业务代码。

## 应用地图

| 入口 | 地址 / 命令 | 说明 |
|---|---|---|
| 统一入口（产品） | `node 启动.mjs` → `http://localhost:5173` | 驾驶舱 5 模块 21 页 + 商城前台 2 页，同壳切换 |
| 驾驶舱项目 | `projects/cockpit` | business：设计资产（7 页）/ 项目台账（5 页）/ 帮助（4 页）；manage：系统管理（账号、角色、审计、设置）＋ 服务与适配器 |
| 商城前台项目 | `projects/storefront` | business：商品目录、订单列表（商品/订单增删改、状态流转、筛选、权限） |
| 验收台 | 打开验收台（8787）或 `skeleton/J_governance/J10_console/out/index.html` | 只扫 `skeleton/`；重点视图「应用地图」投影项目与剖面 |
| 教学演示 / 内化证据 | `example/admin-demo` 8788、`example/admin-scaffold` 8790、`example/absorb-cooladmin` 8791 | 保留作内化证据与教学，不是产品入口 |
| 交付剖面 | `shell.config.mjs` 的 `apps` | `cockpit` = cockpit + storefront；`lab` = cockpit 仅 business 分区 |

## 仓库结构

```
分层重构/
├── 启动.mjs                 # 唯一运行/构建入口（dev / list / <剖面> / build）
├── shell.config.mjs         # 唯一装配开关：design.theme / backends / deploy / dev / apps 剖面
├── package.json             # 根公开面 imports（#a01…#e04、#c05、#shell-config）同源于 skeleton/package.json
├── skeleton/                # 分层地基：A–J 10 域 83 层资产（不写死任何项目名）
│   ├── A_client/…           # 视图/交互/状态/渲染/设计系统（含无头组件契约与多宿主薄绑定）
│   ├── C_application/C05_composition_root/src/app/   # 通用应用宿主：发现/认证/外壳/HTTP/交付构建
│   ├── D_domain/… E_data/…  # 领域内核与持久化（E04 含本地 JSON 文件仓）
│   ├── J_governance/…       # 标准/规则/门禁/技能/验收台
│   └── package.json
├── projects/                # 产品项目区：一项目一目录，互不复制地基（data/ 与 output/ 不进 Git）
│   ├── cockpit/             # 驾驶舱（modules/{business,manage}/<模块>/pages/<页>/{page.json,view.mjs}）
│   └── storefront/          # 商城前台
├── example/                 # 教学演示与内化证据
├── output/                  # 交付构建产物（gitignore）
└── .local/                  # 本机运行态（账号审计/密钥，gitignore）
```

项目内部约定（`project.json`、`modules/{business,manage}`、`pages`、`server.mjs`、`tests/`、引用边界）见 `skeleton/J_governance/J02_docs/分层标准.md` §五·二 与 `skeleton/J_governance/J02_docs/adr/ADR-0012-统一装配与项目层规范.md`；项目端到端测试在 `projects/cockpit/tests` 与 `projects/storefront/tests`。设计/治理口径见 `skeleton/J_governance/J02_docs/分层标准.md`、`skeleton/J_governance/J03_rules/规则清单.md`、`skeleton/AGENTS.md`。

## 增项目 / 改页面

1. 在 `projects/` 下新建 `<id>/`，写 `project.json`（`id` 等于目录名，可设 `defaultRoute`）。
2. 在 `modules/business` 或 `modules/manage` 下建模块（`module.json`）与页面（`pages/<页>/page.json` + `view.mjs`，用 `#a01` 的 `h` 返回 VNode）。
3. 写 `server.mjs`（`seed` + `actions`，动作内用 `ctx.require('write', 分区)` 守权，数据用 `ctx.db`）；写 `tests/*.test.mjs`。
4. 重启 `node 启动.mjs` 即自动发现；要进交付剖面就挂进 `shell.config.mjs` 的 `apps`。

## 质量门与验证

```bash
cd skeleton && node J_governance/J06_scripts/脚本/检查全部.mjs      # 全量门禁（含项目层与端到端测试）
cd skeleton && node J_governance/J03_rules/门禁/检查项目.mjs        # 项目结构 / 引用边界 / 装配开关
cd skeleton && node J_governance/J10_console/src/build.mjs          # 重建验收台产物（守 4MiB 单页上限）
node --test projects/cockpit/tests/cockpit.test.mjs projects/storefront/tests/storefront.test.mjs
```

架构决策见 `skeleton/J_governance/J02_docs/adr/ADR-0012-统一装配与项目层规范.md`，本轮执行记录见 `skeleton/J_governance/J04_skills/流程/执行卡/S29-统一装配与驾驶舱恢复.md`。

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