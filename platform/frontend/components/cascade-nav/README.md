# cascade-nav · 任意多级级联导航状态机

平台级 headless 组件：只负责「每一级由上一级决定候选、浏览与打开分离、唯一真相源、诚实高亮」，不绑 DOM、框架、主题或具体行容器。

公开入口：`index.ts`（跨包只从这里 import 本包能力与类型，不直接引用 `src/`）。

## 框架绑定

- `createReactCascadeNavBinding(ReactApi)`：React 19 官方 Hook 绑定（`useCascadeNav(levels, initialSelected?)`），注入宿主 API、零框架静态 import；不渲染 DOM，只把纯状态机接到 React 状态。

## 用法

1. 声明各级 `CascadeLevelDef`：每级给 `action: 'browse' | 'open'` 与 `options(parentPath)`。
2. `initialCascadeState(levels, initialSelected?)` 从声明与深链建立唯一状态。
3. 用户点某一级时 `selectCascade(state, levels, index, optionId)`，更深层自动落到新分支首项。
4. `resolveCascade(levels, state)` 得到每级候选、选中、`honest` / `opened` 与 `openPath`。
5. 宿主把 `levels[i]` 直接绑定自己的标准行容器（平台里是 tabs 组件的 React 绑定，根节点挂 `.kw-row`），内容区只认 `openPath`。

## 为什么这样设计

继承热铁盒 `createWorkbench`（功能 › 模块 › 界面）的状态纪律，去掉写死的三级与业务假设：

- **唯一真相源 `open`**：各级选中一律由 `openPath` 推导，绝不各记各的，避免出现「打开的是 A，下级却列着 B」。
- **浏览 / 打开分离**：`browse` 级只换下一级候选，不覆盖已打开的工作；`open` 级才推进 `openPath`。
- **诚实高亮**：浏览路径与打开路径在本级之前分叉时，本级不高亮为打开态。
- **行容器纪律**：渲染归宿主绑定平台标准行容器 `.kw-row`（行高 / 内边距 / 间距唯一来源），本包不写任何几何或颜色。

与 `kaiwu.navigation/1` 的关系：后者是平台导航领域模型（主导航树、局部导航、深度预检），本包是页面内级联选择器的状态机，两者不互相取代。
