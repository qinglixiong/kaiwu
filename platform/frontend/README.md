# Kaiwu 前端资产入口

本目录承载可被独立产品按需消费的前端能力资产。它不是强制 UI 框架，也不拥有产品业务页面、业务数据或产品路由。

**平台底座优先**：本目录先立底座契约（身份与可退出、唯一 owner、令牌分层、标准行/块几何、统一触发契约、无障碍与证据基线），资产按契约消费，资产可信是底座被贯穿之后自然长出来的结果，不是前置目标。三条硬纪律与底座支柱唯一 owner 见[设计系统与组件标准](../governance/standards/设计系统与组件标准.md) §0；新增任何能力、资产或样板必须先判底座是否已覆盖，有则消费，不得自造第二份。

前端总体架构、资产分层、体验质量和交付验收以 [Kaiwu 目标架构](../governance/architecture/Kaiwu目标架构.md) §7 为准；设计系统与组件的具体规则见[设计系统与组件标准](../governance/standards/设计系统与组件标准.md)。

## 当前可发现资产（驾驶舱唯一一套）

平台前端只维护**一套**设计基线：驾驶舱（cockpit）。其余试验性主题/壳体已移除，历史由 Git 保存，不再并存第二套，避免 AI 与项目选错样式。

| 类别 | 资产 | 职责 | 当前边界 |
|---|---|---|---|
| Primitives | `primitives/base-primitives` | 表面、行容器、外壳结构件按钮底座三类原语 | 不含业务样式与组件 API |
| Primitives | `primitives/trigger-contract` | 平台统一触发契约：`closed / hover / pinned` 三态迁移与显式关闭白名单的唯一实现；函数即源，`TRIGGER_STATE_MACHINE` 由同一批函数投影 | 无框架、无 DOM；所有浮层类能力统一消费（cascade-dropdown、tabs 快选、select 取 closed/pinned 两态） |
| Design tokens | `tokens/cockpit-tokens` | 三层令牌（primitives / semantic / components），前缀 `--kw-`、924 行 CSS | 字面值只在 primitives 层；不包含主题取值 |
| Theme | `themes/cockpit-theme` | 驾驶舱 light / dark 语义取值 | 只翻颜色与材质，不覆盖几何 |
| Components | `components/button` | 按钮唯一对外入口（`index.ts`：`Button()` + 控制器） | 不包含产品业务动作 |
| Components | `components/cascade-nav` | 任意多级级联状态模型，`browse / open` 分离，`open` 为唯一真相源 | 无 DOM 与呈现绑定；不取代 `kaiwu.navigation/1` |
| Components | `components/cascade-dropdown` | 横竖结合触发式级联下拉呈现绑定，严格消费 `trigger-contract` 与 `cascade-nav` | 不含导航领域模型；不私藏第二份状态机 |
| Components | `components/dialog` | 模态对话框行为、结构与默认皮肤 | 焦点/宿主行为须按目标宿主验证 |
| Components | `components/input` | 输入控件、校验语义与默认皮肤 | 不拥有业务表单提交 |
| Components | `components/checkbox` | 勾选框：原生 `input[type=checkbox]` 承担状态、Space 与表单提交，组件只出结构与皮肤，零运行时；`indeterminate` 半选态由宿主置原生属性（已登记缺口） | 不含业务表单提交；不提供半选 props |
| Components | `components/switch` | 开关：原生 checkbox + `role=switch`，状态文案 `checkedLabel/uncheckedLabel` 由皮肤按 `:checked` 切换，零运行时 | 不含业务开关语义与异步持久化 |
| Components | `components/select` | 选择控件、键盘交互、默认皮肤；同包自包含 S05 可移植核心与 React/Vue 注入式绑定；开合迁移消费 `trigger-contract` | 不拥有业务数据查询；宿主绑定不静态引入框架 |
| Components | `components/table` | 表格结构、默认皮肤、查询、排序、分页与选择逻辑 | 静态 HTML 输出不等于完整客户端交互 |
| Components | `components/tabs` | 页内互斥切换：下划线页签、单行横滚与网格快选、无障碍状态机与运行时 | 不含外壳工作视图标签栏（Tabstrip） |
| Components | `components/toast` | 轻提示结构与控制器 | 不替代业务错误处理 |
| Icons | `icons/svg-icons` | lucide 1.96.0 全量 2537 个 SVG（线宽 1.75），索引 + 名单 + 标签 + sprite 链路 | 产品可使用自有图标集 |
| Shell / Layout | `layouts/console` | 驾驶舱五区布局：物理区域 + 12 个固定语义槽位绑定（`appearance/capabilities.json`，`kaiwu.shell-slots/1`）、导航承载声明（`appearance/navigation.json`，`kaiwu.navigation-layout/1`）、几何与状态内核、HTML 装配器 | 五区布局；槽位语义词典由 `shell-slots` 提供，导航解析与导航能力预检由 `navigation` 契约提供 |
| Shell / Layout | `layouts/topnav` | 顶栏 + 内容区布局：`header / content / overlay / drawer` 物理区域与 12 个固定语义槽位绑定、导航承载声明（`menubar` + 抽屉局部导航）、顶栏导航/递归分组菜单/账号菜单、手机抽屉与右浮层 HTML 装配器 | 不提供侧栏、标签带与底栏；与 `console` 共用同一导航契约、槽位词典与项目 Profile |
| Page Template | `templates/list` | 列表页模板（§7.2）：页头 → 搜索/筛选/视图切换工具条 → 集合区 → 底条；内置加载、首次空态、筛选无结果、错误状态与多端折叠规则（桌面表格多列 / 平板隐藏次要列 / 手机卡片列表与固定批量底栏） | 只做结构骨架；工具条与集合区由宿主以组件公开入口注入，模板不含业务数据 |
| Contract | `contracts/navigation` | 平台导航模型 `kaiwu.navigation/1` 与布局导航能力 `kaiwu.navigation-layout/1`：导航树注册校验、过滤、激活路径、导航根、局部导航、面包屑与预检 | 不含 DOM 与布局实现；页面与布局只消费解析结果 |
| Host binding | `bindings/view-bindings` | 过渡期 VNode 节点转换辅助；正式公开消费形态以各组件核心 + React/Vue 官方薄绑定为准（见 ADR-20261230） | 不构成公开渲染协议；迁移完成后退出 |

