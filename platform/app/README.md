# Kaiwu 统一应用骨架（platform/app）

> 第二层：唯一应用入口与装配（composition root）。只负责五区 Shell 装配、全局导航、路由、Tabstrip、Right Overlay、Bottom 状态与模块注册；不实现业务页面，不复制平台基础能力。

## 三层边界（ADR-0077）

| 层 | 位置 | 职责 |
|---|---|---|
| 第一层 平台基础能力 | `platform/frontend/**`、`platform/public/**`、`platform/tools/**` | 令牌、主题、五区 Shell 契约、组件、图标、绑定、公开契约、CLI |
| 第二层 统一应用骨架 | `platform/app/**` | 唯一入口、Shell 装配、导航/路由/标签/Overlay/状态、模块注册 |
| 第三层 Kaiwu 业务模块 | `platform/modules/<module>/**` | 工作台、Studio、Workspace、Projects、Assets（含应用内工作台）、后续 AI/部署/组织/设置 |

- 驾驶舱（cockpit）只作应用组织方式与平台资产消费参考，不迁入业务模块、业务数据或局部样式副本。
- 用户通过 Kaiwu 创建的产品保持独立仓库、独立 Git、独立部署，不成为 `platform/modules/` 下的模块。

## 运行

```bash
kaiwu app [--workspace <工作区目录>] [--port 4319] [--host 127.0.0.1]   # npm 安装的 CLI 包
node kaiwu.ts app [--workspace <工作区目录>] [--port 4319] [--host 127.0.0.1] [--render-mode ssr|csr|static]   # 平台仓库开发态
node kaiwu.ts export [--workspace <工作区目录>] [--out dist/static] [--layout console|topnav] [--route <routeId>]  # 构建期导出静态页面
```

宿主侧契约以 [ADR-20261230 应用装配契约](../governance/decisions/adr/ADR-20261230-应用装配契约.md) 为准（本 README 只写实现现状与操作命令）。

渲染时机由**应用形态声明**决定，不写死：profile 的 `renderMode` 缺省 `ssr`（首屏服务端渲染 + 客户端接管），`csr` 只出壳、页面数据走 `/api/data`，`static` 由 `kaiwu.ts export` 在构建期把每个路由渲染成 `/<route 目录>/index.html`，只带标记与样式、不挂客户端入口。链接形态同一口径（ADR-20261230 D4）：`appHref(ctx, routeId, params)` 一律产出目录路径 `/route 目录/`（可带查询串），三种形态同一地址；服务端按同一路径规则分发，静态产物由目录索引承接；客户端用 `pushState`/`popstate` 接管页内跳转，`#/routeId` 只作为旧链接的一次性重定向入口。静态导出覆盖**路由默认态 + 路由声明的视图状态**：路由模块可选实现 `states(ctx)`，返回 `RouteViewState[]`（id 即状态目录名），导出器据此为每个状态渲染一页（如资产详情 `?asset=` 落到 `/assets/catalog/asset-<资产>-<故事>/`），并在构建期建索引 `ctx.staticStates`，`appHref` 命中索引就产出状态目录、参数退化为普通查询串。作用等价于生态里的 `generateStaticParams`（Next.js）/`getStaticPaths`（Astro）：状态是**声明**，不是枚举页面代码。

资产中心的预览同理：`previewHref(ctx, asset, storyId, {theme, end})` 是预览链接的唯一出口，ssr/csr 回落到预览宿主路由 `/assets/preview/<asset>?...`，static 命中 `ctx.staticPreviews` 索引落到已导出的预览目录（导出器把每个资产的可渲染故事的「主题 × 端」组合都落成页面，并复制同一个 `preview-client.js` 供其接管交互）。因此静态站点里资产详情页的 iframe 不需要任何服务端。

