# 交付包 × 运行位置矩阵（D08 端口 · 轴 A 交付包 / 轴 B 运行位置 / 轴 C 部署单元与发布方式）

状态：新增（S71-TRAITS；2026-12-23 用户追加洞察后建立）。本文件是「交付包后面还有一道运行位置」的契约口径；不改 `ADR-0055` 的 `proposed` 状态，也不改现有拓扑/载体/适配器的默认实现（对齐整改归 S72，见执行卡 `platform/governance/J04_skills/流程/执行卡/S71-项目特性库与全平台对标梳理.md`）。
安全轴配套契约：[`security-projection.md`](./security-projection.md)（信任模型匹配、数据端分级 L0–L3、平台派生授权模型 `local-policy/server-policy/db-rls-policy/token-scope`、R1–R5 与 21 格「权限×认证×数据×运行形态」组合矩阵的平台处理方式 + 风险告知；本矩阵的每条交付/运行位置都必须携带安全轴字段并生成对应风险告知）。
配套契约：[`build-delivery.md`](./build-delivery.md)（构建分段、制品指纹与发布晋升）、[`runtime-portability.md`](./runtime-portability.md)（S71B：常驻/云函数/边缘执行模型差异、开发期可移植红线与三形态验证）、[`deployment.md`](./deployment.md)（拓扑/载体 provides/适配器组合）、矩阵数据 `platform/governance/J02_docs/部署特性矩阵.json`（`kaiwu.deploy-matrix/2`）、实现 `platform/delivery/I01_build/src/artifact-layout.mjs` 与 `platform/delivery/I05_deploy/src/target-plan.mjs`。

**与三层模型的关系**：所有项目开发阶段恒定为前后端分离，部署形态不在开发时选；本矩阵是构建投影层/目标绑定层在“选交付形态与目标平台（六步卡第 4 步，构建时）”的对照与校验表——目标平台画像（`PT-02-04`）据本矩阵生成同源/跨域、CORS、Cookie/Bearer、入口、密钥注入、上传布局与部署单元；开发代码不得按本矩阵写环境/平台分支（`PT-01-03`、`PT-09-11`、`PT-09-12`）；本矩阵中的 function/edge 运行位置还需要满足 `runtime-portability.md` 的数据库/本地盘/定时/状态限制，入口由 `server.mjs`/`handler.mjs` 薄适配生成。

**入口关系**：本矩阵是六步选择卡（小白向导）第 4 步“选交付/构建投影形态与目标平台”的自动对照表——用户只选前端包放哪、后端包放哪，平台按本矩阵推出交付包数、部署单元数、同机/异机、同源/跨域、CORS/令牌与外部数据位置，不要求用户先说“拓扑/载体/交付段”。

一句话：**交付包（构建分段）回答“构建出了几个制品”；部署单元/发布方式回答“怎么上传、分几次部署”；运行位置回答“每个制品实际跑在哪、和谁同源、会话怎么传、外部数据在哪”。三者相关但不等价——热铁盒的静态文件与 `.node.js` 云函数可以同目录一次上传，却在两个不同运行位置；两包同机也可以经反向代理同源。**

## 一、三条轴（先分开，再组合）

### 轴 A · 交付包（构建分段 segment / package）

一次构建产出一个制品（manifest + 指纹 + 分段）；交付包是制品里的构建分段，不直接等于上传单元或机器数。

