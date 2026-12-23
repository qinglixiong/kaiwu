# Deployment 契约（D08 端口 · 拓扑轴 × 载体 provides × 适配器实例选择与组合校验）

状态：改写（S66-CONTRACT；对齐 GV-1 部署特性矩阵 schema `kaiwu.deploy-matrix/2`）
配套契约：构建分段、平台依赖锁、制品指纹与发布晋升口径见同目录 [`build-delivery.md`](./build-delivery.md)（S68-BUILD）；权限×认证×数据端×运行形态的信任模型匹配、运行环境风险告知与 R1–R5 见 [`security-projection.md`](./security-projection.md)（S71C 安全轴）；本文件专注拓扑/载体/适配器兼容性。
交付包 → 部署单元 → 运行位置（同机/异机、同目录一次上传、同源/跨域、会话/令牌、外部数据服务位置）的完整矩阵见同目录 [`delivery-runtime-matrix.md`](./delivery-runtime-matrix.md)（S71 新增；S72 对齐本文件 `frontendPairing` 与 `target-plan.mjs`，本文件不重复矩阵内容）。

一句话：部署分三条独立轴线——**拓扑**决定装配形态与前后端配对，**载体**只决定「代码跑在哪、宿主给了什么能力（provides）」，**适配器实例**按 `requires ⊆ provides` 兼容性检查与跨端口组合规则选定；本契约不写死「某形态必须用某适配器」。

## 事实基线与口径
- 六载体唯一事实源：`host/C05_composition_root/src/deployment.mjs` 的 `DEPLOYMENT_KINDS`；载体模板规则：`delivery/I05_deploy/kinds/<载体>.yaml`（verify 命令以模板为准）。
- 五拓扑口径与 `platform/governance/J04_skills/技能/项目特性/references/特性到层影响矩阵.md` 的 PT-01 运行拓扑一致。
- 热铁盒（hotbox）基线，来源：热铁盒官方文档 / 官方 FAQ，2026-12-23 查得：
  - 静态 CDN 托管 + 自动部署（CLI / GitHub / GitLab / Gitee 推送）+ 自定义域免费 HTTPS；
  - 云函数支持 PHP / Node.js / Python（`.node.js` 文件形态）；
  - 内置 KV 数据库（Database 类，值只能是字符串，≤65535 字符；用不用是自由选配，不是形态约束）；
  - 官方 FAQ 明确支持 WebSocket 长连接；
  - **未核实（画像字段记 `null`，探针待测，不许猜）**：函数出站 HTTP/TCP 是否开放；函数超时/内存/包体积上限；能否用 npm 依赖；是否有定时触发。热铁盒 KV 单值上限 65535 字符为已知数值；FAQ 已有 WebSocket（服务端承载属③类）；其余由 `profile-probe.mjs` 实测回填。
- 旧 headless-shell 热铁盒契约中「不支持 WebSocket / 不支持长驻 / 不支持定时」是当时记录，不作为新事实；本仓口径以上述基线为准，不照抄旧记录当云函数能力上限。

---

## 第一段 · 拓扑轴（topologies）

拓扑描述项目在装配上的形状：有没有服务端、服务端进程模型、前端与 API 的配对方式。拓扑不决定数据存哪、谁来认证；也不替代载体 provides 声明。

| 拓扑 | `hasServer` | `serverKind` | `frontendPairing` | 装配要求 |
|---|---|---|---|---|
| `client-only` 纯客户端 | `false` | `none` | `none` | C05 明确不装配服务端；A08 仅浏览器渲染 + A03–A09 端侧全套；I01 出静态产物；I05 走 static kind；I03 静态形态冒烟。无服务端进程也能起；数据只走浏览器侧适配器。 |
| `function` 云函数伪后端 | `true` | `request-scoped` | `separate` | C05 函数入口（handler 装配）；A08 函数/字符串渲染入口；F04 会话受无状态约束；H04 CORS/安全头；I05 走 serverless kind；I03 形态冒烟。请求级无状态、无本地盘；适配器由兼容性判定选出而非写死。 |
| `edge-function` 边缘函数 | `true` | `request-scoped` | `separate` | 同 `function`，另加禁引擎校验：按矩阵 `adapters` 模板 `requires` 与 `hostingForms.edge.provides=false` 的交集拦下（如 `sqlite`/`sqlite_file` 依赖 `nodeSqlite`，`sqlite_file`/`json_file`/`fs` 依赖 `persistentFs`；显式 `node:sqlite` 同样拒绝），由 `validateBuildCompatibility` 抛 `BUILD_INCOMPATIBLE`（「边缘函数禁引擎」），细则见 [`build-delivery.md`](./build-delivery.md) §2。 |
| `full-integrated` 完整后端·一体 | `true` | `always-on` | `same-origin` | C05 同进程同端口装配（页面 + API + 认证）；A08 SSR/字符串渲染与同源；F04 同源会话 Cookie；H04 安全头；I05 走 vm / container / paas target；I03 形态冒烟。一个地址同源，`/api` 同域，刷新深链回退入口。 |
| `full-separated` 完整后端·分离 | `true` | `always-on` | `separate` | C05 只装 API 服务；A08 CSR + I01 前端独立产物；H04 CORS 白名单与凭证；F04 跨域会话/令牌；I05 两段 target；I03 形态冒烟。前端独立产物与后端独立地址可互通，跨域拒绝清单齐备。 |

