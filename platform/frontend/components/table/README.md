# table

> 消费侧桶 `frontend` · 种类 `components` · 版本 `0.5.0` · 来源 `platform/frontend/components/table`

## 职责

标准声明式表格能力：列模型、多键排序、列筛选与全局搜索、分页、行选择、列显隐/顺序/宽度/固定与状态行（空/加载/错误/禁用），输出结构 VNode 或按 `01-html-serialize-v1` 输出 HTML 字符串。
项目安装后在项目内部独立运行，不依赖平台运行时；纯函数 HTML 字符串渲染与交互事件委托均可使用，不强制统一渲染技术。

## 契约面

- 公开入口 `index.ts`：跨包只从这里 import 本包能力与类型，不直接引用 `src/` 内部文件。

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；源码为 `src/*.ts`（零第三方依赖、零平台引用），不暴露内部实现文件。

- `Table(props): VNode`
- `createReactTableBinding(ReactApi)` / `toReactTableNode(React, node)`：React 19 官方薄绑定（宿主注入 API，资产内零 React 静态 import；事件接线复用 compute-* 纯函数）
- `renderToHtml(node, options): string`（`01-html-serialize-v1`，事件函数默认拒绝 / `omit` 显式丢弃 / 危险 URL 拒绝 / `script|style` 原始文本需 `{ allowRawText: true }`）
- `h / cls / fragment / text / iconVNode / escapeHtml`
- `normalizeColumns / applyTableQuery / formatCellValue / rowKeyOf / isRowSelectable / selectionSummary / sortStateOf`
- `toggleSort / sortRows / filterRowsByColumns / filterRowsByGlobal / paginateRows / toggleRowSelection / toggleAllPageSelection`

交互接管：静态 HTML 输出不等于交互已实现。组件输出 `data-sort-field`、`data-page-action`、`data-row-select`、`data-select-all` 等委托钩子，由项目侧客户端事件委托接线；默认拒绝 `on*` 事件属性，须丢弃时显式传 `{ eventHandlers: 'omit' }`。

## 退出方式

项目侧删除 `assets/table/` 即完成退出；升级走显式同步（`copy-asset --diff` 审查后 `--upgrade --apply`），不静默覆盖本地修改。本包不注册、不上报、不依赖其它能力包。
`tests/uninstall.test.ts` 以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切与依赖闭包

- `archive/legacy-platform/app-shell/A01_view/src/table.mjs` → `src/table.ts`
- `archive/legacy-platform/app-shell/A01_view/src/headless/vnode.mjs` → `src/runtime.ts`（含 `escapeHtml`）
- `archive/legacy-platform/app-shell/A01_view/src/headless/serialize.mjs` → `src/serialize.ts`
- `archive/legacy-platform/client-runtime/A05_compute/src/table/{columns,sorting,filtering}.mjs` → `src/compute-core.ts`
- `archive/legacy-platform/client-runtime/A05_compute/src/table/{pagination,selection,column-state,query}.mjs` → `src/compute-query.ts`

## 外观皮肤

`appearance/look.css` + `appearance/appearance.json`：默认皮肤只消费驾驶舱语义令牌与组件绑定变量；宿主须先加载 `cockpit-tokens` 与 `base.css`。