| 交付包 | 分段 `kind` | 所属拓扑 | 内容 / 入口 | 说明 |
|---|---|---|---|---|
| web 静态包 | `static`（段 `web`） | `client-only` / `full-separated` / `function` / `edge-function` | 静态 HTML/CSS/JS/资源（`segments/web` 或顶层静态产物） | 纯静态前端；可以独立托管，也可与函数同目录上传 |
| server 服务端包 | `server`（段 `server` 或 `api`） | `full-integrated` 的 `server`；`full-separated` 的 `api` | Node 服务端入口（页面/API/认证按拓扑装配） | `full-integrated` 只有这一个包；`full-separated` 的 `segments/api` 是服务端包，与 `segments/web` 同源同指纹但各自独立部署 |
| function 函数包 | `function`（段 `api`） | `function` | `handler.mjs` 函数入口（请求级无状态） | 热铁盒 `.node.js` 等 serverless 载体；不假设常驻进程/本地盘 |
| edge-function 边缘包 | `edge-function`（段 `api`） | `edge-function` | `handler.mjs` 边缘入口 | 受边缘载体 provides 限制（如禁 `nodeSqlite`/`persistentFs`） |
| 桌面壳 / 移动端包 | 仅登记方向，未定稿 | 方向的承载 | 桌面 Electron/Tauri、移动端壳 | 本版不纳入五拓扑定稿；只在特性库/执行卡留方向，不代表现成能力 |

> 外部数据服务（Turso/Supabase/OSS/热铁盒 KV 等）不是本项目构建出来的交付包；它是轴 C/`PT-03-05` 的“外部数据服务位置”，不计入交付包数量。

### 轴 B · 运行位置（runtime placement）

| 代号 | 运行位置 | 含义 | 典型载体/示例 |
|---|---|---|---|
| B1 | `static-cdn` / `object-storage` | 静态托管、CDN、对象存储分发静态文件 | static、对象存储、CDN |
| B2 | `same-host-process` | 与静态文件同机、或同一台笔记本/VM/容器/PaaS 实例里的常驻进程 | full-integrated；full-separated 两包同机两进程 |
| B3 | `remote-host-process` | 异机常驻进程（独立主机/独立域名/独立 VM/PaaS） | full-separated 的 API 放另一台机器 |
| B4 | `serverless` | 云函数 / serverless，请求级执行、无跨请求常驻内存 | 热铁盒 `.node.js`、serverless 载体 |
| B5 | `edge-network` | 边缘网络运行时（Workers/边缘函数） | edge-function 的 `api` 段 |
| B6 | `browser-local` | 浏览器本地（页面与本地数据都在客户端；可由 B1 分发静态包） | client-only + IndexedDB/localStorage |
| B7 | `desktop-shell` | 桌面壳/移动端本地运行时 | 仅登记方向，未定稿 |

### 轴 C · 部署单元与发布方式（deployment unit / release mode）

- **交付包数（segmentCount）**：轴 A 构建出的包数量；按五拓扑固定为 1 或 2。
- **部署单元数（deployUnitCount）**：实际上传/发布/回滚的单元数量；可与包数相等，也可因“同目录一次上传”小于包数，或因同一包部署到多个环境/主机而按环境分别计数。**外部数据服务不计入项目部署单元**，另在“外部数据服务位置”声明。
- **上传方式（coDeploy）**：`same-directory-one-upload`（如热铁盒静态文件 + `.node.js` 同站目录一次上传）/ `same-platform-one-release` / `separate-uploads` / `monorepo-independent`。
- **同机/异机与同源/跨域**：`same-host` 表示两个部署单元在同一台机器（不等于同源）；`same-origin` 由协议+主机+端口决定；`same-host-reverse-proxy` 可在两包同机时通过反向代理获得同源；跨域必须声明 CORS/凭据策略。
- **会话/令牌方式**：`same-origin-cookie`（HttpOnly+Secure+SameSite+CSRF）/ `bearer-authorization` / `cross-site-cookie`（SameSite=None+Secure）/ `stateless-function-token` / `none`。
- **外部数据服务位置**：`browser-indexeddb` / `same-host-db` / `remote-http-api` / `managed-cloud-db` / `cloud-function+KV` / `object-storage` / `none`；由 `PT-03-05` 声明，不由交付包类型推导。

## 二、场景矩阵（至少覆盖 9 个真实场景）

### 2.1 交付包、部署单元与运行位置

