# Changelog

本文件记录 Kaiwu 平台仓库中**用户或消费者可感知的变化**。格式参考 Keep a Changelog；版本规则见 [发布与版本策略](platform/governance/standards/发布与版本策略.md)。内部重构流水账不写在这里。

## Unreleased

### 槽位落区改由布局档声明（`kaiwu.shell-slots/5`，破坏性）
- 外壳声明只说「有哪几个常驻容器、能力上允许哪些槽位」（`form.json` 的 `slots` 只留 `{ state }`）；**每个容器按顺序收哪些槽位、落在区首/主体/区尾、谁顶替谁**（`containers` / `degraded`）搬进布局档。同一个搜索槽位在 VS Code 档落菜单栏、在工作台档落工具栏，槽位定义一个字不用改。迁移：`form.json` 删掉槽位上的 `binding` / `degradation` 字段，29 份布局补 `containers` 与 `degraded`；`placementFor` / `slotsInRegion` 去掉 `breakpoint` 参数（断点不再改落区，要换区就换布局档）。
- 合并只有一处实现 `placementsFrom`：应用加载、资产投影、逐档求值都调它，不再三处各写一份；落区推导器（`indexRegions` / `anchorRegion` / `provided` / `degradedTo` / `unsupportedTo`）整套删除。
- 诊断：`absent-in-layout` 归因改为三态 `region-not-in-layout` / `collapsed-to-drawer` / `region-absent-at-breakpoint`（warn）；求值与声明不一致单独记 `evaluation-differs-from-declaration`（error）。
- 布局档新增 `containers`（每个容器收哪些槽位、顺序即位置）与 `degraded`（谁顶替谁），`mainContainer` 仍是唯一的主内容区声明；参数档可单独覆盖 `containers` / `degraded`。
- 真实诊断总数 270 → 141：`absent-in-layout` 153 → 36、`drawer-budget-unknown` 47 → 36、`entry-shortfall` 4 → 3；四条容器结构码（主内容区、几何类别、插入单元）0 条。已知后果（未修，需产品裁决）：窄屏派生几何不画 `rail` / `side`，36 个槽位在 mobile 没有容器，记 `region-absent-at-breakpoint`（warn）。

### 外壳与布局契约 v2：主内容区显式声明、容器几何类别、标准插入单元
- `kaiwu.shell-layout/2`：布局必须显式声明 `mainContainer`（主内容区），平台不再按面积或宽高比替它反推——同一份资产里主内容区宽高比横跨 0.46–1.85，形状推不出身份。校验要求它出现在三档栅格里，参数档没写就继承基线，写了就以自己为准。破坏性：29 份布局 `schema` 升 `/2` 并补 `"mainContainer": "content"`。
- 容器几何类别（`main` / `horizontal` / `vertical` / `square`）与 `containerGeometryOf`：阈值 `SHELL_GEOMETRY_RATIO_T = 1.5` 由 266 个真实容器实例的分布定出（取 2 会让 240 高、390 宽的停靠面板非法），只做形状测量、不赌运行时身份；`SHELL_AXIS_GEOMETRY` 把声明走向映射到横带/竖条，声明与实测相反由诊断器报 `axis-disagreement`。
- 标准插入单元 `SHELL_INSERT_UNIT_PX = 24`：全仓最矮的容器是 22（region-4/5/6 的 `vs-code` 底栏），不足一个插入单元就没有余量摆下一个入口；这三套底栏抬到 24，诊断器新增 `insert-unit-short` 按容器实际行高/列宽报出。
- 诊断器新增四条码：`main-container-missing`（未声明 / 不是本外壳的容器 / 某档没摆出来 / 与 `main` 槽位落区打架）、`main-container-not-largest`（只在面积不是最大时 warn，不硬拦）、`geometry-mismatch`（形态判不出或与声明走向相反）、`insert-unit-short`。现有 6 族 29 套真实资产对四条新码零违规，总诊断数仍是 270 条。

### 布局承载：断点几何、区的滚动归属与窄档抽屉
- 预览按端出几何：`/assets/preview/<form>?end=mobile` 现在真的按手机档求解格子，此前无论选哪一端都按桌面画，三列形态在 390 宽里横向溢出。
- 区的行为写进声明（`kaiwu.shell-slots/2` 新增 `scroll` / `sticky` / `safeArea` / `collapse`）：谁滚（主内容区与侧栏面板自己滚，面板内容再多也不顶走整页）、谁钉边（顶栏与页签带）、谁贴安全区（顶边与底边的区）、到哪一档收成更紧的密度（`icon` 48px / `compact` 200px）。13 种形态的声明逐区补齐。
- 密度档成为槽位内容的信号：同一段导航落在 icon 档的区里就是图标条，落在常规区里是导航树；区宽决定内容长什么样，槽位不改自己的身份。
- 窄档被摘出网格的区改成抽屉，并自带开合入口与遮罩（`data-kw-drawer` / `data-kw-drawer-open`）；没有入口的抽屉等于功能不可达，这段由外壳统一提供。
- 修掉一个失效令牌：分区外壳里 8 处 `--kw-s-color-bg-surface` 在主题里没有定义，底色一直是透明的，统一换成 `bg-layer-1`（抽屉为 `bg-layer-2`）。
- console 承载的形态补窄档适配：浮动工具条在 ≤768 移到内容区底部，不再压住页头按钮；页签行可横滚。