以上是仓库中可发现的资产，不代表每项都已达到 stable。所有组件包都提供唯一的公开入口 `index.ts`（跨包只从这里 import 能力与类型，不直接引用 `src/`）；组件皮肤 `appearance/look.css` 统一登记在平台应用样式栈 `/assets/<组件>.css`（`platform/app/assets.ts`），预览与业务页面同栈加载，不内联副本。

**品类与样板间**：按「一类交互问题的标准解」组织的横向视图——一份共享契约 + 若干变体资产 + 一间可点可看的样板间，声明在[品类目录](../governance/standards/品类目录.json)（`kaiwu.category-catalog/1`），规则见[设计系统与组件标准](../governance/standards/设计系统与组件标准.md) §8。首个品类是**下拉**（共享 `trigger-contract`，变体 `select` 与 `cascade-dropdown`），资产中心 `?view=category&category=dropdown` 是它的样板间；同态收口、异态放开，差异按外观/参数/模型三层表达，升格过五条门槛（重复出现、差异可枚举、边界稳定、有证据、可退出）。

应用外壳的**语义槽位词典**属于平台公开契约 `platform/public/contracts/shell-slots`（`kaiwu.shell-slots/1`）：`primary-nav`、`topbar`、`main` 等 12 个槽位跨项目固定；每套布局只声明自己的物理区域与“槽位 → 区域/呈现形态”的断点绑定，因此同一 `primary-nav` 在五区布局可落侧边面板、在顶栏布局可落顶部菜单条。业务模块只声明语义槽位需求，切换布局由组合根按契约预检。导航同样由公开契约 `navigation` 统一解析：模块只声明导航树、路由目标与 `localNav`，平台推导导航根、局部导航、激活路径与面包屑；布局只声明导航承载能力（`side-panel` / `menubar`、最大深度、是否支持局部导航），超限明确阻断，页面不自行绘制导航。

## 应用开发视角的资产顺序

按应用开发顺序梳理与预览前端资产：应用外壳（App Shell）→ 页面模板（Page Template）→ 业务区块/组合模式 → 基础组件与状态矩阵 → 主题与设计令牌 → 契约与宿主绑定。应用外壳 8 个资产项、页面模板 5 类、多端作为预览维度与应用内工作台预览口径，唯一权威见[设计系统与组件标准](../governance/standards/设计系统与组件标准.md) §7。

## 体验证据与成熟度（单一事实源）

成熟度只按实测证据标注，两处事实源，不另建第三份清单：

- 单资产成熟度：各资产 `manifest.json` 的 `maturity` 字段（`evidence-backed` / `evidence-backed-with-gaps`，含已登记缺陷）。
- 实测结果：`npm run evidence` 生成的 `evidence/report.json` + `evidence/report.md`（每个资产 × 双视口 1280×800 / 390×844 的断言明细与截图）。报告是生成物，不入库；该流水线不自动运行，需要时由改动方在本地按需运行。

复现方式（同一份脚本，按需手动运行）：

```bash
npm run evidence        # 按需运行：找不到浏览器时提示并跳过，退出码 0；截图与报告不入库
```

