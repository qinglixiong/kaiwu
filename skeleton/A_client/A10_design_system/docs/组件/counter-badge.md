<!-- 自动生成：node I_delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# counter-badge · default

版本 0.1.0｜更新 2026-12-21｜来源 自研；参照 Vega Counter Badge / MD3 Badge / changedetection.io 常驻计数范式

## 何时用

计数角标（counter-badge）标注"某宿主上当前有多少项需要注意"，常驻显示，不因选中宿主而消失。

- 需要一眼扫出哪个分组里有异常项，且异常是**持续状态**（只要没修就一直在）。
- 宿主是静态标识或导航项，角标挂在宿主的 trailing-top 角上，不占行内空间。
- 值为 0、状态未取到或已过期时，整个角标不渲染（零噪声、不拿旧数冒充）。

## 何时不用

- 信息是"可消除的新消息"（读完即清）且宿主是可点击操作——那是通知徽标，读完应消失。
- 需要读者长期驻留阅读的文字状态（如"已废弃"）——用 tag/lozenge 行内标，不做角标。
- 一个宿主上要标多个数——一个宿主只放一个角标，多了就失去扫读意义。

## 为什么常驻角标是正当范式

"角标必须点掉消失"只是**未读消息**这一个场景的行为，不是 badge 组件的定义特征。行业里常驻计数角标广泛存在：

- **Vega（Global Payments）Counter Badge**：明确区分 `bg-danger`（需要注意）与 `bg-action`（纯计数），标注"对应区块里有多少项需要注意"，常驻附着在导航项/标签上。
- **changedetection.io sidebar**：专门把计数角标改成 always visible，理由是"让用户一眼看出多少项需要注意"。
- **Ant Design Badge**：提供 `showZero` / `overflowCount`，从不要求"点掉消失"。

因此本组件的判定标准是**信息是否持续**，不是"能不能点掉"。常驻状态用常驻角标，与行业一致。

## 约束

- 几何值全部引用 A10 令牌（`--size-counter-badge-*`），不在消费层写死尺寸或偏移。
- 角标自身 `aria-hidden="true"`，可读名称并入宿主（如 `aria-label="域 J，1 层门禁红"`）。
- 计数封顶：超过 9 显示 `9+`；无障碍名称仍报真实数，不因视觉封顶而失真。

## 部件

共 2 个可样式化部件：`root`、`value`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | bg = `var(--color-badge-state-fail-bg)`<br>fg = `var(--color-badge-state-fail-fg)`<br>border = `var(--color-bg-surface)` |
| `hover` | 悬停 | 不适用 |
| `active` | 按下 | 不适用 |
| `focus-visible` | 键盘聚焦 | 不适用 |
| `disabled` | 禁用 | 不适用 |
| `selected` | 选中 | 不适用 |
| `invalid` | 校验失败 | 不适用 |
| `loading` | 加载中 | 不适用 |

## 尺寸档

| 档 | 中文 | 规格 |
|---|---|---|
| xs | 超小 | 不适用 |
| sm | 小 | diameter = `var(--size-counter-badge-diameter)`<br>offset = `var(--size-counter-badge-offset)`<br>font = `var(--text-caption)` |
| md | 中 | 不适用 |
| lg | 大 | 不适用 |
| xl | 超大 | 不适用 |

## 语义色

| 语义 | 底色 | 文字 |
|---|---|---|
| danger | `var(--color-badge-state-fail-bg)` | `var(--color-badge-state-fail-fg)` |
| action | `var(--color-badge-state-ok-bg)` | `var(--color-badge-state-ok-fg)` |

## 组件令牌

7 个，全部就地定义在 `look.css`：

`--counter-badge-diameter`、`--counter-badge-offset`、`--counter-badge-min-width`、`--counter-badge-bg`、`--counter-badge-fg`、`--counter-badge-border`、`--counter-badge-padding-x`

## 布局

- **display**：inline-flex
- **align**：center
- **radius**：var(--radius-pill)
- **position**：absolute
- **anchor**：top-end

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
