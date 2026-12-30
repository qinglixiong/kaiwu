# template-list

> 消费侧桶 `frontend` · 种类 `templates` · 版本 `0.2.0` · 来源 `platform/frontend/templates/list`

## 职责

列表页模板：按《设计系统与组件标准》§7.2 定义应用外壳内容区内的列表页骨架——页头 → 搜索/筛选/视图切换工具条 → 集合区（表格或卡片列表）→ 分页/批量操作条，并内置加载、首次空态、筛选无结果与错误四种状态视图。只定义区域、状态与响应式约束，不写业务数据、不复制外壳导航/顶栏/标签栏/底栏。

## 契约面

- 公开入口 `index.ts`：跨包只从这里 import 本包能力与类型，不直接引用 `src/` 内部文件。

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；源码为 `src/*.ts`（零第三方依赖、零平台引用）。

- `ListTemplate(props): VNode`：`state` 取 `normal / loading / empty / no-results / error / batch / row-actions`；`header / toolbar / collection / footer / stateAction` 由宿主以组件公开入口组合为 VNode 注入
- `renderToHtml(node, options): string`
- `h / cls / fragment / text / escapeHtml / assertProps`

区域落点以 `data-region` 标注（`page-header` / `toolbar` / `collection` / `footer`），状态以 `data-state` 与内置状态视图的 `data-state-view` 标注；具体业务内容由业务区块与基础组件组合，模板不把业务数据写死。

## 多端折叠规则

- 桌面：集合区以表格多列呈现；工具条单行横排。
- 平板：隐藏次要列或集合区容器内横向滚动（集合区内容 `max-inline-size: 100%`）。
- 手机（≤768px）：工具条子项单列堆叠；`batch` 状态下底部批量操作条贴底固定；集合区卡片化由宿主提供的集合区组件承担。

## 退出方式

项目侧删除 `assets/template-list/` 即完成退出；升级走显式同步（`copy-asset --diff` 审查后 `--upgrade --apply`），不静默覆盖本地修改。

## 外观皮肤

`appearance/look.css` + `appearance/appearance.json`：默认皮肤只消费驾驶舱语义令牌与模板绑定变量（`--tpl-*`）；宿主须先加载 `cockpit-tokens` 与 `base.css`。已知缺口见 `manifest.maturity.knownGaps`。