### 拓扑字段口径
- `hasServer`：布尔，是否存在服务端进程（含函数入口）。
- `serverKind`：`none`（无服务端）/ `request-scoped`（请求级无状态，函数入口形态）/ `always-on`（常驻进程）。
- `frontendPairing`：`none`（无前端产物配对）/ `same-origin`（前端与 API 同进程、同端口、同源）/ `separate`（前端独立产物、独立部署与域名，跨域携带凭证）。**注意**：`separate` 只表示前后端装配分离，不等于“必须两次上传”或“必然跨域”——两包同机经反代可同源、热铁盒同目录静态+函数可同源；以 [`delivery-runtime-matrix.md`](./delivery-runtime-matrix.md) 的轴 B/轴 C 为准（S72 将拆开 `target-plan` 的拓扑硬编码）。

---

## 第二段 · 载体 provides（hostingForms）

载体只声明宿主提供哪些能力，**不绑定适配器**。目标画像/载体声明 Capability Profile 具名能力键（`compute.location`/`compute.background`/`compute.cpuMs`/`compute.memoryMb`/`compute.wallClockSec`/`storage.persistent`/`storage.quota`/`storage.itemMaxBytes`/`network.outbound`/`network.inbound`/`network.outboundConcurrency`/`network.subrequests`/`realtime.duplex`/`secrets`/`collab.crossDevice`/`integrations.external`/`trust.model`/`artifact.maxBytes`/`render.host`/`browser`）与 `provides.security`（加密/编码垫片、能否注入服务端密钥、支持的认证/授权模型）；**数值字段为数字或 `null`（未实测），不再用文字 `unknown`**；未实测项由 `profile-probe.mjs` 回填。参考行业量级：Cloudflare Workers 128 MB 内存、CPU 默认 30 s 可配到 5 min、同时出站连接 6、单次子请求配额（量级参考，不写死为本项目契约值）。
**外部服务三分法**：① HTTP(S) 请求-响应 + `network.outbound=true` + CORS/鉴权匹配 → 全联网档 `tier-independent`（静态浏览器/G1–G6 共用同一 HTTP 适配器）；② 浏览器原生长连接客户端（WebSocket/SSE）→ 需 `realtime.duplex` 含客户端；③ 入站 webhook、原始 TCP/SMTP/AMQP、服务端长驻 WebSocket、队列消费 → 需 `network.inbound`/`compute.background` 服务端承载，不通用。**端口技术中立**：`DocumentStore`/`KeyValueStore`/`BlobStore`/`IdentityProvider`/`PolicyDecisionPoint`/`Notifier` 等是端口，HTTP 是适配器协议；同一端口可同时有本地与 HTTP 适配器。`network.outbound` 是①类 HTTP 适配器可用性的唯一门；离线档才需本地替代 + 延迟效果。原有 provides 键集保留并映射：`processModel`、`runtimeNode`、`persistentFs`、`outboundHttp`、`outboundTcp`、`websocket`、`cronTrigger`、`npmDeps`、`browser`、`platformApi`、`nodeSqlite`、`staticAssets`、`envInjection`、`limits`；并增 `trustModel` 与 `provides.security`。G0–G6 只是 Tier Preset 预设组合，求解按具名能力键。

### static · 静态托管
- `processModel`：`none`；`runtimeNode`：`none`（浏览器执行，无 Node 运行时）
- `persistentFs`：`false`；`outboundHttp`：`true`；`outboundTcp`：`false`；`websocket`：`true`
- `cronTrigger`：`false`；`npmDeps`：`true`（仅构建期打包进静态产物，运行期无 Node 模块解析）；`browser`：`true`
- `platformApi`：`false`；`nodeSqlite`：`false`
- `staticAssets`：静态 CDN / 整目录覆盖式上传（`kinds/static.yaml`：verify `http-401-ok`，fingerprint）
- `envInjection`：构建期注入公开配置（无服务端密钥）
- `limits`：无服务端进程，应用根不装配（C05 传入 static 直接说明不可运行）；服务端能力全部缺位，数据与外部调用只能依赖浏览器或外部①类 HTTP 服务；②/③类在此载体不可用。

