# Deployment 契约（D08 端口 · 宿主能力声明 × 适配器选择规则）

状态：新增（S65-CONTRACT；两轴口径，与 GV-1 部署特性矩阵对齐）
一句话：部署形态只决定「代码跑在哪、怎么被调用、宿主给了什么能力」；不决定数据存哪、谁来认证。形态与适配器的配对由兼容性检查选定，不在本契约写死。

## 事实基线与口径
- 六形态唯一事实源：`host/C05_composition_root/src/deployment.mjs` 的 `DEPLOYMENT_KINDS` / `DEPLOYMENT_PROFILES`；形态模板规则：`delivery/I05_deploy/kinds/<形态>.yaml`。
- 热铁盒（hotbox）基线，来源：热铁盒官方文档 / 官方 FAQ，2026-12-23 口径：
  - 静态 CDN 托管 + 自动部署（CLI / GitHub / GitLab / Gitee 推送）+ 自定义域免费 HTTPS；
  - 云函数支持 PHP / Node.js / Python（`.node.js` 文件形态）；
  - 内置 KV 数据库（Database 类，值只能是字符串，≤65535 字符）；
  - 官方 FAQ 明确支持 WebSocket 长连接；
  - **未核实（记 `unknown`，不许猜）**：函数出站 HTTP/TCP 是否开放；函数超时/内存/包体积上限；能否用 npm 依赖；是否有定时触发。
- 旧 headless-shell 热铁盒契约中「不支持 WebSocket / 不支持长驻 / 不支持定时」是当时记录，不作为新事实；本仓口径以上述基线为准。

---

## 第一段 · 宿主能力声明（provides）

每个形态声明宿主提供哪些能力。取值：`true`（已核实提供）/ `false`（已核实不提供）/ `unknown`（未核实，不许猜）。能力维度与 GV-1 矩阵 provides 键集对齐：`processModel`、`persistentFs`、`outboundHttp`、`outboundTcp`、`websocket`、`cronTrigger`、`npmDeps`、`browser`、`platformApi`、`nodeSqlite`、`runtimeNode`、`staticAssets`、`envInjection`、`limits`。

### static · 静态托管
- `processModel`：`none`（无服务端进程）
- `persistentFs`：`false`（运行时无文件系统；产物整目录托管）
- `outboundHttp`：`false`（运行时代码不出站；客户端侧请求由浏览器发起，不属宿主出站）
- `outboundTcp`：`false`
- `websocket`：`false`（无进程承接长连接）
- `cronTrigger`：`false`（无进程可挂定时）
- `npmDeps`：`false`（运行时无依赖；构建期依赖在 CI / 本地构建链）
- `browser`：`true`（纯客户端包，跑在用户浏览器）
- `platformApi`：`false`（无宿主平台专有 API 可接）
- `nodeSqlite`：`false`（运行时不启动 Node，无内置 SQLite）
- `runtimeNode`：`none`（运行时不启动 Node）
- `limits`：只承载纯客户端项目；无服务端会话/存储/邮件；发布=整目录覆盖上传，回滚=重传旧版本目录。
- `staticAssets`：整目录上传静态站点 / CDN（`index.html` + `chunks/` 同源分片）。
- `envInjection`：构建期注入（进入客户端包，对用户可见；密钥不得注入静态包）。
- 验证命令：`http-401-ok`（未认证返回 401，见 `kinds/static.yaml`）。