### 布局形态升为独立资产（取消样例清单这一层）
- 13 种外壳级形态各自成为一个资产：`shells/forms/<id>/` 目录下 `form.json` 声明 + `manifest.json`，资产中心「布局」维度列的就是这 13 个资产，一种形态一个条目、一种样子，不再挂二级样例节点。
- 资产预览的口径统一为「视图（view）」：`AssetPreviewStory` / `stories/` / `manifest.preview.stories` 全部更名为 `AssetPreviewView` / `views/` / `manifest.preview.views`，不再有编造的中间层。
- 没有写视图清单的资产由宿主派生唯一默认视图（`view=default`），三端视口收成平台一份常量 `ASSET_PREVIEW_VIEWPORTS`，资产不必各自再报一遍尺寸。
- 外壳实现退为渲染器：`shells/implementations/*/manifest.json` 不再声明预览，因此不再出现在资产中心；归属只在形态的 `preview.renderer` 写一处。预览宿主按渲染器名找适配器，并把「正在画哪个资产」作为 `options.asset` 传入。
- `topnav` 实现当前没有承载任何形态，如实是保留位。

### 布局轨道尺寸策略与几何求解（`kaiwu.layout-tracks/1`）
- 新增公开契约 `layout-tracks`：五种轨道尺寸策略（固定 / 弹性 / 内容自适应 / 上下界 / 上限）与 CSS Grid 标准轨宽函数一一对应，配 `resolveLayoutTracks` / `resolveLayoutRegions` 纯函数，同一份声明既出 CSS 也出像素解。
- 区宽档（窄 / 中 / 宽 / 流式）与断点阈值（1120 / 768）收敛到该契约一份，页面布局与外壳共用同一套词。
- 13 种外壳形态的 `grid.columns` / `grid.rows` 从手写像素串升级为结构化轨道；含主内容区的轨道带 320 下限，窗口收窄时内容区不再被挤到中档宽度以下。
- 资产中心投影里已无消费者的格网字段（`PartitionGridView`、`gridOf`）删除，形态的格网只有一个来源。

### 多套真实主题与独立模板库
- 资产总览一级分类恢复为「外壳 → 槽位 → 主题 → 模板 → 区块 → 组件 → 契约」，主题不再退化为画布工具条里的浅色/深色两档：新增 `paper-theme`（纸墨）与 `indigo-theme`（深海）两套真实主题资产，每套自带浅深两种 `data-theme` 模式，只覆写语义颜色令牌、不动几何与槽位绑定；主题投影改为扫描 `frontend/themes/*` 的 manifest 与 appearance CSS，预览宿主、React/Vue 预览客户端与静态链接统一由「主题族 + 明暗模式」派生 `data-theme`。
- 预览区端切换改为桌面/平板/手机图标按钮（保留无障碍标签与选中态）；移除预览区里的模板实例/案例条，改为预览区外独立「模板库」按钮，打开案例缩略图卡片视图并可筛选来源/外壳/主题族，选中某套后才把实例坐标与案例内容变量加载到预览区，之后可自由切换外壳、主题族、明暗与端。
- 模板库与总览参数互不串扰：进入模板库时清空上一屏坐标筛选；`local-fs` 源可用，`private-registry` / `hosted-catalog` 如实标注保留位，授权分级限制全屏试玩入口。

### 模板实例契约与目录源并列位
- 新增公开契约 `kaiwu.template-instance/1`：平台侧只维护有限枚举的坐标维度（外壳、主题、明暗、页面结构、端）与组合校验，模板库侧以实例记录描述坐标 + 案例内容变量 + 来源/授权/内容寻址 + 契约版本；授权分级（浏览元数据 / 全屏试玩 / 导出源码）、源适配器并列位（`local-fs` 可用，`private-registry` 与 `hosted-catalog` 保留位由运行时注入凭证）与不兼容契约明确拒绝均由契约强制。

