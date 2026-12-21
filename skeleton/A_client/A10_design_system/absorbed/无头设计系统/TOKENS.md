# 设计令牌宪法（三层一桥）

> 任何 UI 施工前先读这一页。令牌不是“每个 CSS 属性一个变量”，而是“每种决策只有一个 owner”。

## 1. 三层一桥

| 层 | 前缀 | 放什么 | 谁能用 | 例子 |
|---|---|---|---|---|
| **primitives** | `--hs-p-` | 原始刻度，只在这里出现字面值 | 只允许语义层引用 | `--hs-p-space-3`、`--hs-p-color-brand-500`、`--hs-p-size-control-md` |
| **semantic** | `--hs-s-` | 按用途命名的角色，不按组件命名 | 组件、页面、主题 | `--hs-s-space-card`、`--hs-s-color-bg-surface`、`--hs-s-font-body` |
| **components** | `--hs-c-` | 组件私有绑定（含契约投影 `-contract-`） | 只有该组件 | `--hs-c-button-padding-x-md`、`--hs-c-table-row-height` |
| ~~legacy~~ | 无前缀/`static`/`scale`/`alias`/`q`/`spec` | 已全部清零；出现即红灯 | 无 | 不再允许 |

前缀即层级，机器可判。原始刻度是**私有**的：`foundation/frontends/`、`projects/cockpit/`、`foundation/kernel/design/components/` 里出现 `var(--hs-p-*)` 一律红灯。
组件私有令牌只在所属组件内定义与消费；跨组件共用必须上提为 `--hs-s-*`。

## 2. 轴要分开

颜色、间距、尺寸、字体、圆角、阴影、动效、边框、密度是不同轴：

- **高度是尺寸轴**，不是间距轴。
- **内边距/外边距是间距轴**，不是尺寸轴。
- **表格行高是尺寸**，不是间距。
- **页面留白是布局角色**，不是卡片内边距。

## 3. 共享刻度，不共享角色

按钮的 12px 是“控件内部横向留白”，卡片的 12px 是“容器内边距”。数值可以碰巧一样，但角色不能共用一个 token。

```css
/* 对：同一张刻度表，不同角色 */
--hs-button-padding-x-md: var(--hs-space-field); /* 12 */
--hs-card-padding:        var(--hs-space-card);  /* 16 */

/* 错：按钮和卡片共用一个角色，改一个牵动另一个 */
--hs-button-padding-x-md: var(--hs-card-padding);
```

## 4. 当前刻度（规则，不抄数值）

> 数值只住两处：原始刻度在 `tokens/<套>/primitives.css`，几何在外壳契约 `shell/console/contract.json`。
> 本文只写"哪条规则成立"，要具体值直接看文件或跑门禁，避免文档与实现各说一套。

**单一几何不变量（用户裁决 2026-12-19）**：所有控件高取同一档、所有字号取同一档（含标题），
外壳行高由契约唯一给出；不随视口宽高变化，窄屏横向滚动而非重排。primitives 尺子保留多档，
仅供换整套品牌时引用；语义层当前全部指向同一档，门禁强制同值。

| 轴 | 规则 | 真源 |
|---|---|---|
| 间距 | 组内 < 相邻 < 字段 < 卡片 < 区块 < 页面；间距保留层级，不压成同一值 | `tokens/*/semantic.css` |
| 控件高 | xs / sm / md / lg 全部指向同一档 | 同上 |
| 外壳行高 | 唯一值，来自外壳几何契约，投影后全端一致 | `shell/console/contract.json` → `shell-geometry.generated.css` |
| 字号 | caption / label / body / emphasis / title / page-title / input 全部指向同一档，标题同正文 | `tokens/*/semantic.css` |
| 字重 | 按语义分层（正文 / 强调 / 标题 / 强），不套用字号"唯一同值" | 同上 |
| 圆角 | 控件 / 卡片 / 浮层 / 药丸四档角色 | 同上 |
| 按钮横向内边距 | sm / md / lg 分别绑定间距角色 | `tokens/*/components.css` |

## 5. 新值怎么进