### paas · 托管平台（Vercel / Netlify / Render / Zeabur 类）
- `processModel`：`always-on`；`runtimeNode`：node（平台托管，版本随构建配置/平台）
- `storage.persistent`：`null`；`network.outbound`：`true`；`realtime.duplex`：`server-duplex`；`secrets`：`true`
- `compute.background`：`null`；`browser`：`false`；`platformApi`：`false`
- `staticAssets`：平台托管构建产物与静态 CDN（`kinds/paas.yaml`：verify `http-200`，fingerprint）
- `envInjection`：平台侧环境变量注入
- `limits`：本地文件系统是否可持久取决于平台/实例配置（未核实 → `unknown`）；常驻或按需启动的服务端应用根，平台负责构建与回滚。

### vm · 整机自托管（主机 + systemd + nginx/Caddy）
- `processModel`：`always-on`；`runtimeNode`：node（主机安装，版本由主机决定）
- `persistentFs`：`true`；`outboundHttp`：`true`；`outboundTcp`：`true`；`websocket`：`true`；`cronTrigger`：`true`
- `npmDeps`：`true`；`browser`：`false`；`platformApi`：`false`；`nodeSqlite`：`true`
- `staticAssets`：应用进程同域托管或 nginx/Caddy 托管（`kinds/vm.yaml`：verify `http-200`，fingerprint）
- `envInjection`：systemd 环境文件 / 进程环境变量
- `limits`：端口被外来程序占用时报错拒绝，绝不杀外来进程；默认停服重启无灰度；有数据库时先声明迁移顺序与备份；`.local/` 运行态不入 Git。

### container · 容器（Compose / K8s / Cloud Run）
- `processModel`：`always-on`；`runtimeNode`：node（镜像内固定版本）
- `storage.persistent`：`null`；`network.outbound`：`true`；`realtime.duplex`：`server-duplex`；`secrets`：`true`；`cronTrigger`：`true`
- `npmDeps`：`true`；`browser`：`false`；`platformApi`：`false`；`nodeSqlite`：`true`
- `staticAssets`：镜像内应用托管（`kinds/container.yaml`：verify `http-healthz`）
- `envInjection`：容器环境变量 / Secret 注入
- `limits`：容器可写层不保证持久，持久化需挂卷或外置存储（是否挂卷按实例配置 → `unknown`）；探针不通过不得接流量；滚动更新默认、关键服务蓝绿；回滚=回退镜像 tag。

### edge · 边缘（Workers / 边缘函数）
- `processModel`：`request-scoped`；`runtimeNode`：边缘运行时（非完整 Node，API 受限）
- `compute.location`：`edge`；`storage.persistent`：`false`；`network.outbound`：`true`；`network.inbound`：`true`；`realtime.duplex`：`null`；`compute.memoryMb`：`null`（以平台官方数值回填）；`compute.cpuMs`：`null`
- `compute.background`：`null`；`browser`：`false`；`platformApi`：`true`
- `staticAssets`：边缘站点 + 边缘函数（`kinds/edge.yaml`：verify `http-200`）
- `envInjection`：平台环境变量/Secret 绑定
- `limits`：无长驻内存、无本地文件系统、无 `node:sqlite`；受限 CPU/内存/子请求数；按比例放量，回滚=切回上一版本。

### serverless · 函数（Lambda / 云函数）
- `processModel`：`request-scoped`（**函数入口（handler）形态：请求级无状态，适配器由兼容性检查选定**；不写死 remote/http 通道）
- `runtimeNode`：node（平台提供；热铁盒云函数支持 PHP / Node.js `.node.js` / Python）
- `compute.location`：`request-server`；`storage.persistent`：`false`；`network.outbound`：`null`（热铁盒探针待测）；`network.inbound`：`true`（函数入口）；`realtime.duplex`：`server-duplex`（热铁盒 FAQ 支持 WebSocket，服务端承载）；`secrets`：`true`（服务端环境注入）
- `compute.background`：`null`（定时触发待测）；`browser`：`false`；`platformApi`：`true`
- `staticAssets`：静态 CDN 托管（热铁盒：静态 CDN + 自动部署；`kinds/serverless.yaml`：verify `invoke-once`）
- `envInjection`：平台环境变量注入
- `limits`：热铁盒事实基线见文首「事实基线与口径」；数值字段 `compute.cpuMs`/`compute.memoryMb`/`compute.wallClockSec`/`artifact.maxBytes`/`network.outboundConcurrency` 未实测记 `null`，由 `profile-probe.mjs` 回填，不在契约内写死猜测值；`storage.itemMaxBytes` 已知 KV 65535 字符（UTF-8 字节待实测；100 字节/字符上限 65535 字符）；模块级装配须可复用（只创建一次）；版本+别名切换，回滚=别名指回旧版本。

---

## 第三段 · 适配器实例选择与组合校验