### 槽位 DOM 锚点契约
- `kaiwu.shell-slots/1` 布局声明的 `ShellSlotPlacement` 新增 `anchor` 字段与标准属性 `data-kw-slot`（`slotAnchorSelector`）：`provided` 槽位的 `binding.default.anchor` 由平台校验强制齐备，外壳装配在活样例 DOM 上打标；资产中心从声明投影定位槽位，删除页面层手写选择器字典。迁移：两套外壳 `appearance/capabilities.json` 的每个 `provided` 槽位补 `anchor`（默认等于槽位 id）。

### 模型体系切换与可移植接线（#282）

- 受控骨架从 4 文件扩展为按执行阶段拆分的 8 个受控文件（`target`/`view`/`entry`/`storage`/`client`/`server`/`build`/`deploy.ts`），新增 `storage`（统一 `createStore`）、`shellAdapter`（`resolveShellAdapter`）、`client`（`mountKaiwuApp`/`mountVueApp`）、`host`（`startNodeHttpHost` 服务端 / `exportStaticPages` 静态导出）、`buildPreset`（esbuild / ts-node）与 `deployTarget`（Cloudflare `plan`）真实代码接线；`deploy.ts` 只产计划，执行须宿主注入授权上下文。
- 非 dry-run 的 `applyTargetSwitch` 会把骨架运行时闭包经 `installDependency({ kind: 'app-runtime' })` 安装到项目内 `deps/app-runtime/<version>` 与无版本号镜像 `deps/app-runtime/entry/`，并更新 `kaiwu.deps.lock.json`；生成代码只引用项目相对 `deps/` 路径，不再包含平台仓库绝对路径。
- 受控落盘新增锁前 `assertSwitchBootstrapSafe`（`.kaiwu`/`switch.lock`/恢复目录符号链接在拿锁前拒绝）、`.kaiwu/switch-recovery/` 持久化 Journal 与磁盘原字节备份（支持真实 SIGKILL 后下次持锁自动恢复）；新增公共契约 `kaiwu.model-controlled/1`（`ModelControlledManifestSchema` 与 `validateModelControlledManifest`），非空字符串字段统一加 `pattern: "\\S"`；Transform 新增轻量 `assessSchemaCompatibility` 分级；存储三适配器统一以 `src/index.ts` 导出 `createStore`。

### 模型体系契约（model-system 0.1.0）

- 新增公开契约包 `platform/public/contracts/model-system`：`kaiwu.realizations/1`（能力包共址 `realizations.json` 多套实现清单）、`kaiwu.target-config/1`（多套切换配置）、`kaiwu.product-model/1`（渐进式产品模型实例）三份 JSON Schema，TS 类型经 `generate-contract-types.ts` 自动派生，`contract.d.ts` 保持薄转发。
- 新增纯函数注册与解析协议（`buildRealizationCatalog` / `resolveTargetConfig`）：同 `(slot, id)` 重复拒绝、`reserved` 选中返回 `REALIZATION_RESERVED` 明确报错绝不降级、支持跨维度组合约束注入；提供 runtime-neutral 纯结构校验器并经 Ajv 差分测试对齐。
- 新增 `platform/model/registry` 桥接（把共址实现投影为现有 PSM `ModelNode` 与 `implements` 边，通过严格 `validateModelGraph` 不变量）与 `platform/tools/discover-model-realizations.ts` 只读扫描工具（默认 stdout 输出，写盘须显式 `--out`，`--check` 查漂移）。

