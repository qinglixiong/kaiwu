# layout-tracks — 排布轨道与几何求解

`kaiwu.layout-tracks/1` 定义「一个区占多宽、多高」的**尺寸策略词汇**与**像素求解**。它解决的是声明里 `"232px"` 这类裸字符串无法表达意图、也无法被校验、每个消费方各自 `if` 一遍的问题。

## 五种轨道策略

五种策略与 CSS Grid 的标准轨宽函数一一对应，不自造表达式：

| 策略 | 语义 | CSS 输出 |
|---|---|---|
| `fixed` | 固定像素 | `232px` |
| `flex` | 按权重分剩余空间，可带下限 | `1fr` / `minmax(480px, 1fr)` |
| `auto` | 由内容决定，可带下限 | `auto` / `minmax(320px, auto)` |
| `bounded` | 在上下限之间 | `minmax(200px, 280px)` |
| `capped` | 由内容决定但不超过上限 | `fit-content(320px)` |

同一份声明给出两样东西：给浏览器的 CSS（`layoutTracksCss`）与平台自己算的像素解（`resolveLayoutTracks`）。两者出自同一张表，所以「CSS 说 232」与「溢出判断说 240」这种打架不会发生。

## 求解口径

- 起点：`fixed` 取自身像素，`flex` / `auto` 取下限，`bounded` 取 `min`，`capped` 取 `min(内容, 上限)`。
- 有富余：富余只给 `flex`，按权重分；分不干净的余量再滚一轮，最多 4 轮。
- 不够用：只收缩可缩轨（`auto` / `bounded` / `flex`），缩到各自下限为止；`fixed` 不动——固定侧栏不会因为窗口变窄而自己变窄，溢出交给外层承担。

`resolveLayoutRegions` 在求解之上算每个区的矩形：区域可跨列跨行（同一 token 在相邻格重复），矩形取最小/最大行列包络，与 CSS 的 `grid-area` 语义一致。间距先扣再分，总宽不会超出容器。

## 共用词汇

- `LAYOUT_WIDTH_STEPS`（`narrow` / `medium` / `wide` / `fluid`）与页面布局契约的区宽档是同一套词，像素阈值只有 `LAYOUT_WIDTH_STEP_PX` 一份。
- `LAYOUT_BREAKPOINTS`（`desktop` / `tablet` / `mobile`）与外壳契约同一套名字，下界在 `LAYOUT_BREAKPOINT_MIN_WIDTH`：1120 起桌面、768 起平板。

## 公开接口

- 常量：`LAYOUT_TRACK_KINDS`、`LAYOUT_WIDTH_STEPS`、`LAYOUT_WIDTH_STEP_PX`、`LAYOUT_BREAKPOINTS`、`LAYOUT_BREAKPOINT_MIN_WIDTH`、`LAYOUT_GAP_PX`
- 类型：`LayoutTrack`、`LayoutTrackKind`、`LayoutWidthStep`、`LayoutBreakpoint`、`LayoutRegionRect`、`LayoutGridSize`、`LayoutTrackValidation`
- 纯函数：`validateLayoutTracks`、`layoutTrackCss`、`layoutTracksCss`、`layoutTrackIsFlexible`、`resolveLayoutTracks`、`resolveLayoutRegions`、`layoutBreakpointOf`、`layoutWidthStepPx`

## 最小声明

```json
{
  "columns": [
    { "kind": "fixed", "px": 232 },
    { "kind": "flex", "weight": 1, "min": 320 }
  ],
  "rows": [
    { "kind": "fixed", "px": 48 },
    { "kind": "flex", "weight": 1 },
    { "kind": "fixed", "px": 28 }
  ]
}
```

对应 CSS：`grid-template-columns: 232px minmax(320px, 1fr)`、`grid-template-rows: 48px 1fr 28px`。