脚本对每个资产做：真实浏览器加载（控制台/pageerror 零错误）、双视口横向溢出检查、资产自定义的可见性与几何断言、axe-core 无障碍扫描（wcag2a / wcag2aa / wcag21aa / wcag22aa，serious+critical 必须为 0）、双视口截图。该流水线不自动运行；涉及前端可见行为的改动，由改动方按需运行 `npm run evidence` 并把结论写进 PR。

`evidence/baseline.json` 登记资产自身尚未修复的缺陷（每条写明资产、断言与原因）形成棘轮：已登记缺陷不阻断，但任何新增回归立即让运行失败；资产修好后必须删除对应条目，不得放宽断言。当前清单为空：input 的 label 关联、dialog 的可访问标题、table 列宽手柄的 `aria-valuenow` 已在组件内修好，对应条目随之删除。

**当前仍不成立的说法**：视觉回归基线比对（逐像素 diff）、真实业务页面级组合验收、性能预算实测仍未建立；在这三类证据补齐前，AI 不得把任何资产宣传为「已认证的生产级完整设计系统」。

## 当前缺口

- 渲染绑定迁移：按 [ADR-20261230](../governance/decisions/adr/ADR-20261230-无头核心与真实框架绑定架构.md)，正式消费形态为“无头核心 + React/Vue 真实框架薄绑定”。11 个组件与 `templates/list` 均已具备 React 19 薄绑定与真实宿主/SSR hydration 测试（`select` 同时具备 Vue 3 绑定，其余组件的 Vue 绑定待补）；两个壳布局具备 React 19 薄绑定，统一应用整页文档与资产中心 console/topnav 壳预览已由布局 React 绑定 SSR 渲染，工作台 / 工作空间 / 我的项目（含项目详情浮层）/ Studio（含表单、确认 Dialog、分步推演表）/ 资产中心工作台容器（预览页签、端/主题切换、iframe 舞台、槽位目录筛选）已改为 React 节点消费对应组件 React 绑定。资产中心的展示块、总览、品类与槽位投影（`showcase/blocks.ts`、`overview.ts`、`category.ts`）均已改为 React 节点输出，迁移桥 `HtmlBlock` 已删除；三个 web 产品模板（`templates/profiles/static-site`、`browser-web-app`、`full-stack-web-app`）已改为消费平台组件资产副本（`button`、`dialog`、`cockpit-tokens`，各自带 `.provenance.json`）+ React 19 官方薄绑定：构建期 esbuild 打包客户端入口、产物内联框架运行时且零第三方运行依赖，静态形态用 `react-dom/server` 预渲染标记并在浏览器 hydration，框架运行时只在 `devDependencies`；旧 `renderVNode` / 字符串包装与页面级 runtime 仍作迁移期兼容，迁移完成前不得作为新口径示范。
- 活动布局有两套：`console`（五区）与 `topnav`（顶栏 + 内容区）；同一项目 Profile 对两套布局均可预检，统一应用通过 `?layout=console|topnav` 选择并装配。项目级布局偏好持久化 UI 尚未建立。
- 统一应用的业务页面已切到组件公开入口与组件皮肤：动作按钮 `Button()`、数据表格 `Table()`、表单输入 `Input()`（含 `multiline` 文本域）、`Select()`（含 `SELECT_RUNTIME`）、`Checkbox()`（Studio 批准表单已切换）、`Dialog()`（Studio 创建项目前确认）与 `Toast()`（Studio 动作结果反馈，由服务端经 `toastHtml` 随响应返回、宿主插入 `.kw-toast-region`），页面不再自持 `.kw-table` 与 `.kw-form input/select/textarea` 样式，也不再使用应用自有 `.kw-check`。`Switch()` 已具备资产与活样例；列表页模板 `templates/list` 已建立并承载「我的项目」列表页。
- 业务区块/组合模式与基础组件的首批口径见设计系统与组件标准 §7.5–7.6（10 类模式、首批组件与统一状态矩阵），尚需按口径补齐活动模式资产并迁移组件状态故事。
- 页面模板口径已定（设计系统与组件标准 §7：概览、列表、详情、表单/编辑、设置 5 类），目录已建 1 类（列表页 `templates/list`），概览、详情、表单/编辑、设置 4 类待建；产品蓝图目录尚未建立。
- 资产体验中心当前由统一应用 `#/assets.catalog` 的**声明投影工作台**承担：默认落地页为「资产总览」，以真实运行的应用外壳骨架为唯一画布，画布位置固定；总览导航从上到下按标准行容器 `.kw-row` 排三行、每行用标准行内容 `renderTabs`（`disablePicker` 关闭网格快选浮层），第一级为外壳，第二级为挂在外壳下的并列短标签「主题 / 槽位 / 区域 / 模板 / 区块 / 组件 / 契约 / 品类」（不加序号与解释文字），第三级显示第二级对应的下一级并由其决定候选；画布与检查器左右排布才用块容器承载。横竖结合：三行横向只占 92px，逐级候选收在行末触发按钮拉起的触发式竖列级联下拉（平台能力包 `cascade-dropdown`），严格消费平台公共原语 `trigger-contract` 的 `TRIGGER_STATE_MACHINE`（`closed / hover / pinned` 三态唯一实现，`tabs` 快选浮层亦消费同一原语）控制：hover→click 同触发器只升级不收起、pinned 不受指针离开与宿主重绘影响、关闭只允许 Esc / pinned 再点同触发器 / 点外部（画布 iframe 由遮罩接管）/ 确认候选项 / 切换另一浮层五个显式入口；hover 只预览不改 URL 与 `open`、click 任一级确认并收起、点已选中页签经 `kw:tabs-reselect` 打开该行下拉、小屏一屏一列下钻并可返回；常驻竖列已被否定（1024 下画布宽仅 224，下拉版 738）。级联状态由平台能力包 `cascade-nav` 提供任意多级状态机（上一级决定下一级候选、`browse / open` 分离、唯一真相源 `open`），样板项目严格按标准消费，与 `kaiwu.navigation/1` 各管一层；区域面与槽位面由客户端按 iframe 内真实 `[data-region]` 的 DOM 坐标投影（区域边界与实测尺寸、槽位热区与落点计数），主题面从真实 computed style 读取色值、字号、圆角注入底部样张；模板、区块、组件与契约由右侧检查器与第三级选项承载，不在画布叠加技术标签，待建目录只列口径、不画假页面，契约只列协议身份与公开面、不伪造视觉故事；骨架之外提供槽位目录直达索引与覆盖矩阵入口；主导航树按「资产总览 → 主题令牌 → 槽位目录 → 应用外壳 → 页面模板 → 业务区块 → 基础组件 → 契约与绑定」的依赖顺序组织，每层带声明计数徽标，槽位/外壳/组件/主题/契约直接投影现行声明，页面模板已建类型挂多端活样例、其余待建类型与业务区块标待建；顶部端（并排 / 桌面 / 平板 / 手机）、主题与放大画布工具条，中间隔离 iframe 画布（多端外壳默认并排对比、组件活样例默认桌面单端聚焦），切换时原位刷新并与 URL / 当前标签同步，不跳新页、不复制标签；通用预览宿主 `GET /assets/preview/:assetId?story=&theme=&end=` 只作内部调试入口。已接入 `console` 3 个多端故事（overview 三端、navigation-states 桌面/平板、mobile-drawer 手机）与 `topnav` 3 个多端故事（overview 三端、navigation-menu 桌面/平板、mobile-drawer 手机），故事通过 `props.slots` 声明覆盖槽位，其余层的资产故事待补齐。
- 资产清单仍未表达体验兼容矩阵与性能预算；成熟度与视觉证据已由 `manifest.maturity` + `evidence/report.json` 承担。