- 工作区/项目核心 `tooling/workspace/manager` 是 Kaiwu 自身的本地领域能力，统一应用（上下文/工作区解析）、Studio 内核与根 CLI `workspace`/`project` 共用同一份实现并随 `kaiwu-cli` 分发；它不作为 Kaiwu 创建出来的产品运行依赖。
- 统一应用随 `kaiwu-cli` 发布包一体分发：发布态由 `bin` 装配 bundled adapter 后调用 `server.ts` 的 `runAppCli`，前端资产、模板、Profile 与资产目录取自包内 `resources/`；开发态由 `dev-entry.ts` 装配平台 adapter，默认读仓库相对位置。
- 默认只监听 `127.0.0.1`，无账号、无云端依赖（Local 模式）。
- 工作区解析：`--workspace` → `KAIWU_APP_WORKSPACE` → 当前目录向上查找 → 同级 `../Kaiwu`。
- 页面按当前布局的驾驶舱资产栈顺序加载 10 份样式：公共 9 份（`tokens/cockpit-tokens/{tokens,base,texture,shell-geometry.generated}.css` → `themes/cockpit-theme/appearance/theme.css` → `primitives/base-primitives/{surface,button,row}.css` → `icons/svg-icons/appearance/icon.css`）+ 布局壳样式（`console` → `/assets/shell.css`，`topnav` → `/assets/topnav-shell.css`），经 `/assets/*.css` 只读路由提供；不复制令牌、几何与壳样式。

## 组成

