# Kaiwu 前端资产入口

本目录承载可被独立产品按需消费的前端能力资产。它不是强制 UI 框架，也不拥有产品业务页面、业务数据或产品路由。

**平台底座优先**：新增任何能力、资产或样板前，先判断底座是否已覆盖；有则消费，不得自造第二份。底座支柱、三条硬纪律与准入顺序的唯一 owner 是[设计系统与组件标准](../governance/standards/设计系统与组件标准.md) §0；前端总体架构、资产分层与验收边界见 [Kaiwu 目标架构](../governance/architecture/Kaiwu目标架构.md) §7。

## 资产发现

平台前端只维护一套设计基线：驾驶舱（cockpit），不再并存试验性主题或壳体。资产身份、版本、来源与可退出性以机器清单为唯一事实源：

- [能力资产目录](../governance/standards/能力资产目录.json)（由资产版本清单生成，不可手工编辑）
- [资产版本清单](../governance/standards/资产版本清单.json)

每项资产的职责、公开面、依赖、边界与证据以该资产目录内的 `README.md`、`manifest.json`、`contract.d.ts` 和 `tests/` 为准，本页不复制逐项边界。

| 类别 | 目录 | 已登记资产 |
|---|---|---|
| Primitives | [primitives/](./primitives/) | `base-primitives`、`trigger-contract` |
| Design tokens / Theme | [tokens/](./tokens/)、[themes/](./themes/) | `cockpit-tokens`、`cockpit-theme` |
| Components | [components/](./components/) | `button`、`input`、`select`、`checkbox`、`switch`、`table`、`tabs`、`dialog`、`toast`、`cascade-nav`、`cascade-dropdown` |
| Icons | [icons/](./icons/) | `svg-icons` |
| Shells | [shells/](./shells/) | 形态资产 [forms/](./shells/forms/)（6 个外壳族 × 29 套布局，一族一个资产目录、一套布局一份 `layouts/*.json`）；实现在 [implementations/](./shells/implementations/)（`console`、`topnav`、`partition`，只做渲染不出资产）；归属由 [registry.ts](./shells/registry.ts) 审计 |
| 行程与槽位 | [../public/contracts/](../public/contracts/) | 布局轨道 [`layout-tracks`](../public/contracts/layout-tracks/)、布局算法 [`shell-layout`](../public/contracts/shell-layout/)（`kaiwu.shell-layout/3`）、16 个语义槽位 [`shell-slots`](../public/contracts/shell-slots/)；页面布局不再单独成层，区域切分由外壳布局的 `grid`/`containers` 声明 |
| Page Template | [templates/](./templates/) | `list`（[`platform/frontend/templates/list`](./templates/list/)） |
| Runtime / Binding | [runtime/](./runtime/)、[bindings/](./bindings/) | `view-runtime`、`view-bindings`（框架适配在 [bindings/adapters/](./bindings/adapters/)） |
| Contracts | [public/contracts/](../public/contracts/) | 前端相关公开契约为 [`shell-slots`](../public/contracts/shell-slots/)、[`navigation`](../public/contracts/navigation/)、[`asset-preview`](../public/contracts/asset-preview/) |

**跨资产约定**

- 所有组件包只通过仓内唯一的公开入口 `index.ts` 暴露能力与类型，跨包不直接引用 `src/`；组件皮肤 `appearance/look.css` 统一登记在平台应用样式栈（`platform/app/assets.ts`），预览与业务页面同栈加载，不内联副本。
- 应用外壳的 16 个固定语义槽位属于 [`shell-slots`](../public/contracts/shell-slots/)（`kaiwu.shell-slots/2`）；导航树、局部导航、激活路径与切换预检属于 [`navigation`](../public/contracts/navigation/)（`kaiwu.navigation/1`）。外壳声明它提供哪些区域、每个槽位落在哪个区域、三档断点怎么变、以及承载要求的答复；页面布局只声明内容区的区域切分、插入点与对外壳的承载要求；业务模块只声明槽位与导航需求，页面不自绘导航。
- 品类与样板间以[品类目录](../governance/standards/品类目录.json)（`kaiwu.category-catalog/1`）和[设计系统与组件标准](../governance/standards/设计系统与组件标准.md) §8 为唯一 owner：一份共享契约 + 若干变体资产 + 一间可点可看的样板间；当前样板间入口在资产中心 `?view=category&category=dropdown`。
- 资产体验中心由统一应用 `#/assets.catalog` 的声明投影工作台承担，默认落地页为真实运行外壳上的资产总览；预览入口、层级与交互规则见[资产预览与体验中心 ADR](../governance/decisions/adr/ADR-20261229-资产预览与体验中心.md)与设计系统标准 §7.4，不在本页重复实现细节。
- 成熟度只写在各资产自己的 `manifest.json`（`maturity.level` / `maturity.knownGaps`），由资产中心直接投影；不另建汇总清单、报告或台账。

## 当前边界

- **渲染与宿主**：按[无头核心与真实框架绑定架构](../governance/decisions/adr/ADR-20261230-无头核心与真实框架绑定架构.md)，正式消费形态为“无头核心 + React/Vue 真实框架薄绑定”。11 个组件、两套布局与列表页模板具备 React 19 薄绑定；`select` 另具备 Vue 3 薄绑定，其余组件当前不承诺 Vue 绑定。`view-runtime` 只定义结构节点协议，`view-bindings` 是组件与布局共享的框架绑定翻译层；不向消费侧暴露 HTML 字符串协议。
- **外壳**：6 个外壳族（region-1…6）共 29 套布局，每套三端（桌面 / 平板 / 手机）各自独立栅格、外观档与来源许可证；同一项目 Profile 对所有档均可预检：预览按 `/assets/preview/<族>?algorithm=<布局档>&end=<desktop|tablet|mobile>` 打开某一档的某一端，`/assets/diagnose/<族>` 看它的三端几何与槽位落位审计。`console`、`topnav` 仍是独立实现，`partition` 承担声明式外壳的通用渲染。
- **页面模板与业务区块**：页面模板已建列表页 1 类；概览、详情、表单/编辑、设置 4 类与业务区块/组合模式、产品蓝图目录尚未建立。
- **证据边界**：视觉回归基线比对（逐像素 diff）、真实业务页面级组合验收与性能预算实测尚未建立；资产清单尚未表达体验兼容矩阵与性能预算。在这几类证据补齐前，不得把资产宣传为“已认证的生产级完整设计系统”。

## 组合原则

- 主题与外壳正交：同一外壳可切换主题，同一主题可用于多种外壳；外壳与页面布局是两层独立选择，换外壳不改页面布局的区与插入点。
- Components 与 Patterns 不等价；业务区块需要定义组合行为、状态、数据接口与响应式表现。
- Page Template 与 Product Blueprint 不等价：前者是单页结构，后者是多页面产品起始方案。
- 产品可完全自建前端，也可按需消费资产；产品安装后拥有自己的资产副本，升级必须差异审查，不能静默覆盖产品定制。

## AI 使用路径

1. 先读产品自己的体验目标、目标用户和核心任务。
2. 通过本入口和机器资产目录发现资产，再读取具体资产的 README、manifest、contract、源码与 tests。
3. 检查依赖、版本、宿主、主题、Shell 与模板兼容性。
4. 先组合真实页面并预览，再连接产品 API 与业务状态。
5. 验证交互、视觉、响应式、无障碍与性能；没有证据的维度明确标为未验证。