| 编号 | 场景 | 拓扑（装配形状） | 交付包（轴 A） | 部署单元 / 上传方式（轴 C） | 运行位置（轴 B） | 是否同机 |
|---|---|---|---|---|---|---|
| S1 | client-only 纯静态本机数据 | `client-only` | 1 个 `web` 静态包 | 1 个静态部署单元；`separate-uploads`（仅一个包） | 浏览器本地 B6；可由静态托管 B1 分发 | 不适用（无服务端进程） |
| S2 | full-integrated 单服务端包 | `full-integrated` | 1 个 `server` 服务端包 | 1 个部署单元；单包一次部署 | 同机常驻进程 B2（页面+API+认证同进程） | 是（同进程同端口） |
| S3 | full-separated 两包同机两进程 | `full-separated` | `web` 静态包 + `api` 服务端包（2 包） | 2 个部署单元；默认分别上传/独立回滚 | B1 静态托管 + B2 同机常驻进程（两个进程） | 是（同机但不同进程） |
| S4 | full-separated 两包异机异地 | `full-separated` | `web` 静态包 + `api` 服务端包（2 包） | 2 个部署单元；分别上传到不同主机/平台 | B1 静态托管 + B3 异机常驻进程 | 否 |
| S5 | function 热铁盒同目录静态+云函数 | `function` | `web` 静态包 + `api` 函数包（2 包，`handler.mjs`） | 热铁盒 `same-directory-one-upload`：静态与 `.node.js` 同站目录一次上传；对外可记 1 个上传单元但内部仍是 2 个交付包 | B1 静态 CDN + B4 云函数（请求级），**不同运行位置** | 目录同站不等于同机/同进程；运行时分离 |
| S6 | function 静态与函数分属不同平台 | `function` | `web` 静态包 + `api` 函数包（2 包，`handler.mjs`） | 2 个部署单元；`separate-uploads`（两个平台） | B1（平台甲）+ B4（平台乙） | 否 |
| S7 | edge-function 静态+边缘 | `edge-function` | `web` 静态包 + `api` 边缘包（2 包，`handler.mjs`） | 默认 2 个部署单元；同一平台可 `same-platform-one-release`，否则分开上传 | B1 静态托管 + B5 边缘网络 | 否（无同机常驻进程假设） |
| S8 | 静态前端 + 外部中心库（TKB-官网式） | 无仓库内常驻服务端：静态前端 + 外部数据服务；TKB 实际用热铁盒云函数承载密钥/API | 纯静态变体：1 个 `web` 静态包；TKB 现用：`web` 静态包 + `api` 函数包（2 包） | 静态包 1 个部署单元（+ TKB 函数包 1 个上传单元）；外部云库/对象存储为外部服务，不计入项目部署单元 | B1 静态托管 + 外部托管库/对象存储（Turso/OSS，远端托管服务）+（TKB）B4 云函数 | 否；外部数据服务位置独立声明 |
| S9 | 本机静态 + 可选云函数备份（家居站式） | `client-only` 为基线，可选扩展 `function` 备份能力 | 核心 1 个 `web` 静态包；可选另加 1 个 `api` 函数包（备份用，不参与核心启动） | 核心 1 个静态部署单元；备份函数可选 1 个部署单元。核心只上传静态包即可用 | 核心：B6 浏览器本地 + B1 静态分发；备份：可选 B4 云函数 | 不适用；备份是否同站按部署声明 |

### 2.2 同源/跨域、会话与外部数据位置

