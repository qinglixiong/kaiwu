**状态更新（2026-12-26）：superseded by ADR-0071。** “所有可运行资产收编平台仓库 projects/”不再是目标。现有 projects/ 保留为参考/验证样板，商业产品独立仓库；不授权批量拆仓或删除。

---

# ADR-0013 · 全部可运行资产收编 projects/ 标准项目（standalone 运行时 + 验收台项目化 + example 只留证据）

- 状态：superseded
- 日期：2026-12-21
- deciders：用户（「验收台项目里还欠着的其他东西，这些都应该按照标准的结构来了」「全部迁成 projects/ 标准项目」）＋治理 AI
- next_review_due：2027-06-21
- 关联：ADR-0012、`shell.config.mjs`、`启动.mjs`、`archive/legacy-platform/host/C05_composition_root/src/app/`、`projects/{admin-demo,admin-scaffold,cooladmin,console}`、`example/`、S30 执行卡

## 背景

S29 立起 `projects/` 产品项目区与统一入口，但只收编了驾驶舱与商城前台；验收台（8787 独立入口）、三个演示（example/admin-demo 8788、admin-scaffold 8790、absorb-cooladmin/run 8791）仍各有 server.mjs 与端口，`example/cockpit` 是与 `projects/cockpit` 重复的旧存档，驾驶舱种子里还留着「后台能力清单 → projects/admin-scaffold · 待迁入 projects/」。用户指出：既然统一装配与标准结构已立，验收台和其他欠着的遗留物也必须按标准结构来，否则仓库仍有散落的隐藏项目、边界不清晰。

## 决策

1. **projects/ 成为唯一可运行项目区**：产品、示例演示、验收台全部放进 `projects/<id>/`，一份标准目录/声明/测试/门禁，不再有第二套入口。
2. **项目规范增加 `runtime` 两形态**（同一套标准结构，不分两套规范）：
   - `host`（默认）：`server.mjs` 导出 `{seed, actions}`，页面 `view.mjs` 由 C05 五区外壳 SSR 渲染（cockpit、storefront）。
   - `standalone`：`server.mjs` 导出 `{ handler(req,res,ctx) }`，`assets/` 放自带客户端界面；C05 宿主在统一域名下按 `/<id>/` 前缀转发（`entry:"/<id>/"` 必有），不走宿主登录、不套壳，保留各自原登录页与像素级界面（admin-demo、admin-scaffold、cooladmin、console）。禁止项目自己 `createServer/listen` 或另占端口。
3. **静态资源新增约定条目 `assets/`**；项目引用边界补充允许 `node:` 标准内建（服务端/测试用），仍禁止裸第三方包、相对导入逃出项目根、项目互引；`检查项目.mjs`（R-PROJ-01）同步守 runtime/entry/extraLayers、standalone 无 `createServer/listen`、`example/` 不得有可运行 `server.mjs`。
4. **验收台项目化为 `projects/console`**：生成源与唯一产物仍留在 `archive/legacy-platform/developer-portal/J10_console`（83 层之一，不复制产物）；`projects/console` 按标准项目结构声明（project.json／modules／pages／server.mjs handler 读取 J10 `out/index.html`／tests），`extraLayers:["developer-portal/J10_console"]` 让交付构建带上必需治理层。`启动.mjs` 新增 `console` 与 `demo` 剖面；`打开验收台.command` 改为 `KAIWU_OPEN=1 node 启动.mjs console`，统一在同一地址的 `/console/` 访问。
5. **示例迁入标准项目**：`projects/admin-demo`、`projects/admin-scaffold`、`projects/cooladmin`，各自带 `project.json`、`modules/business/app/pages/*` 功能页声明、`server.mjs` handler、`assets/`、`shared/`、`tests/`、`README.md`；客户端 API/资源改相对路径适配 `/<id>/` 前缀；核心逻辑相对引用改 `#d09/#d01` 公开面。
6. **example/ 降为纯证据区**：只留不可运行的内化证据与映射/契约文档（`absorb-headless`、`absorb-cooladmin/{映射方案,表现契约,evidence}`、`admin-scaffold/映射方案.md`）；删除与 `projects/cockpit` 重复的 `example/cockpit` 旧存档（历史由 Git 跟踪）。
7. **C05 宿主扩展**：`discover` 读出 runtime/entry/extraLayers；`server.mjs` 在登录前按 `/<id>/` 转发给 standalone handler，并新增公开静态路由 `/framework/a10/*`（从 A10 目录安全读取，供消费外观套的独立项目取用）；`shell.mjs` 项目切换对 standalone 用 `entry`；`build.mjs` 支持 `extraLayers`。宿主仍不认识任何具体项目名。

## 后果

- 正面：仓库只剩三类清晰区域——`platform/` 资产、`projects/` 全部可运行项目、`example/` 不可运行证据；只有一个启动入口 `node 启动.mjs` 与一个域名，产品/演示/验收台统一在 `/cockpit…`、`/storefront…`、`/admin-demo/`、`/admin-scaffold/`、`/cooladmin/`、`/console/` 访问；应用地图与 `启动.mjs list` 一次列全 6 个项目；门禁守住“不得再有散落私有入口”。
- 兼容：demo 的登录账号、页面文案、像素级样式与 API 路径语义不变（仅根路径前缀化/相对化）；验收台单页产物仍由 J10 唯一生成，不复制。
- 代价：演示与验收台以 standalone 方式挂载，不共享宿主登录与五区外壳（它们本就自带登录或独立控制台）；演示服务端仍是内存态/示例级，不升级为生产后端；`runtime: standalone` 的页面声明用于应用地图与功能索引，不参与宿主 SSR 路由。

## 考虑过的选项

- **A. 保持 8787/8788/8790/8791 多端口，只清文案（未选）**：隐藏项目与边界模糊仍在，用户明确要求按标准结构收编。
- **B. 把演示/验收台硬改成 host SSR 项目（未选）**：三套像素级客户端界面与 GSAP 可视化需要重做承载，验收台单页体积与只读生成模型也不适合 SSR，风险与收益不成比例。
- **C. 保留在 example/，仅补标准声明（未选）**：用户明确选择「全部迁成 projects/ 标准项目」；且 example/ 混放可运行服务会让“可运行项目都在 projects/”这条规则出现例外。
- **D. 两形态标准（已选）**：`projects/` 一项目一目录同一套规范，host 用 SSR、standalone 用 `/<id>/` 前缀挂载，既满足结构统一与单入口，又保留既有界面和功能。