### paas · 托管平台（Vercel / Netlify / Render / Zeabur 类）
- `processModel`：`always-on`（平台按需 / 常驻启动应用根）
- `persistentFs`：`unknown`（平台文件持久性因平台而异，未核实不猜）
- `outboundHttp`：`unknown`（平台出站策略未核实）
- `outboundTcp`：`unknown`
- `websocket`：`unknown`（平台长连接支持未核实）
- `cronTrigger`：`unknown`（平台定时任务 / Job 支持未核实）
- `npmDeps`：`true`（平台构建期安装项目依赖；具体锁文件策略以平台为准）
- `browser`：`unknown`（应用根是否含浏览器包按项目，未核实统一口径）
- `platformApi`：`unknown`（平台专有 API 范围未核实）
- `nodeSqlite`：`unknown`（运行时 Node 版本与内置 SQLite 可用性未核实）
- `runtimeNode`：`unknown`（运行时 Node 版本由平台选择，未核实）
- `limits`：端口/实例规格/探针由平台管理；构建与回滚由平台负责（切回上一 deployment）；环境变量平台侧注入。
- `staticAssets`：平台静态目录 / CDN 分发。
- `envInjection`：平台侧环境变量 / Secret 注入进程。
- 验证命令：`http-200`（见 `kinds/paas.yaml`）。

### vm · 整机自托管（主机 + systemd + nginx/Caddy）
- `processModel`：`always-on`（常驻 Node 进程）
- `persistentFs`：`true`（本机磁盘）
- `outboundHttp`：`true`（整机网络栈出站）
- `outboundTcp`：`true`
- `websocket`：`true`（长连接经反代承接）
- `cronTrigger`：`true`（systemd timer / crontab）
- `npmDeps`：`true`（本机安装项目依赖）
- `browser`：`false`（常驻服务端进程，不依赖浏览器侧环境）
- `platformApi`：`false`（无宿主平台专有 API）
- `nodeSqlite`：`unknown`（取决于主机安装的 Node 版本，未核实）
- `runtimeNode`：按主机安装版本（实例在部署清单声明具体版本）
- `limits`：默认停服重启、无灰度；回滚=检出旧提交→重建→重启；有数据库先声明迁移顺序与备份；端口被占用报错拒绝，不杀外来进程。
- `staticAssets`：本机 Web 服务器目录（nginx/Caddy 静态根）。
- `envInjection`：systemd unit 环境 / 本机 env 文件（凭据入 `.local`，不入 Git）。
- 验证命令：`http-200`（见 `kinds/vm.yaml`）。

### container · 容器（Compose / K8s / Cloud Run）
- `processModel`：`always-on`（镜像内常驻进程）
- `persistentFs`：`unknown`（容器可写层不持久；持久化须挂卷或外置库；按部署声明判定）
- `outboundHttp`：`true`（容器网络出站）
- `outboundTcp`：`true`
- `websocket`：`true`（网关/探针支持长连接）
- `cronTrigger`：`unknown`（编排器 CronJob 视平台而定）
- `npmDeps`：`true`（镜像构建期安装依赖）
- `browser`：`false`（常驻服务端进程，不依赖浏览器侧环境）
- `platformApi`：`unknown`（编排平台专有 API 范围未核实）
- `nodeSqlite`：`unknown`（取决于镜像内 Node 版本，未核实）
- `runtimeNode`：镜像内声明版本
- `limits`：状态数据必须挂卷或外置数据库，不得只写可写层；探针不通过不得接流量；滚动更新默认，关键服务蓝绿；回滚=回退镜像 tag。
- `staticAssets`：镜像内静态目录 / 对象存储 / 卷。
- `envInjection`：容器 env / 编排器配置（Secret 挂载）。
- 验证命令：`http-healthz`（见 `kinds/container.yaml`）。

### edge · 边缘（Workers / 边缘函数）
- `processModel`：`request-scoped`（请求级无状态）
- `persistentFs`：`false`（无本地文件系统）
- `outboundHttp`：`unknown`（边缘出站策略未核实）
- `outboundTcp`：`unknown`（边缘运行时 TCP 支持视平台而定，未核实不猜）
- `websocket`：`unknown`（边缘长连接支持未核实，不猜）
- `cronTrigger`：`unknown`（边缘定时触发未核实）
- `npmDeps`：`unknown`（依赖打包方式未核实）
- `browser`：`false`（边缘函数侧，不依赖浏览器环境）
- `platformApi`：`unknown`（边缘平台专有 API 范围未核实）
- `nodeSqlite`：`unknown`（边缘运行时内置 SQLite 可用性未核实）
- `runtimeNode`：`unknown`（边缘运行时版本未核实）
- `limits`：无长驻内存/本地 FS；受限 CPU 时间/内存/子请求数；注意平台 KV/存储绑定与键名/值上限。
- `staticAssets`：边缘静态资源 / CDN 分发。
- `envInjection`：边缘平台绑定 / 环境配置。
- 验证命令：`http-200`（见 `kinds/edge.yaml`）。