| 编号 | 场景 | 同源 / 跨域（C2） | CORS / 回退 / 域名 | 会话 / 令牌（C3） | 外部数据服务位置 / 关键约束 |
|---|---|---|---|---|---|
| S1 | client-only 纯静态本机数据 | 不适用（无 API） | 无 CORS；静态深链回退由静态托管/文件服务负责 | `none` 或本地口令（不上传服务器） | 浏览器 IndexedDB/本地存储（`browser-indexeddb`） |
| S2 | full-integrated 单服务端包 | 同源（一个地址，页面与 `/api` 同域） | 不需跨域 CORS；需深链回退到入口 | `same-origin-cookie`（HttpOnly/Secure/SameSite + CSRF） | 同机文件/SQLite/同机数据库（`same-host-db`） |
| S3 | full-separated 两包同机两进程 | 推荐 `same-host-reverse-proxy` 同源；也可不同端口跨域 | 同源时无需 CORS；跨域时显式白名单+凭据；深链回退在静态侧或反代配置 | 同源用 Cookie；跨端口/跨域用 Bearer 或跨站 Cookie（须 `SameSite=None; Secure`） | API 进程的同机数据库/文件；不得假设浏览器能读本机文件系统 |
| S4 | full-separated 两包异机异地 | 跨域（独立域名） | CORS 白名单、预检、凭据策略、拒绝清单与回退页必须齐备 | 跨域优先 `bearer-authorization`；Cookie 需显式跨站安全属性 | API 所在主机的数据库/外部库（`same-host-db`/`managed-cloud-db`） |
| S5 | function 热铁盒同目录静态+云函数 | 按实际域名/路由声明：同站目录可能同源；不同函数域名则跨域 | 同源不配 CORS；跨域必须白名单；静态深链回退与函数路径互不吞路由 | 云函数请求级无状态：`stateless-function-token` 或外部会话；不得依赖进程内存 Cookie 会话 | 热铁盒 KV（字符串 ≤65535）或外部库；静态与函数同目录上传不改变运行位置/无状态约束 |
| S6 | function 静态与函数分属不同平台 | 跨域 | CORS 白名单+凭据；静态侧回退、函数侧超时/重试 | `bearer-authorization` 或 `stateless-function-token` | 外部托管库/KV；两平台各自域名与环境变量 |
| S7 | edge-function 静态+边缘 | 同平台通常同源；独立域名则跨域 | 按域名声明 CORS/回退；边缘侧不得假设重定向/文件系统 | 无状态令牌；边缘安全存储（若载体提供） | 边缘外置数据库/托管 KV；禁 `nodeSqlite`/`persistentFs`（见 `deployment.md` 禁引擎） |
| S8 | 静态前端 + 外部中心库（TKB-官网式） | 前端到外部库/对象存储跨域；到同站云函数可能同源 | CORS 白名单；对象存储走私有桶签名/服务端凭证；优先服务端注入密钥，客户端只持公开配置 | Bearer/公开配置 + 服务端密钥 | 外部托管库 Turso、私有 OSS 桶、热铁盒 KV；Turso 属 L0/L1 无 RLS：外部 HTTP DB 服务环境无关（tier-independent，要求 outboundHttp），纯静态直连可运行；按用户/角色控权需要行列级隔离时平台选服务端函数（server-policy）/每用户令牌/BaaS 规则，或出运行环境风险告知由使用人决定；离线/无出站才降级本机集合+local-policy+outbox/数据包；完整矩阵与 R1–R5 见 `security-projection.md` |
| S9 | 本机静态 + 可选云函数备份（家居站式） | 核心不适用；备份经云函数时按同站/跨域声明 | 核心无 CORS；备份失败不阻塞本地核心使用 | 核心无登录/本地口令；备份可用匿名/令牌按需 | 主数据 `browser-indexeddb`；可选热铁盒 KV 备份，单条 ≤60000B、保存防抖、DataPort 抽象隔离 |

## 三、现有一致性核对（S71-TRAITS 审计；S72 整改输入）