## 已移除的重复套（历史在 Git）

- `tokens/design-tokens`（248 变量 `--color-*` 旧架构）→ 由 `tokens/cockpit-tokens` 取代。
- `themes/standard-theme` → 由 `themes/cockpit-theme` 取代。
- `layouts/console/appearance/look.css`（archive 壳体样式）→ 由驾驶舱 `shell.css` 取代。

两套令牌不是简单改值可互换（变量数、分层、命名都不同），因此不做兼容桥，直接单套收敛。`archive/` 下的历史资料只读，不因存在于 archive 就视为可交付能力。

## 组合原则

- Theme 与 Shell/Layout 正交；同一布局可切换主题，同一主题可用于多种布局。
- Components 与 Patterns 不等价；业务区块需要定义组合行为、状态、数据接口和响应式表现。
- Page Template 与 Product Blueprint 不等价；前者是单页结构，后者是多页面产品起始方案。
- Host binding 只负责渲染映射，不复制业务状态机和视觉契约。
- 产品可完全自建前端，也可只消费所需资产；不要求安装整个前端目录。
- 产品安装后拥有自己的资产副本；升级必须差异审查，不能静默覆盖产品定制。

## AI 使用路径

1. 先读产品自己的体验目标、目标用户和核心任务。
2. 通过本入口发现资产，再读取具体资产的 README、manifest、contract、源码和 tests。
3. 检查依赖、版本、宿主、主题、Shell 和模板兼容性。
4. 先组合真实页面并预览，再连接产品 API 和业务状态。
5. 验证交互、视觉、响应式、无障碍和性能；没有证据的维度明确标为未验证。

## 建设顺序

优先完成一个真正可交付的 Admin / Console 体验闭环，再完成一个 Storefront 或 Content 体验闭环；共同建设设计基础、业务模式、页面模板、资产体验中心（stories/fixtures 预览）、组合解析、升级与视觉验证。资产数量不是目标，真实产品开发的时间、返工和体验质量改善才是目标。
