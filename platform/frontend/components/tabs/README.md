# tabs

> 消费侧桶 `frontend` · 种类 `components` · 版本 `0.4.0` · 来源 `platform/frontend/components/tabs`

## 职责

页内页签（Tabs）标准组件：在同一内容区里切换互斥的分类/视图。根节点使用平台标准行容器 `.kw-row`，单行不换行；窄屏横向滚动并在溢出时显示左右箭头；点击已选页签或行首网格按钮弹出网格快选面板。

## 契约面

- 公开入口 `index.ts`：跨包只从这里 import 本包能力与类型，不直接引用 `src/` 内部文件。

对外只通过 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 暴露：

- `createReactTabsBinding(ReactApi)`：React 19 官方薄绑定（直接渲染 React 元素，复用纯状态机）
- `renderTabs(props): string`：服务端/静态渲染（WAI-ARIA `tablist` / `tab` / `tabpanel`，roving tabindex）
- `initialState / selectTab / togglePicker / moveFocus`：零 DOM 纯状态机（键盘自动激活、禁用项跳过）
- `createReactTabsBinding(React)`：唯一结构产出与唯一行为归属（溢出同步、网格快选、键盘与 roving tabindex，选择经 `onChange` 交给宿主）
- `appearance/look.css` + `appearance/appearance.json`：标准皮肤，只消费驾驶舱令牌

## 使用约束

- 页内互斥切换只用本组件；宿主不得另写第二套页签样式或脚本。
- 面板用 `data-kw-tabs-panel="<key>"` 与 `data-kw-tabs-value="<id>"` 关联，根节点 `key` 唯一。
- 外壳顶部可关闭的工作视图标签栏（Tabstrip）状态机不同，不属于本组件。
- 宿主须先加载 `tokens`、`base`、`row` 与 `tabs` 皮肤。

## 退出方式

删除 `platform/frontend/components/tabs` 与样式路由 `/assets/tabs.css`，并移除资产中心与工作台对它的引用即可退出；不依赖其它包的私有实现。