### 统一应用与平台资产
- 统一应用样板合规收口：Console 底栏状态条改为行内 flex 垂直居中，图标、文字与分隔符统一按行中线对齐；底栏状态样式归位 `console` 0.9.1 资产，统一应用不再内联覆盖底栏与右浮层样式；右浮层宽度改由 `--kw-c-shell-right-width` 令牌提供（`cockpit-tokens` 0.3.1）；应用页面样式收敛到语义令牌，并新增底栏居中与禁止应用覆盖资产样式的回归断言。
- 开物默认设计令牌收紧到紧凑专业档信息密度：语义间距 `space-inline` / `space-stack` 4px、`space-field` / `space-card` 8px、`space-section` / `space-page` 12px，控件尺寸 24 / 28 / 32 档不变；密度改在令牌层，主题仍只映射颜色与材质。资产中心主题卡片网格同步收紧为 6 列（窄屏 2 列），页签与卡片留白整体收窄。
- 新增基础组件 `tabs` 0.1.0（标准页内切换）：下划线页签、WAI-ARIA tablist/tab/tabpanel、roving tabindex、键盘方向键/Home/End、单行不换行 + 溢出横滚 + 左右箭头、已选再次点击或网格按钮弹出网格快选，样式只消费组件令牌；资产中心主题页类型/颜色家族页签与工作台端/主题切换统一改用该组件，删除页面内自绘页签与分段按钮样式/脚本；`showcase` 预览资产栈随 `tabs` 样式更新为 11 份。
- 资产中心主题页类型页签改为平台标准行容器：单行不换行、窄屏横向滚动并带左右箭头，再次点击已选页签或行首网格按钮弹出网格面板快速切换（移动端两列）；颜色变量按表面与背景、文字、品牌与强调、状态、边框与焦点二级分类，卡片去掉重复家族前缀；主题投影同时解析纹理层并递归解析组合变量，真实展示 116 项语义变量（含阴影、发丝边等组合值）。
- 资产中心主题与品牌标识展示按“声明投影 + 客户视角”重做：导航顺序改为「主题 → 槽位目录 → 应用外壳 → 其余各层」，主题分组只列主题名、令牌不再作为平级导航项；主题详情从主题与令牌样式自动解析全部 109 项语义 CSS 变量，按颜色/字体/字号/行高/字重/间距/尺寸/圆角/边框/阴影/动效/图标/效果/下划线分区，页面内居中类型页签自动扩展并原位切换，每项用真实变量渲染标本，悬停查看变量名与浅深取值，提供可点击复制的“对 AI 说”提示词，删除叙述性文案与人工维护的主题展示声明副本；`brand` 槽位页回归身份与各外壳落点，移除重复的主题色卡与主题链接，`kaiwu.brand.json` 删除与主题重复的颜色/字体角色；全局主导航下内容区不再重复显示面包屑（局部导航保留），统一应用按住工具条与提示避让继续生效。
- 资产中心升级为“平台声明投影”信息架构：主导航子树按「主题 → 槽位目录 → 应用外壳 → 页面模板 → 业务区块 → 基础组件 → 契约与绑定」组织；槽位目录投影 12 个固定槽位与两套外壳能力状态，外壳详情投影 `capabilities.json` 与 `navigation.json`，组件详情投影 appearance 状态矩阵/尺寸/令牌依赖与 manifest，主题详情投影语义令牌浅深对照，契约详情投影契约 manifest；页面模板与业务区块无独立目录时标待建，不编内容。
- 新增公开导航契约 `navigation` 0.1.0（`kaiwu.navigation/1`、`kaiwu.navigation-layout/1`）：业务只声明分区 → 分组/页面项（可带 children 形成分支页）导航树与路由目标，路由可声明 `localNav`；平台统一校验、过滤、计算激活路径、导航根、局部导航、面包屑、返回与目标参数匹配，并在渲染前对布局导航能力做预检（超限/不支持明确阻断，不退回页面自绘）。`placement: rail|rail-footer` 退出业务注册。
- `console` 0.9.0 与 `topnav` 0.2.0 新增 `appearance/navigation.json` 导航承载声明（分别 `side-panel` 与 `menubar`，均支持任意深度与局部导航）：Console 侧栏顶部呈现返回/根标题/面包屑、内容区顶部面包屑；topnav 局部导航以单个根菜单 + 递归面板呈现，窄屏抽屉同步根上下文。统一应用新增 `GET /api/navigation`，`/api/page` 返回导航片段；五个业务模块迁移到 `navigation` 分区树。
- 资产中心成为导航模型首个真实消费者：以 `navigationFor` 声明主导航子树“资产中心 → 六层分类 → 资产分支页 → 故事页面项”，保留主导航全部一级入口，删除页面自绘侧栏 `aw-side` 与相关代码；故事切换与刷新只更新平台导航片段与内容区。新增 ADR-20261229 导航模型与局部导航，前后端 README、Console/topnav README 与设计系统标准同步。
- 新增资产预览契约 `asset-preview` 0.1.0（`kaiwu.asset-preview/1`）：资产以 `manifest.preview.stories` 指向 stories/fixtures 描述，不再为每套布局/组件维护独立静态 HTML。
- 统一应用新增通用资产预览宿主 `GET /assets/preview/:assetId?story=&theme=` 与资产体验中心（`#/assets.catalog`）：自动发现资产故事，用隔离 iframe 网格平行展示布局故事，支持整页打开与浅色/深色；`console` 0.6.0 新增 `stories/console-shell.json`（overview / navigation-states / mobile-drawer），退役 `examples/cockpit-shell.html` 与 `preview/index.html` 两个静态页。
- 资产体验中心升级为应用内工作台：`asset-preview` 0.2.0 增加多端维度（`desktop`/`tablet`/`mobile`）与六层分类 `category`；`console` 0.7.0 声明三端与手机抽屉故事；`#/assets.catalog` 左侧六层分类/故事树、顶部端与主题工具条、中间隔离 iframe 多端画布，切换故事/端/主题原地刷新并同步 URL 与当前标签，取消新标签整页预览入口；`/assets/preview/:assetId` 增加 `end` 参数，独立整页仅作内部调试入口；ADR-20261229 同步。
- 新增标准语义槽位契约 `shell-slots` 0.1.0（`kaiwu.shell-slots/1`）：固定 12 个跨项目语义槽位与壳能力，布局声明物理区域 + `default/desktop/tablet/mobile` 槽位绑定 + 呈现形态，提供 `validateShellLayout` / `resolveShellSlot` / `placementFor` / `slotsInRegion` / `preflightShellSwitch`；`console` 0.8.0 改为 `kaiwu.shell-slots/1` 布局声明（`primary-nav` 落 `side/side-panel`、手机落 `drawer/drawer-list`，`brand` 显式降级到 `project-switcher`），模块注册改为 `primary-nav` / `main` / `detail-panel` 语义槽位，组合根渲染前校验声明并按页面需求预检；资产中心左侧保持六层为一级，应用外壳内按 `global/navigation/content` 分组下挂 12 个固定槽位与资产/故事；新增 ADR-20261229 固定语义槽位与布局区域绑定。
- 注册第二套应用外壳资产 `topnav` 0.1.0（顶栏 + 内容区布局）：`kaiwu.shell-slots/1` 声明 `header / content / overlay / drawer` 四个物理区域与 12 个固定语义槽位绑定（`primary-nav` 桌面落 `header/menubar`、手机落 `drawer/drawer-list`，`project-switcher`/`topbar`/`user-menu` 落 `header`，`detail-panel` 落 `overlay`，`brand` 显式降级到 `project-switcher`，`tabs`/`footer`/`notifications` 显式 `unsupported`）；提供 `renderTopnavShell` 装配器、壳交互运行时与顶栏壳样式；资产中心自动发现 3 个 topnav 多端故事并按槽位分组展示；统一应用 `/?layout=console|topnav` 经目标布局预检后切换装配，topnav 下桌面无侧栏，390 宽主导航进入抽屉；新增 topnav 资产/应用/浏览器测试，ADR-20261229 与前后端 README 同步。
- 统一应用五区 Shell 改由 `console` 0.3.0 资产的标准 HTML 装配器生成（`renderConsoleShell` / `renderConsoleNav` / `renderConsoleTabs` / `renderConsoleStatuses`），侧栏头、项目标识、折叠/关闭、主题、标签栏、账号栏、底栏状态与 Overlay 图标对齐官方示例；新增 `platform/app/evidence.ts`（`npm run evidence:app`）做真实浏览器 21 项回归。
- 统一应用图标接入 `svg-icons` 资产（语义图标名映射、sprite 按需内联、标准 `.kw-icon` SVG），移除全部字符/Unicode 图标；修复 `#/route` 与 `?route=` 直达路由及刷新后页面/标签保持。
- 删除旧独立 Studio 服务入口（`platform/studio/server.ts`、`platform/studio/ui.ts`）与根 CLI `studio` 命令，Studio 只经统一应用与内核复用；`workspace/manager` 明确为 Kaiwu 本地工作区/项目核心，不构成产品运行依赖。
- `dialog` 0.2.0、`input` 0.2.0、`select` 0.3.0、`table` 0.2.0 补齐独立外观皮肤（`appearance/look.css` + `appearance.json`，只消费驾驶舱令牌与组件绑定变量），组件证据示例改用独立皮肤。