按顺序问：

1. 刻度里有没有？没有，先证明它真的是新档，才加 primitives。
2. 新角色至少有两个真实使用方，才升级成语义令牌。
3. 只有一个组件需要的，留在 components，不进全局。
4. 页面一次性布局，用布局角色；不往全局塞。
5. 名字按三档前缀写，全称不缩写（`pagination` 不写 `pag`、`padding-x` 不写 `px`）；品牌名不进核心层。

## 6. 门禁

```bash
node verify.mjs --only=design
```

守护：

- 同一 scale 不允许两个档位解析成同一个值；
- **单一几何**：控件尺寸 xs/sm/md/lg 必须同值；字号 caption…page-title 必须同值且标题同正文（偏离即红灯）；
- 间距 inline < stack < field < card < section（间距保留层级，不随视口变化）；
- **视口独立**：CSS 禁止视口单位（vw/vh/dvh…）与尺寸类媒体查询（max/min-width、pointer、orientation）；
- 所有 `var(--hs-*)` 可解析；
- 原始刻度 `--hs-p-*` 不得被页面/组件直接消费；
- 每个令牌必须匹配 `--hs-p-*` / `--hs-s-*` / `--hs-c-*` 三档语法（`node J_governance/J03_rules/门禁/检查设计系统.mjs`）；
- 按钮/输入/表格的高度必须绑定共享尺寸角色；
- 旧名不允许再定义或引用；出现即红灯。

## 7. 旧名与覆盖面

旧命名体系（`--hs-scale-*`、`--hs-static-*`、`--hs-alias-*`、`--hs-q-*`、`--hs-spec-*` 以及无前缀的组件令牌）已一次性清除；再次出现即红灯。迁移规则在 `foundation/tools/migrate-tokens-v2.mjs`，历史由 Git 跟踪。手写 CSS 的裸色/裸 px/裸 z-index/裸时长由 `design` 检查拦；TSX 静态内联由 `design` 检查拦。

## 8. 样式归属（顶层规则）

| 层 | 拥有什么 | 不允许 |
|---|---|---|
| `foundation/frontends/<fw>/ui` + `foundation/kernel/design/components` | 组件视觉：背景、边框、圆角、阴影、颜色、字体、控件几何 | 不认识业务/壳/页面 |
| `foundation/frontends/<fw>/shell` | 外壳布局：位置、尺寸、断点、五区编排 | 不内联表面视觉；用 `.hs-panel`/`.hs-canvas` |
| `foundation/frontends/<fw>/modules` | 页面布局 class：页头/网格/分区/滚动权 | 不内联任何静态视觉或静态布局；用 PageShell/Section/Grid/Stack |
| 页面专属视觉 | 页面自己的 CSS 文件（如 `projects/<项目>/shared/ui/pages.css`） | 不塞进全局令牌，不内联到 TSX |

判断口径：**“长什么样”归 ui；“摆在哪、隔多远”归页面，但布局也写类，不写 `style` 对象。**

运行时例外：只有测量值/数据驱动值可以写 CSS 自定义属性（如 `--hs-right-width`、`--hs-col-w`），登记在 `foundation/tools/style-exceptions.json`；静态视觉与静态布局零内联。

`contract.json.spec` 是长相数据唯一源；`spec.generated.css` 由 `foundation/tools/build-specs.mjs` 生成，`look.css` 只写 class/data 选择器。

门禁：

```bash
node verify.mjs --only=design,modules
```

模块视图与外壳的 TSX 出现静态内联视觉即红灯；页面专属令牌只允许出现在页面 CSS 的局部作用域。

## 9. 外壳几何投影

外壳几何（rail / row / topbar / tabbar / 分页浮层 / toolbar / viewToggle / zIndex）的唯一真相源是
`foundation/kernel/design/shell/console/contract.json`。

生成物：`foundation/kernel/design/tokens/qoder/shell-geometry.generated.css`（`node foundation/tools/build-shell-tokens.mjs`）。
`tokens.css` 不再手写这些值；`generated` 检查在 verify 中比对投影是否过期。