| 文件 | 职责 |
|---|---|
| `types.ts` | 上下文、模块、页面结果与渲染器类型（模块契约）：`view` / `ModulePageResult.view` 用 `unknown` 装视图节点；`AppRenderer` 是框架薄绑定端口（`framework` / `render` / `hydrate` / `icon` / `layout` / `notice` / `group` / `clientEntry`）；`ShellLayoutBinding` 声明 `layoutId` / `framework` / `navigationModel` / `shellModel` / `shell` 与可选槽位预检，`AppContext.renderer` 按框架注入 |
| `context.ts` | 从真实本地数据装配上下文：工作区状态、项目、Studio 规划草稿、已建项目上下文、资产目录、模板、Bottom 状态输入 |
| `links.ts` | 链接口径：`routePath` / `resolveRoutePath` / `specHref` / `appHref` 只产出目录路径（静态命中状态索引时落到状态目录），页面内链接用可序列化的 `RouteLinks`+`linksHref` 下发给视图；页面与外壳都不拼 URL |
| `registry.ts` | 模块注册与统一导航解析：静态 `navigation` + 动态 `navigationFor(ctx)` 合并，按 `kaiwu.navigation/1` 过滤、计算激活路径、导航根、局部导航与面包屑；Bottom 状态聚合（`deriveBottomStatus`） |
| `shell.ts` | 槽位组合根：读取布局 `appearance/capabilities.json`（`kaiwu.shell-slots/1`）、校验声明、从模块页面需求生成项目 Profile、对目标布局执行切布局预检，并解析区域/断点下的槽位绑定 |
| `render.ts` | 唯一 Render Pipeline：无 React/Vue 直绑、无 `layoutId` 分支；模型经布局绑定的 `navigationModel`/`shellModel` 装配，槽位预检走绑定声明，节点经 `ctx.renderer` 序列化并交给 `document-envelope.ts` 产出完整文档；`renderShellDocument` / `renderShellDocumentCached` / `renderNavigationUpdate` 均为异步（后两者经 `memoizedAsync` 走 fs-track 依赖缓存，key 含框架名）；`clientScript: false` 时不产出应用载荷与 `/client.js`（静态导出用） |
| `document-envelope.ts` | 统一 Document Envelope：平台壳、静态导出与产品 `product-host.ts` 共用的唯一 HTML 文档拼装（`<!doctype html>`、样式表、内联 CSS、载荷注入、脚本与 `inlineJson`），不读占位模板 |
| `renderers/` | 渲染框架的并列位：`index.ts` 是 `RENDERERS` / `DEFAULT_RENDERER` / `DEFAULT_APP_RENDERER` / `appRendererFor()` 登记表；`react/` 与 `vue/` 均已 `available`（各自实现 `AppRenderer` 与 `shell-bindings.ts` 布局绑定表），`vue/renderer.ts` 经 `vue/server-renderer` 真实序列化；加一家＝新增目录并在登记表加一行，注册表、页面契约与管线不改 |
| `clients/` | 客户端运行时的并列位：`index.ts` 是 `CLIENT_RUNTIMES` ＋ `availableClientRuntimes()` 登记表（`react` 与 `vue` 均 `available`）；无头状态、页签与路由逻辑收敛在 `shell-controller.ts`，`react/app.ts` 与 `vue/app.ts` 为各自框架薄绑定（Vue 对未登记原生 Vue 视图的页面走 `/api/page` 片段兜底） |
| `shell-adapters/` | 外壳适配器的并列位：`index.ts` 是 `SHELL_ADAPTERS` ＋`resolveShellAdapter()` ＋ `availableShellAdapters()`（对应契约 `shell-slots` 的 `adapter: native / web-component / iframe`）；`native/` 已接线（槽位直接进文档 DOM），`web-component/`、`iframe/` 是保留位，布局声明选到即装配失败；加一类＝新增目录并在登记表加一行 |
| `tests/registry-positions.test.ts` | 结构位守卫：渲染器 / 渲染形态 / 客户端 / 宿主 / 外壳适配器五张登记表与并列目录双向对齐，登记了没目录、有目录没登记都红 |
| `hosts/` | 宿主运行时的并列位：`index.ts` 是 `HOST_RUNTIMES`（`node-http` 长驻、`static-export` 非长驻、`worker` 保留位）＋ `availableHostRuntimes()`；两家已接线且实现都在自家目录里——`node-http/server.ts`（HTTP 服务与 `runAppCli`，由 `dev-entry.ts` 与发布包启动器调用）、`static-export/export.ts`（`exportStatic`，构建期写目录索引，CLI 与测试直接消费）；保留位 `createWorkerHost()` 抛错、签名先定死；加一家宿主＝新增同级目录并实现同形状服务入口 |
| `render-modes/` | 渲染形态的并列位：`ssr` / `static` / `csr` 各自成目录并声明 `emitsPageMarkup` 与 `usesStaticIndex`，`index.ts` 汇总为 `RENDER_MODES` 并给出 `DEFAULT_RENDER_MODE`；`render.ts` 与 `links.ts` 只读登记，不再比较形态字符串 |
| `app-shapes/` | 应用形态组合表：`APP_SHAPES` 按 `renderMode:framework` 二维键登记 6 个组合（`ssr`/`static`/`csr` × `react`/`vue`，均 `available`），`resolveAppShape(renderMode, framework = 'react')` 换出四个维度的条目并校验不变量——static 必配非长驻宿主、其余必配长驻宿主、客户端与渲染框架必须同一家、只能用 `available` 的位；错配即抛错不降级。`loadAppContext` 装配前先解析形态；加一种形态＝`render-modes/` 加目录并在组合表加一行 |
| `clients/react/index.ts` | 统一应用客户端入口：读 `window.__KAIWU_APP__`，用与首屏同一套布局绑定 `createRoot` 根接管页签（打开/激活/关闭/全部关闭）、主题（`html[data-theme]` + `localStorage`）、目录路径路由（`pushState`/`popstate`、拦截页内链接、旧 hash 深链重定向）与右浮层（`/api/overlay` 取数据后按 `kind` 用同一份浮层视图渲染，外壳模型只拿节点）；页面一律经 `/api/data` 取数据、用同一份视图渲染（外壳只接受页面节点，不接受页面 HTML 字符串）；`/api/page` 只作为服务端页面片段出口（无客户端场景与测试） |
| `clients/react/page-host.ts` | 页面宿主组件：轻提示（`kw:toast`）、`[data-tip]` 悬浮提示、`[data-copy-prompt]` 复制、`form[data-kw-post]` 提交与诉求确认（向 Dialog 发 `kw:dialog-open`）；节点由组件持有，不直接改其他 React 子树 |
| `clients/react/previews.ts` | 资产预览组件：工作台画布缩放/放大/刷新与端、主题选择（选择只改 URL，页面按数据重渲染）、槽位目录筛选、总览画布缩放与区域贴片（portal 渲染进 `[data-aw-ov-overlay]`）、总览层级选择（`kw:tabs-change` / `kw:cascade-change` → URL） |
| `dev-entry.ts` | 开发态入口（仅仓库内使用，不进发布包）：装配平台适配器后调用 `hosts/node-http/server.ts` 的 `runAppCli` |
| `hosts/node-http/server.ts` | Node HTTP 宿主实现：本地 HTTP 服务与 `runAppCli`（开发态与发布包共用）：`/?layout=console\|topnav`（非法布局 400）、`/assets/*.css`（资产样式路由表）、`/assets/preview/:assetId?story=&theme=&end=`（通用资产预览宿主，`end` 为 desktop/tablet/mobile）、`/api/context`、`/api/page?route=&layout=&...`（服务端页面片段：同一棵 React 树序列化为 HTML，供无客户端场景与测试）、`/api/navigation?route=&layout=&...`（导航片段）、`/client.js`（统一应用客户端入口包）、`/preview-client.js`（资产预览客户端入口包），两者共用 `sendClientBundle`：开发态按需构建、发布态取打包产物 `resources/app/{client,preview-client}.js`、`/api/overlay?kind=&resourceId=`（浮层数据，客户端按 `kind` 登记同一份视图）、`/api/health`、Studio 写入 API（`/api/studio/drafts`、`/api/studio/drafts/<name>/plan`、`/api/studio/drafts/<name>/approve`、`/api/studio/drafts/<name>/create`） |
| `assets.ts` | 统一资产样式路由表（`ASSET_ROUTES`）与 `layoutId → 壳样式栈` 映射（`layoutStylesheets(layoutId)`，`console` / `topnav`），供渲染与 HTTP 服务共用 |
| `page-requirements.ts` | 页面需求派生：从模块注册（`KAIWU_MODULES` + `buildShellProfile`）得到"每个页面要求哪些语义槽位、叫什么名字"，供资产中心反向显示使用方与切壳缺位 |
| `showcase/model/projection.ts` | 声明投影：读取槽位契约、各外壳 `appearance/capabilities.json`、组件/主题 manifest、品牌声明，并按调用方传入的页面需求一并投影 |
| `showcase/model/facts.ts` | 事实槽：把各类资产换算成事实位，是唯一知道声明字段名的一层；事实位按资产类别分开声明（槽位/槽位卡片/外壳/组件/主题/契约各自必须带齐），构造期缺字段直接类型报错 |
| `showcase/react/blocks.ts` | 区块与视图登记：只吃事实位渲染 12 类区块，`ASSET_VIEWS` 登记每类资产启用哪些区块；`renderAssetView` 供页面装配 |
| `showcase/model/glossary.ts` | 展示词典：把声明里的枚举翻成人话，缺词原样回显；新枚举值只需补一条 |
| `showcase/preview-renderers.ts` | 预览渲染框架登记：`PREVIEW_RENDERERS` 按框架登记工厂表（`react` 可用、`vue` 保留位），`previewFactoriesFor(framework)` 按名取、保留位与未登记名字即抛错；`showcaseCatalogViews` / `renderShowcasePreview` 的框架参数由此解析，换框架只加一行 |
| `showcase/react/factories.ts` | 资产 id → 平台侧预览渲染适配器（React 一家）；换框架＝在 `showcase/<framework>/` 补同形状工厂表并在 `preview-renderers.ts` 登记一行，资产声明不改 |
| `showcase/vue/index.ts` | Vue 预览渲染适配器保留位：`createVuePreviewFactories()` 签名先定死，被调用即抛错 |
| `showcase/index.ts` | 通用资产体验中心：按 `manifest.preview` 发现 stories、校验预览描述（多端 `ends`、六层 `category`、故事 `props.slots`），汇总应用内工作台视图，按资产 id 调用平台渲染适配器 |
| `showcase/model/preview-document.ts` | 预览文档信封：样式表 + sprite + `<div id="preview-root">` 首屏标记 + 转义序列化的 `window.__KAIWU_PREVIEW__` + `/preview-client.js`，与统一应用同一套「服务端出标记、框架接管」形态 |
| `clients/react/preview.ts` | 资产预览客户端：读 `window.__KAIWU_PREVIEW__`，按 `layout` 选 console/topnav 绑定 `createRoot(#preview-root)`，主题按钮改文档 `data-theme` 并重算顶栏动作文案与按下态 |
| `showcase/react/components.ts` | 组件预览适配器：结构一律由组件公开绑定出标记（`Button()`/`Table()`/`Input()`/`Select()`/`Dialog()`/`Tabs()`/`CascadeDropdown()`），需要交互的样例包一层 `data-kw-mount`（带可序列化 props），由 `/preview-client.js` 用同一个绑定接管，不内联任何行为脚本 |
| `showcase/react/console.ts` | Console 布局的平台预览渲染适配器：装配演示模型、图标 sprite、资产样式栈与主题交互，按 `end` 输出对应端独立 HTML（手机抽屉故事由模型声明 `narrow + drawerOpen` 默认展开） |
| `showcase/react/topnav.ts` | topnav 布局的平台预览渲染适配器：装配顶栏演示模型、分组菜单与规划/禁用状态、图标 sprite、顶栏壳样式栈与主题交互，按 `end` 输出对应端独立 HTML（手机抽屉故事默认展开） |
| `html.ts` | HTML 转义与通用片段 |