### ① 实例模板字段
一个项目可声明**多实例**（`stores[]` 多实例口径见 `multi-source.md`：name / kind / engine / routes）。每个适配器实例声明下列字段（schema 见 `capability-declaration.schema.json`，版本 `d08/capability-declaration@2`）：

| 字段 | 说明 |
|---|---|
| `adapter` | 实例键，能力内唯一，kebab-case（`^[a-z][a-z0-9-]*$`）。 |
| `port` | 实现的 D08 端口：`store` / `auth` / `mail` / `objectStorage` / `event` 等。 |
| `kind` | 实例角色：`primary` / `cache` / `search` / `event` / `object` / `archive` / `replica` / `identity-provider` / `notifier` 等。 |
| `engine` | 引擎标识（如 `sqlite` / `postgres` / `turso` / `indexeddb` / `betterauth` / `http` / `s3`）。 |
| `requires` | 布尔能力对象：`persistentFs` / `outboundHttp` / `outboundTcp` / `websocket` / `cronTrigger` / `npmDeps` / `browser` / `platformApi` / `nodeSqlite`；键与载体 provides 同名同义，未列入=不要求。 |
| `tags` | 能力/角色标签：如 `writable`、`transaction`、`versionedWrites`、`browser-local`、`local-password`、`session`、`outbox`。 |
| `limits` | 限制条款，对象或字符串数组均可。 |
| `contractTest` | 契约测试落点：`{ path, suite? }`。 |
| `status` | `verified` / `planned` / `unknown`（`unknown`=宿主能力未核实；`planned`=已规划/在途未过契约；`verified`=契约测试通过且所需能力已核实）。 |

### ② 单实例 × 载体兼容判定
对「载体 provides」与「实例 requires」逐项比对（口径与 GV-1 门禁 `provides ⊇ requires` 一致）。兼容性结论由规则计算，**不在声明内手写**：

| 实例 requires \ 载体 provides | `true` | `false` | `unknown` / 缺省 |
|---|---|---|---|
| `true`（必需） | `compatible` | `incompatible` | `unknown` |
| `false` / 未列 | `compatible`（不要求即不约束） | `compatible` | `compatible` |

- 某项必需能力载体 provides 为 `false` → `incompatible`；
- 某项必需能力载体 provides 为 `unknown` / 缺省 → `unknown`（宿主能力未核实，不许猜，不得判 `compatible` / `incompatible`）；
- 必需能力载体全部 `true` → `compatible`；未要求的能力不参与约束。

### ③ 跨端口组合规则（combinationRules）
下列规则由门禁按「选择集合 + 拓扑」求值，不在契约内手写死结论；规则数组可随端口演进追加。

| 规则 | 条件（appliesWhen） | 必须满足（requiresSelection） |
|---|---|---|
| `COMBO-01` | 选择中含 `port=auth` 且 tags 含 `local-password` 的实例 | 必须有 `port=store`、`kind=primary`、tags 含 `writable` 的可写 primary store，至少 1 个。 |
| `COMBO-02` | 选择中含 tags 含 `outbox` 的实例 | 必须有 `port=store`、`kind=primary`、tags 含 `transaction` 或 `versionedWrites` 的 primary store，至少 1 个。 |
| `COMBO-03` | 拓扑 `hasServer=true`，且选择中有 `port=store`、`kind=primary`、`requires.browser=true` 的浏览器侧 primary | 必须另配 `requires.browser=false`、tags 含 `writable` 的服务端可写 primary，至少 1 个；浏览器侧 store 不得单独充当 primary。 |
| `COMBO-04` | 拓扑 `hasServer=false`（client-only） | 选择中必须有 `port=store`、`kind=primary`、`requires.browser=true`、tags 含 `writable` 的浏览器本地可写 primary，至少 1 个。 |
| `COMBO-05` | 拓扑 `hasServer=true`（服务端拓扑） | 选择中必须有 `port=store`、`kind=primary`、`requires.browser=false`、tags 含 `writable` 的服务端可写 primary，至少 1 个。 |

### 选择流程
1. 项目声明拓扑（第一段）与载体（第二段）→ 取该载体 provides。
2. 候选实例逐一过 ② 兼容性检查；`compatible` 候选内按项目配置/优先级选定。
3. `unknown` 候选：先核实宿主能力（补 provides 事实）再入装配；`incompatible` 不得装配。
4. 选定集合再过 ③ 组合规则；违反任一规则（如本地口令认证无可写 store、outbox 无事务/版本 primary）不得装配。
5. 换存储/认证/邮件通道 = 换实例 + 过同一兼容性检查与组合规则；业务代码零改动。

### 不支持
- 跨载体不保证原样可移植；static 载体不装配应用根；无状态形态不假设本地 FS 与长驻进程。
- 兼容性结论与组合判定不手写进契约/适配器目录；结论由规则按 `provides ⊇ requires` 与组合规则算出，门禁校验。