### serverless · 函数（Lambda / 云函数）
- `processModel`：`request-scoped`（函数入口形态：请求级无状态，适配器由兼容性检查选定）
- `persistentFs`：`false`（不假设本地文件系统）
- `outboundHttp`：`unknown`（未核实，不许猜）
- `outboundTcp`：`unknown`（未核实）
- `websocket`：`true`（热铁盒官方 FAQ 明确支持 WebSocket 长连接；长连接生命周期与并发细节未核实）
- `cronTrigger`：`unknown`（未核实是否有定时触发）
- `npmDeps`：`unknown`（未核实能否用 npm 依赖）
- `browser`：`false`（函数侧，不依赖浏览器环境）
- `platformApi`：`unknown`（函数平台专有 API 范围未核实）
- `nodeSqlite`：`unknown`（函数运行时内置 SQLite 可用性未核实）
- `runtimeNode`：`unknown`（函数运行时版本未核实；热铁盒函数支持 PHP/Node.js/Python，`.node.js` 文件形态）
- `limits`：冷启动延迟存在；函数级超时/内存/包体积上限未核实，不在契约内写死数值；模块级装配须可复用（只创建一次）；版本+别名切换，回滚=别名指回旧版本。
- `staticAssets`：函数配套静态托管 / CDN。
- `envInjection`：函数平台环境配置 / 绑定。
- 验证命令：`invoke-once`（见 `kinds/serverless.yaml`）。

---

## 第二段 · 适配器选择规则（how adapters are selected + compatibility check）

### 职责分界
- 部署形态只决定：代码跑在哪、怎么被调用、宿主给了什么能力（provides）；**不决定**数据存哪、谁来认证、邮件走哪条通道。
- 数据/认证/邮件等通道由适配器实现 D08 端口；适配器在能力声明（`capability-declaration` 契约）里声明 `requires`（需要哪些宿主能力）。
- 形态与适配器的配对不在本契约写死；C05 装配根按兼容性检查与项目配置接线。装配侧默认值见 `host/C05_composition_root/src/deployment.mjs`，属装配事实源，本契约不复制第二份。

### 兼容性判定（规则计算，不在声明内手写结论）
对「宿主 provides」与「适配器 requires」逐项比对（口径与 GV-1 门禁 `provides ⊇ requires` 一致）：
- 某项必需能力宿主 provides 为 `false` → `incompatible`；
- 某项必需能力宿主 provides 为 `unknown` / 缺省 → `unknown`（宿主能力未核实，不许猜，不得判 `compatible` / `incompatible`）；
- 必需能力宿主全部 `true` → `compatible`；未要求的能力不参与约束。

| 适配器 requires \ 宿主 provides | `true` | `false` | `unknown` / 缺省 |
|---|---|---|---|
| `true`（必需） | `compatible` | `incompatible` | `unknown` |
| `false` / 未列 | `compatible`（不要求即不约束） | `compatible` | `compatible` |

### 选择流程
1. 项目声明部署形态 → 取该形态 provides（本文件第一段）。
2. 候选适配器逐一过兼容性检查；`compatible` 候选内按项目配置/优先级选定。
3. `unknown` 候选：先核实宿主能力（补 provides 事实）再入装配；`incompatible` 不得装配。
4. 换存储/认证/邮件通道 = 换适配器 + 过同一兼容性检查；业务代码零改动。

### 不支持
- 跨形态不保证原样可移植；静态形态不装配应用根；无状态形态不假设本地 FS 与长驻进程。
- 兼容性结论不手写进契约/适配器目录；结论由规则按 `provides ⊇ requires` 计算，门禁校验。