| 文件 | 现有口径/字段 | 混为一谈或缺口 | 后果 |
|---|---|---|---|
| `platform/contracts/D08_port/contracts/build-delivery.md` | 第 3 节定义五拓扑分段（web static / server / function / edge-function）与一次构建一个制品；第 8 节挂 TD-0016/TD-0019 | 只覆盖轴 A；没有部署单元数、同目录一次上传、每段运行位置、同源/会话字段；“各自独立部署”容易被读成独立机器/独立域名 | 构建报告能说清包数，不能直接回答“传几次、跑在哪” |
| `platform/contracts/D08_port/contracts/deployment.md` | 拓扑字段 `frontendPairing` = `none`/`same-origin`/`separate`；`full-separated` 写“独立部署与域名、跨域携带凭证”；`function`/`edge-function` 固定 `separate` | 把装配分离（两包）等同跨域/独立域名；缺少同机两进程+反代同源、热铁盒同目录静态+函数可能同源、部署单元数与同目录上传、外部数据服务独立声明 | 同机反代同源与热铁盒同目录场景会被错误归类为跨域 |
| `platform/governance/J02_docs/部署特性矩阵.json` | schema `kaiwu.deploy-matrix/2`：6 载体 provides、5 拓扑、适配器、兼容性/组合规则；COMBO-04 要求 `client-only` 必须有浏览器本地可写 primary | 没有 `deployUnitCount`/`coDeploy`/`runtimeLocation`/同源跨域/`authTransport`/外部数据位置；`client-only` 与“浏览器本地 primary”绑定，无法单独表达“静态前端 + 外部中心库、无本地 primary” | 组合规则无法判断热铁盒/静态+中心库等真实部署；易误判不兼容 |
| `platform/delivery/I05_deploy/src/target-plan.mjs` | `TOPOLOGY_PLAN` 固定：`client-only` pairing none/cors false；`function`/`edge-function`/`full-separated` pairing separate/cors true；`full-integrated` same-origin/cors false；target 只校验 `<形态>/<实例>` | 按拓扑推导 `pairing`/`cors`，无法表达“两包同机但反代同源”“热铁盒同目录同源函数”“同目录一次上传”“几个部署单元/运行位置/会话方式” | 合法场景会被强制标成跨域或两次上传；部署计划没有运行位置字段 |
| `platform/delivery/I01_build/src/artifact-layout.mjs` | 固定五拓扑 `segments` 与 `frontendPairing`；输出 `segments/web`、`segments/api` 等 | 轴 A 分段定义正确；未输出部署单元、运行位置、同源/会话/外部数据位置；没有“同目录一次上传”的表达 | 构建产物与部署计划之间缺一层部署单元/运行位置映射 |
| `platform/contracts/D08_port/README.md` | 只放目录职责说明 | 未列出契约清单；不是缺口主因 | 新读者容易漏读新矩阵 |

**结论**：轴 A（交付分段）已有契约与实现；轴 B（运行位置）与轴 C（部署单元/同目录上传/同源/会话/外部数据位置）目前没有统一建模，且 `target-plan.mjs` 用拓扑硬编码 `cors` 掩盖了 S3/S5/S8/S9 的真实差异。缺口进入 S72 整改卡，不在 S71 改运行时代码。

## 四、与特性库、ADR 的对应

- 轴 A 分段：`PT-09-03`、`PT-09-08`；同目录上传：`PT-09-09`；运行位置：`PT-02-03`；同源/跨域：`PT-01-02`；会话/令牌：`PT-05-04`；外部数据服务位置：`PT-03-05`；组合矩阵基线：`PT-09-10`。
- 本矩阵与 `PT-09-10` 是唯一事实源；画像、执行卡、契约只引用编号/矩阵场景编号，不另写第二套矩阵。
- 关联 `ADR-0055`（proposed）：ADR 后果节已加本矩阵待建/对齐指针；ADR 的五个待拍板问题（首批中心化数据服务、认证形态、SSR 保留范围、迁移顺序、性能预算数字）仍由用户决定，本矩阵不替其拍板。

## 五、契约自身验收判据（S72 起纳入门禁）