### 文档与治理
- [设计系统与组件标准](platform/governance/standards/设计系统与组件标准.md) 新增 §7 应用开发视角的资产分类与预览口径：固定应用外壳（8 个资产项）、页面模板（5 类）、业务区块、基础组件、主题令牌、契约绑定的梳理顺序，明确多端是预览维度而非独立资产类别，并确定应用内工作台预览形态；[前端资产目录](platform/frontend/README.md) 同步资产顺序与当前落地状态。
- 同标准补齐 §7.5–7.8：固定 10 类业务区块/组合模式、首批基础组件与统一状态矩阵、主题与令牌约束、契约与宿主绑定展示口径及资产依赖方向；前端资产目录同步当前缺口。

### 平台工具链
- 统一应用随 CLI 一体分发：`platform/app`（五区 Shell）、`platform/studio` 内核与五个业务模块（workbench / studio / workspace / projects / assets）进入 `kaiwu-cli` 发布包，新增 `kaiwu app [--workspace] [--port] [--host]` 命令；前端资产、模板、Profile 与能力资产目录全部取自包内 `resources/`，仓库外安装后可直接启动并跑通 Studio 草稿 → 批准 → 创建项目。`platform/app` 与 `platform/studio` 不再直连开发态适配器，改为显式资源根 / 模板资源源注入（开发态入口 `platform/app/dev-entry.ts` 负责装配平台 adapter）；仓库外安装冒烟测试新增 `kaiwu app` 启动、`/api/health`、`/api/context`、样式与页面渲染断言。

## 0.1.2 - 2026-12-28

