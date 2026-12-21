# shell/console —— 真版外壳契约

> 血统：tkb-hx-studio `frontend/base`（Vue3 真版）源码抽取。数字唯一来源 `contract.json`，`spec.ts` 是 TS 镜像，`shell.css` 只消费 `--hs-*`。

## 1. 五区与结构

```
frame（四周 2px，块间 2px）
├── topbar 顶栏：一行通栏，横跨左栏与内容两列
│   └── 左段横跨左栏宽度 = 桌面窗口按钮预留槽（默认 0，Web 上不可见）+ 折叠键（贴交界线）
├── body 下面一行：左栏与内容都从顶栏下沿开始
│   ├── rail 左栏：品牌行 / 快捷动作 / 三级导航 / 账户（148 展开 · 收起整条消失：不占宽度、不出图标条）
│   ├── main 内容列
│   │   ├── tabs 标签行 30（自己一块面板）
│   │   ├── center 内容区：页面主体 + 悬浮工具条 + 视图切换
│   │   └── bottom 底栏 30（无内容不占位）
│   └── right 右栏：浮层，只覆盖内容区（非模态）
└── drawer 手机左抽屉：<768 时左栏不占列，抽屉从顶栏下沿开始
```

面板基底：面板底 + 1px 发丝边 + 圆角 12 + 阴影一档（对位真版 `.fw-panel`）。

## 2. 几何（源码实测，非草案）

| 项 | 值 | 出处 |
|---|---|---|
| 行高 | 30（顶栏/标签/底栏全串这一个值） | tokens.css `--fw-row-h` |
| 间距 | 四周 2 / 块间 2 | `--fw-shell-gutter/gap` |
| 顶栏 | 通栏：横跨左栏与内容；左段 = 窗口按钮槽 + 折叠键，宽度跟左栏走 | contract.json `geometry.topbar` |
| 桌面窗口按钮槽 | `geometry.topbar.windowControlsWidth`（默认 0）→ `--hs-topbar-window-controls`；改成 78 之类即让出按钮位，左栏/内容/折叠键一起右移 | 本仓新增（豆包真机对照） |
| 左栏 | 默认 148 · 收起 0（不占宽度）· 拖 120–300；顶边 = 顶栏下沿，底边贴外壳底；收起/展开唯一入口在顶栏内，收起态悬停出浮层 | contract.json `geometry.rail` |
| 中栏最小 | 400 | layout.ts centerMin |
| 右栏 | 一律 overlay；偏好 clamp 240..视口×0.7；实际宽 min(视口−24, max(280, 偏好‖视口×0.3)) | layout.ts solveLayout |
| 右栏覆盖范围 | 上=顶栏+标签+16，右 12，下=实测底栏‖12，左=窗口按钮槽+左栏宽+12 | RightPanel.vue |
| 抽屉 | 宽 148，顶边 = 顶栏下沿，软遮罩，200ms | AppFrame.vue |
| 标签 | 高 30 · 关闭钮 16 · 圆角 6 · 0 标签也占位 | TabStrip / tokens |

**草案纠偏**：portable contract.json 写 44/34/32、右栏 280/0.45，源码不存在这些落地值（44/34/32 全串 30；右栏 240/0.3 + overlay 下限 280）。以源码为准，草案只留档。

## 3. 右栏三态与手机底部抽屉

- 桌面/紧凑：`overlay`（唯一形态）或 `closed`。`track`（占列）是真版历史形态，本仓不实现，只留契约字段。
- 非模态：容器 `pointer-events: none`，只有面板本身吃事件，画布照常拖。
- 收起用隐藏不用卸载：面板内滚动位置、表单、已加载数据保留。
- 手机 + dock=bottom 的工具窗 → 底部抽屉 `min(52vh, 440px)`，上圆角 16。

## 4. 断点与层级

- 五档语义断点：shell 768（换抽屉）/ wide 900 / stack 720 / compact 620 / tight 440。CSS `@media` 只能写语义值或 N−1。
- `autoCollapse 1024` 是左栏偏好，不是响应式档位。
- 层级固定：rail 20 / topbar 30 / drawer 40 / overlay 50 / modal 60 / toast 70。
- 动效只用 120/200/320 + ease-out / ease-in-out 两条曲线。

## 5. 浮层与内容区控件

- 所有下拉/菜单/选择器：fixed + teleport body + flip/shift/size，gap 4，限高 120–320。禁止各写 absolute。
- 悬浮工具条：高 36 · 项 30 · 圆角 10 · 内容区顶部居中 top 10 · 最大宽 calc(100% − 210px) · 面板底 94% + blur 6 · 手机只留图标。
- 视图切换：高 28 · 项 24 · 胶囊 · 右上 top 10 / right 10。
- 顶栏折叠：中段 ResizeObserver + MutationObserver 实测，放不下的次要动作进「更多」，常驻项永不收起。

## 6. 插槽（模块唯一入口）

| 槽 | 入口 | 放什么 |
|---|---|---|
| top-actions | `[data-shell-insert="top-actions"]` | 当前页动作带（溢出进更多） |
| canvas-toolbar | `[data-shell-insert="canvas-toolbar"]` | 悬浮工具条 |
| bottom | `bottom.register(item)` 返回注销函数 | 状态项（label/value/order/tone） |

模块不得抓类名、不得造第二套壳、不得覆盖控件高度与字号。

顶栏最左的窗口按钮位不是槽位、也不渲染按钮：它只是被 `--hs-topbar-window-controls` 撑开的空占位（桌面端关闭/最小化/最大化将来的位置），Web 上宽度 0。

## 7. 验收（对照 contract.json.acceptance）

1. 量尺：148/0、2px、30/30/30、顶栏通栏（横跨左栏）、左栏顶边 = 顶栏下沿、右栏覆盖范围四至；收起态悬停折叠键出浮层（200ms，四边内缩 8、底边留 8）。
2. 右栏开关画布不位移；浮层上翻、限高 320。
3. <768 顶栏同样通栏，抽屉从顶栏下沿开始 + 标签横滑 + 工具条图标化。
4. `node verify.mjs` + `node --test` + `npx tsc --noEmit` 全绿。
5. 视觉与真版并排截图对比。