1. 部署计划/项目画像必须同时回答轴 A 包数、轴 C 部署单元数（含上传方式）、轴 B 每段运行位置、同源/跨域与 CORS/回退、会话/令牌、外部数据服务位置；任一空缺不得标 `complete`。
2. 至少 9 个场景（S1–S9）有对应测试或契约样例；`full-separated` 必须能分别表达“两包同机两进程”“两包异机异地”；`function` 必须能表达“同目录一次上传但运行位置不同”与“分属不同平台”。
3. 同目录上传不合并运行位置、权限与回滚语义；两包同机不自动推导跨域；跨域必须有 CORS 白名单与凭据策略。
4. `部署特性矩阵.json` 的 `topologies`/`hostingForms`/兼容性规则与 `target-plan.mjs` 的部署计划字段按本矩阵对齐；`artifact-layout.mjs` 如需补字段，必须保留现有分段 id 与内容哈希/指纹口径。


## 六、安全轴：交付/运行位置 × 数据端 × 授权（S71C：平台处理方式 + 风险告知）

> 完整 21 格组合矩阵（平台处理方式：直接支持 / 降级实现（默认不裁功能）/ 需更高档位 / 平台缺口：缺降级配方 + 风险告知）与 R1–R5 规则唯一正本：[`security-projection.md`](./security-projection.md) §三/§四/§3.1。此处只给交付矩阵必须携带的安全轴字段与关键结论，不另写第二套矩阵。

- **每个交付/运行位置的目标画像必须声明**：**能力向量 C1–C9**（计算位置/进程生命周期/持久化与查询/网络可达/跨设备协作/信任边界与密钥/外部真实服务/资源上限/渲染宿主；G0–G6 为预设映射，求解按向量）、信任模型（本机 device-owner / 共享）与 `provides.security`（能否出站、加密垫片能力、能否注入服务端密钥、支持的认证/授权模型：local-realm/local-policy、server-policy、db-rls-policy/baas-policy、token-scope）与数据端 `rowSecurity/credentialScope/tenantIsolation/directFromBrowser/authIntegration`。
- **报告格式统一（S71C 架构对齐）**：构建/交付报告统一为三类——**功能 × 档位实现表**（实现方式 + 保真度 `exact/local-equivalent/deferred/approximated` + 用户可见变化，如“待同步”角标）、**运行环境风险告知**、**平台缺口清单**（哪端口哪档缺实现）；不再有“裁剪清单/需改业务”。
- **结论**：Turso、MySQL HTTP Data API、KV、对象存储、认证 API、任意 REST 等外部 HTTP 服务**环境无关（tier-independent，要求 outboundHttp）**：静态浏览器与 G1–G6 共用同一适配器，不在“能不能跑”设限；L0/L1 无 RLS 只说明没有用户级隔离，需要行列级隔离时平台选服务端函数/每用户令牌/BaaS 规则或出告知由使用人决定；离线/无出站才用本机集合 + local-policy + outbox/数据包；本机单机档 `local-realm + local-policy` 是一等合法实现。
- **平台处理（不做安全硬拒绝）**：R1 = 运行环境风险告知（凭据进入了哪些文件/变量/位置、可用它做什么、后果、使用建议、可选服务端代理/云函数档/RLS 库）；不阻断构建/部署/不强制裁剪/不要求改代码。R2–R4 = 直接支持（静态直连远程 DB/HTTP API 可运行；外部 HTTP 服务环境无关）/ 离线或无出站时降级实现（本机集合+local-policy+outbox/数据包）；R5 会话/授权形态由目标画像生成，禁进程内会话。只有物理上无任何降级配方或用户显式选择部分模块才裁剪/列平台缺口。
- **S8 场景修正**：TKB-官网式 = 静态+热铁盒云函数+OSS+Turso，默认 `server-policy` 服务端裁决（Turso 只存数据）；若项目要纯静态直连远程 DB/HTTP API：可运行；无 RLS 仅说明事实，需要行列级隔离时平台选服务端函数/每用户令牌/BaaS 规则或出风险告知由使用人决定；离线/无出站才改本机集合+local-policy+outbox/数据包。