### 决策与变更
- 修复发布清单 `templatesSha256` 把本地构建产物（`dist/` 等，已被 gitignore）计入摘要，导致干净 CI 检出校验失败的问题：模板摘要改用独立忽略规则（`dist` / `build` / `out` / `coverage` / `*.tsbuildinfo`），并新增回归测试。`v0.1.1` 被该问题拦在发布流水线第一步（未发布到 npm、未产生 npm 版本），按「tag 创建后不可移动」改以 `0.1.2` 发布。
- 仓库主许可证由 AGPL-3.0 改为 Apache-2.0（版权人授权决定）：`LICENSE` 换为 Apache License 2.0 全文；`NOTICE` 与 `CONTRIBUTING.md` 清理依赖「AGPL + 商业授权」双许可的 CLA 再许可与收益分享条款，保留品牌与标识声明；`许可策略.yaml`、`公共目录准入策略.json`、根与发布包 `package.json` 的许可声明同步为 `Apache-2.0`。已发布的 `kaiwu-cli@0.1.0` 仍为 AGPL-3.0 历史版本，新许可从下一版本生效。
- 修复 `full-stack-web-app` 模板 `package.json.tpl` 的 `start` 指向不存在的 `serve.ts`（改为 `node server.ts`，`templateVersion` 1.3.0 → 1.3.1），并新增守卫测试断言所有 Profile 模板的 `scripts.start` 目标文件真实存在；同步 Profile 字节基线与发布清单模板摘要。

## 0.1.0 - 2026-12-28

### 决策与流程
- 强制开发门禁全面退役（[ADR-20261228 开发门禁退役与检查手动化](platform/governance/decisions/adr/ADR-20261228-开发门禁退役与检查手动化.md)）：PR 与 `main` 不再自动跑任何检查，分支保护移除 required status check（保留防误删除、防强制推送、经 PR 合并）；删除自动 PR Checks、名实不符的 `deploy.yml` 与依赖它的 CI 通知，只保留 `workflow_dispatch` 手动诊断（只跑 `npm run check`）；`npm run check`、`npm test`、文档、契约与项目检查全部改为按需手动诊断并同步根指令、KAES 手册、实现规则、入口文档、`.claude/rules` 与 Skills；`npm test` 扩展到覆盖全部 144 个活跃 `*.test.ts`（补上 platform/tools、templates、前端证据结构测试），并修复由此暴露的 3 个驾驶舱资产成熟度声明与模板 tsc 解析。
- 新增 [ADR-20261228 推演深度与施工范围分离](platform/governance/decisions/adr/ADR-20261228-推演深度与施工范围分离.md)：想多深（D0–D4）与动多大（T0–T4）拆成两条独立轴，禁止 T > D；D2 起必答九维推演清单；T4 不再等于全量测试，验证证据按风险面分四级。
- 方法手册 §一 重构为两轴（含九维清单与推演完成判据）、§六 改为证据分级与风险面选择、新增 §八 治理机制准入与退出（事故依据 / 成本上限 / 退出条件，默认 10 个合并 PR 或一季度复审）；根 `AGENTS.md`、实现规则 20 同步。
- 新增 [ADR-20261228 验证轴与文档上限退役](platform/governance/decisions/adr/ADR-20261228-验证轴与文档上限退役.md)：收窄 ADR-0074 的 L0–L3 分层、任务分级 ADR 决策 3 与文档权威 ADR 的白名单/数量上限，消除「ADR 说分层、指令说不分层」的三处口径冲突；保留按影响范围验证、五项新增文档条件与秒级保命门。
- KAES 方法手册新增「决策归属与升级」：三层决策权（用户 / AI 技术主控 / 执行者）、升级前必须完成的三步推导、四类可升级条件与提问格式；根 `AGENTS.md` 增加「不把技术决策推回用户」指令；定级规则补充治理语义变更按 T3；T2–T4 设计问答增加技术选型项；工作包增加不拆包判据。
- 独立审查给出可核实定义：审查者不得是本次实现的执行者，最小证据为 PR 具名 review（另一会话、子代理或人）；T3 由主控亲自实现时架构验收须由独立复核人完成，用户只做业务验收。
- CI 减负：PR 与推送 main 只跑 3 秒的 `npm run check`，移除常跑的全量 `npm test`（每个 PR 此前固定多等约 1 分钟）；测试改为按改动在本地显式执行，`npm test` 时长实测约 58 秒、961 项 0 失败。
- PR 模板由 6 段必填收缩为 4 行（改了什么 / 为什么 / 未验证与风险 / 回滚），取消任务等级必填与命令表；交付不再要求手抄命令与退出码。
- 验证降为定点诊断：不在每次改动后跑测试、文档或契约检查，只改文档时一条命令都不跑；只对推演中猜不准的运行时、并发、契约、迁移问题跑最小用例，质量改由施工前全盘推演与独立审查承担。
- `control-plane` 明确只检索 `architecture/` 主题权威（方法、标准与 Skills 从治理索引进入），并删除「T2/T3 先出计划」表述，与不落盘规则一致。

