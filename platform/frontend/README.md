# Kaiwu 前端资产入口

本目录承载可被独立产品按需消费的前端能力资产。它不是强制 UI 框架，也不拥有产品业务页面、业务数据或产品路由。

前端总体架构、资产分层、体验质量和交付验收以 [Kaiwu 目标架构](../governance/architecture/Kaiwu目标架构.md) §7 为准；设计系统与组件的具体规则见[设计系统与组件标准](../governance/standards/设计系统与组件标准.md)。

## 当前可发现资产（驾驶舱唯一一套）

平台前端只维护**一套**设计基线：驾驶舱（cockpit）。其余试验性主题/壳体已移除，历史由 Git 保存，不再并存第二套，避免 AI 与项目选错样式。

| 类别 | 资产 | 职责 | 当前边界 |
|---|---|---|---|
| Primitives | `primitives/base-primitives` | 表面、行容器、按钮底座三类原语 | 不含业务样式与组件 API |
| Design tokens | `tokens/cockpit-tokens` | 三层令牌（primitives / semantic / components），前缀 `--kw-`、924 行 CSS | 字面值只在 primitives 层；不包含主题取值 |
| Theme | `themes/cockpit-theme` | 驾驶舱 light / dark 语义取值 | 只翻颜色与材质，不覆盖几何 |
| Components | `components/button` | 按钮结构与状态 | 不包含产品业务动作 |
| Components | `components/dialog` | 模态对话框行为、结构与默认皮肤 | 焦点/宿主行为须按目标宿主验证 |
| Components | `components/input` | 输入控件、校验语义与默认皮肤 | 不拥有业务表单提交 |
| Components | `components/select` | 选择控件、键盘交互、默认皮肤；同包自包含 S05 可移植核心与 React/Vue 注入式绑定 | 不拥有业务数据查询；宿主绑定不静态引入框架 |
| Components | `components/table` | 表格结构、默认皮肤、查询、排序、分页与选择逻辑 | 静态 HTML 输出不等于完整客户端交互 |
| Components | `components/tabs` | 页内互斥切换：下划线页签、单行横滚与网格快选、无障碍状态机与运行时 | 不含外壳工作视图标签栏（Tabstrip） |
| Components | `components/toast` | 轻提示结构与控制器 | 不替代业务错误处理 |
| Icons | `icons/svg-icons` | lucide 1.96.0 全量 2537 个 SVG（线宽 1.75），索引 + 名单 + 标签 + sprite 链路 | 产品可使用自有图标集 |
| Shell / Layout | `layouts/console` | 驾驶舱五区布局：物理区域 + 12 个固定语义槽位绑定（`appearance/capabilities.json`，`kaiwu.shell-slots/1`）、导航承载声明（`appearance/navigation.json`，`kaiwu.navigation-layout/1`）、几何与状态内核、HTML 装配器 | 五区布局；槽位语义词典由 `shell-slots` 提供，导航解析与导航能力预检由 `navigation` 契约提供 |
| Shell / Layout | `layouts/topnav` | 顶栏 + 内容区布局：`header / content / overlay / drawer` 物理区域与 12 个固定语义槽位绑定、导航承载声明（`menubar` + 抽屉局部导航）、顶栏导航/递归分组菜单/账号菜单、手机抽屉与右浮层 HTML 装配器 | 不提供侧栏、标签带与底栏；与 `console` 共用同一导航契约、槽位词典与项目 Profile |
| Contract | `contracts/navigation` | 平台导航模型 `kaiwu.navigation/1` 与布局导航能力 `kaiwu.navigation-layout/1`：导航树注册校验、过滤、激活路径、导航根、局部导航、面包屑与预检 | 不含 DOM 与布局实现；页面与布局只消费解析结果 |
| Host binding | `bindings/view-bindings` | VNode 到宿主视图的绑定 | 仅承诺契约实际覆盖的宿主 |

以上是仓库中可发现的资产，不代表每项都已达到 stable。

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

`evidence/baseline.json` 登记资产自身尚未修复的缺陷（每条写明资产、断言与原因）形成棘轮：已登记缺陷不阻断，但任何新增回归立即让运行失败；资产修好后必须删除对应条目，不得放宽断言。当前 3 项已登记缺陷：input 的 label 未关联、dialog 缺少可访问标题、table 列宽手柄缺 `aria-valuenow`——这三项属资产修复，不在证据脚本内绕过。

**当前仍不成立的说法**：视觉回归基线比对（逐像素 diff）、真实业务页面级组合验收、性能预算实测仍未建立；在这三类证据补齐前，AI 不得把任何资产宣传为「已认证的生产级完整设计系统」。

## 当前缺口

- 活动布局有两套：`console`（五区）与 `topnav`（顶栏 + 内容区）；同一项目 Profile 对两套布局均可预检，统一应用通过 `?layout=console|topnav` 选择并装配。项目级布局偏好持久化 UI 尚未建立。
- 驾驶舱的视觉细节仍在逐项内化：`dialog` / `input` / `select` / `table` 已有独立皮肤文件（`appearance/look.css` + `appearance.json`），但统一应用业务页面仍使用页面内容样式，尚未切到组件皮肤与页面模板（由任务 #4 承接）。
- 业务区块/组合模式与基础组件的首批口径见设计系统与组件标准 §7.5–7.6（10 类模式、首批组件与统一状态矩阵），尚需按口径补齐活动模式资产并迁移组件状态故事。
- 页面模板口径已定（设计系统与组件标准 §7：概览、列表、详情、表单/编辑、设置 5 类），活动页面模板资产目录尚未建立；产品蓝图目录同样未建立。
- 资产体验中心当前由统一应用 `#/assets.catalog` 的**声明投影工作台**承担：主导航树按「槽位目录 → 应用外壳 → 页面模板 → 业务区块 → 基础组件 → 主题令牌 → 契约与绑定」组织，槽位/外壳/组件/主题/契约直接投影现行声明，页面模板与业务区块未建目录时标待建；顶部端（并排 / 桌面 / 平板 / 手机）与主题工具条，中间隔离 iframe 多端画布，切换时原位刷新并与 URL / 当前标签同步，不跳新页、不复制标签；通用预览宿主 `GET /assets/preview/:assetId?story=&theme=&end=` 只作内部调试入口。已接入 `console` 3 个多端故事（overview 三端、navigation-states 桌面/平板、mobile-drawer 手机）与 `topnav` 3 个多端故事（overview 三端、navigation-menu 桌面/平板、mobile-drawer 手机），故事通过 `props.slots` 声明覆盖槽位，其余层的资产故事待补齐。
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