## 已挂载模块（`platform/modules`）

| 模块 | 路由 | 页面 | Overlay |
|---|---|---|---|
| workbench 工作台 | `workbench.home` | 真实工作区概览、最近项目、下一步 | — |
| studio 创建应用 | `studio.start` | 需求 → 技术规划草稿（产品范围、模块/目录、验证、分步推演）→ 用户显式批准产品决策 → 按规划创建独立项目（复用 `platform/studio-core` 内核） | — |
| workspace 工作空间 | `workspace.overview` | 工作区标识、成员表、诊断 | — |
| projects 我的项目 | `projects.list` | 项目列表（真实数据） | `inspector`：项目详情 |
| assets 资产中心 | `assets.catalog` | 资产体验中心声明投影工作台：通过 `navigationFor` 声明主导航子树（主题令牌 → 槽位目录 → 应用外壳 → 页面模板 → 业务区块 → 基础组件 → 契约与绑定），每类资产由 `showcase/react/blocks.ts` 的区块清单装配（声明 → 事实槽 → 区块三层），页面模板已建类型（列表页）挂活样例、其余类型与业务区块标待建；外壳内保留多端故事预览与能力资产目录 | — |

## 当前边界（未完成项）

- 只有 Local 模式；Hosted/Hybrid、账号与权限、Remote Runtime Node 未接入（Bottom 如实显示 Runtime 离线）。
- Studio 规划草稿由基线规划生成器给出结构化技术规划；AI 技术主控可替换为定制规划，但尚无内嵌模型对话与可视化手工编辑计划界面。
- 分步推演视图按里程碑顺序展示切片、验收条件与 `task-<id>` / `acc-<id>` 状态（投影由 `platform/studio-core/core.ts` 的 `studioMilestoneProgress` 统一给出，统一应用 Studio 模块使用同一份）；契约目前只要求 `slice` / `acceptance` 非空，验收是否可机器判定尚未定义，页面只展示原文与状态、不自行判定通过。
- 任务/AI 协作/部署运营/组织设置模块尚未建设；底部状态中的任务与健康为真实空值。
- 项目级布局偏好持久化 UI 尚未建立；当前由 URL `?layout=console|topnav` 选择布局，布局值复用组合根预检与装配路径。

## 项目创建规则（Studio）

- 草稿信封 `kaiwu.studio-draft/1` 同时保存产品上下文（`project-context.json` 格式）与 AI 技术主控维护的技术规划 `kaiwu.studio-plan/1`；技术规划不冒充用户批准。
- 只有完成用户显式产品决策批准且技术规划通过校验，才允许创建项目。
- 技术规划由 Studio 内核声明的 `PlanProposer` 端口产出，默认适配器是基线生成器；AI 技术主控可 `POST /api/studio/drafts/<name>/plan`（JSON `{"plan": …}`）提交 `source: "ai"` 的定制规划，校验通过后替换基线规划并重建里程碑任务与验收条目，被移除且未验收的旧里程碑一并清理。提交端点本身不调用模型，接入模型属独立授权门。
- 创建时把规划写入 `kaiwu.project.json` 的 `modules`、`locations` 与 `metadata["kaiwu.studio"].plan`，按规划创建模块目录及入口骨架，并把里程碑任务与验收写入 `project-context.json`；生成的 `AGENTS.md` 追加“先规划后编码”规则。
- 兼容旧草稿（裸 `project-context.json`）：读取时补齐基线技术规划；旧项目不会被追溯判失败。