### 平台工具链
- CLI 独立分发包补齐能力通道：`resources/` 现在随包携带 `platform/frontend`、`platform/backend`、`platform/public` 与资产登记清单，`kaiwu capability list/status/diff/add/upgrade/uninstall` 与仓库内 `node kaiwu.ts` 是同一份实现（`runCapabilityCommand`），npm 安装的 CLI 不再需要平台 checkout；新增 `kaiwu --version`。出处凭证新增 `platformVersion` 字段。
- 平台统一发布版本：新增 `platform/releases/manifest.json`（`kaiwu.release/1`，聚合资产版本、模板摘要、Profile 版本与资源摘要）与两个工具——`platform/tools/release-manifest.ts`（`--write`/`--check`）与会单点升版的 `platform/tools/release.ts`（同时写根 `package.json`、CLI 包 `package.json` 与发布清单，版本只允许前进）；版本推进到 `0.1.0`（已就绪、未发布）。
- 新增 `.github/workflows/release.yml`：只在 `v*` tag 触发，校验 tag 与发布清单一致、构建 CLI 包、在仓库外安装冒烟（`--version`/`workspace init`/`project create`/`capability list`）后再 `npm publish --provenance`；`npm publish` 与 tag 属授权门动作。
- Studio 规划层新增 `PlanProposer` 端口：`createStudioDraft` 可注入规划实现，基线生成器降为默认适配器；新增 `replaceDraftPlan` 用 AI 技术主控的定制规划替换草稿基线规划（只接受 `source: "ai"`，同步任务与验收条目、清理失效里程碑），统一应用新增 `POST /api/studio/drafts/<name>/plan` 提交入口（JSON，不调用模型）。既有基线流程与草稿格式不变。
- Studio 应用创建新增「分步推演」视图：按 `kaiwu.studio-plan/1` 的里程碑顺序列出步骤、交付切片与验收条件，并显示对应 `project-context.json` 中 `task-<id>` / `acc-<id>` 的真实状态（已完成 / 未开工 / 待验收 / 验收通过或未通过），基线方案的切片标注为「基线模板切片」。状态投影由 `platform/studio/core.ts` 的 `studioMilestoneProgress` 统一提供，统一应用模块与 `node kaiwu.ts studio` 共用，不新增过程文档。
- CLI 独立分发落地（[ADR-20261228 CLI 独立分发与运行时解耦](platform/governance/decisions/adr/ADR-20261228-CLI独立分发与运行时解耦.md)，proposed → accepted）：新增 `tooling/workspace/manager/publish/`（发布适配器、`bin`、构建脚本、包元数据），`build.ts --out <dir>` 产出 `lib/`（tsc 编译闭包 + 随包 JSON 资源）、`resources/`（模板与 Profile 按仓库相对路径镜像 + sha256 清单）、`package.json`（`files`/`bin`/运行时依赖）；`createProduct(input, source?)` 与 `profileRegistry({repoRoot, profilesRoot})` 支持显式资源注入，开发态默认路径与全部命令契约（`kaiwu.cli-result/1`、`--dry-run`、退出码）不变；新增 `HostEnvironment` 端口承载宿主身份，发布包不冒充平台仓库；新增 `tooling/workspace/tests/cli-package.test.ts` 覆盖编译闭包、打包白名单与仓库外安装冒烟。
- 新增 `platform/tools/cleanup-workspaces.ts`：只读盘点当前用户的 Kaiwu 缓存工作区与系统临时目录残留，`--apply`/`--apply-all` 显式删除且只允许固定根目录；根 `AGENTS.md` 工作纪律新增收尾清理要求，不进入 `npm run check`。
- 质量门收敛为秒级保命门：`npm run check` 固定只跑「密钥不入库 + 类型检查」两项；`npm test`、`npm run check:docs`、`npm run contracts:check` 按需显式调用。PR Checks 与 Main Checks 统一为 `npm run check` + `npm test`，删除 `full-checks.yml` 与 `full-verify.yml`；根 CLI `check`/`verify` 统一为保命门，旧 `--fast/--full/--files/--project/--scope/--integration` 参数退役；`check-impact.ts` 与 `doc-authority.ts` 随旧机制删除。
- 新增 [ADR-20261228 CLI 独立分发与运行时解耦](platform/governance/decisions/adr/ADR-20261228-CLI独立分发与运行时解耦.md)（proposed）；`tooling/workspace/manager` 引入 `ProjectContract` / `TemplateCatalog` 端口与平台适配器，`cli-core` 与平台开发入口分离，为独立分发（W8）做准备；`workspace` / `project` 命令行为与 `kaiwu.cli-result/1` 契约不变。

### 文档与治理
- 目录级规则改为「目录位置即触发」：6 份 area 规则正文迁到 `platform/frontend`、`platform/backend`、`platform/public/contracts`、`platform/app`、`platform/tools`、`templates` 的 `AGENTS.md`（`platform/modules`、`tooling` 各留一行指针指向对应正文），`.claude/rules/*.md` 收缩为转发指针、不再复制正文；根 `AGENTS.md`、`CLAUDE.md` 与架构索引同步。原因：`paths` frontmatter 只在 Claude 生效，其他网关读不到 `.claude/rules`，目录规则实际不会自动加载。
- 引入 Kaiwu Adaptive Engineering System（KAES）：KAES 方法手册（已退役） 统一任务分级 T0–T4、角色调用矩阵、Understand→Design→Build→Verify→Knowledge Decision 工作循环与并行工程；[知识生命周期与文档规范](platform/governance/standards/文档规范.md) 定义 Conversation/Proposal/Accepted/Superseded/Retired 五状态；新增 [ADR-20261228-任务分级与授权边界](platform/governance/decisions/adr/ADR-20261228-任务分级与授权边界.md)（T4=系统工程，不可逆/生产操作走独立授权门）；新增产品与体验角色 Skill。根 `AGENTS.md` 改为 KAES 唯一入口。
- 现行架构权威收敛为 5 份入口（目标架构、目录与模块职责、产品一页纸、需求规格、架构与治理索引）。
- 删除 13 份重叠的"总体架构 / 总蓝图 / 总规划 / 专项设计 / 阶段验收 / 任务卡"，历史由 Git 承接；这些内容不再作为现行规则被 AI 加载。
- 应用交付（Release / Deployment Manifest / Deployment Record / 授权）的现行约束明确由 `deployment` 契约包 README 与 [ADR-0078](platform/governance/decisions/adr/ADR-0078-应用交付模型与部署记录可信性边界.md) 承接。
- 新增 [实现规则](platform/governance/standards/implementation-rules.md)（20 条编号规则）、[发布与版本策略](platform/governance/standards/发布与版本策略.md)、根 `CHANGELOG.md`、`CLAUDE.md` 与 `.claude/rules/` 六份路径规则。
- 新增 ADR-20261228 两项：[文档权威收敛与上限](platform/governance/decisions/adr/ADR-20261228-文档权威收敛与上限.md)、[ADR 编号规则变更](platform/governance/decisions/adr/ADR-20261228-ADR编号规则变更.md)。
- 删除过程材料与历史副本：`platform/governance/evidence/`、`decisions/adr/archive/`、`workflows/模板/`、`workflows/全局建设任务DAG.md`、`ai/` 三份协议；流程统一为 AI研发流程（已退役），保留 T0–T4、多代理并行、单写者与单 PR 直达 main，删除会话身份（trailer / 分支名）与全局任务统筹台账；新增 [ADR-20261228 文档生命周期收敛与过程材料退出](platform/governance/decisions/adr/ADR-20261228-文档生命周期收敛与过程材料退出.md)。
- 根 `AGENTS.md` 为唯一权威入口，`CLAUDE.md` 只做 `@AGENTS.md` 转发；`node kaiwu.ts control-plane --task` 改为按需只读检索，不再是每个任务的前置步骤。
- `check-docs` 只检查入口文档存在与 Markdown 相对链接，取消文档白名单、ADR 编号与主题权威登记表门禁；新增文档不经白名单审批。
- 清空两个归档目录的文档：`platform/governance/archive/`（196 份 / 18 272 行）与 `archive/` 下的 175 份旧文档（6 371 行）直接从工作区移除，历史由 Git 承接；`archive/` 只保留被 `provenance` 引用的旧平台源码与一份 `README.md`，由 `check-docs` 强制（新增 `.md` 即失败）。
- 删除「会话身份标识」与旧 `self-test.ts` 步骤；删除 `agent-session.ts`、`task-board.ts`、`self-test.ts` 及对应 git hooks 与 CI 会话身份检查；平台工具自测不再进入默认门禁，按需通过 `node --test platform/tools/tests/*.test.ts` 运行。
- `ai-dev-control-plane` 删除任务卡 / 交付报告模板，入口段改为「产品权威入口（按需使用）」；同步模板快照、`.provenance.json`、`profile-baseline.json` 与能力资产目录。
- `check-docs` 相对链接检查覆盖全仓 Markdown；默认门禁 `--list` 只列出保命门两项。
- 文档账本：Markdown 从 582 份 / 47 170 行降到 202 份 / 12 559 行（份数 -65%、行数 -73%）。
