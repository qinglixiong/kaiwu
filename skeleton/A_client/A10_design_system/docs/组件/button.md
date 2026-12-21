<!-- 自动生成：node I_delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# button · default

版本 0.2.0｜更新 2026-12-21｜来源 自研；参照 W3C WAI-ARIA APG Button pattern、WCAG 2.2 AA 与 A10 设计令牌

## 何时用

> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。

## 部件

共 4 个可样式化部件：`root`、`label`、`icon`、`spinner`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | root.bg = `var(--color-brand-bg)`<br>root.fg = `var(--color-brand-text-on)`<br>root.border = `transparent` |
| `hover` | 悬停 | root.bg = `var(--color-brand-bg-hover)` |
| `active` | 按下 | root.bg = `var(--color-brand-bg-active)` |
| `focus-visible` | 键盘聚焦 | root.ring = `var(--color-border-focus)`<br>root.ring-width = `var(--border-strong)` |
| `disabled` | 禁用 | root.bg = `var(--color-bg-disabled)`<br>root.fg = `var(--color-text-disabled)` |
| `selected` | 选中 | 不适用 |
| `invalid` | 校验失败 | root.bg = `var(--color-danger-bg)`<br>root.fg = `var(--color-brand-text-on)` |
| `loading` | 加载中 | root.bg = `var(--color-brand-bg-hover)`<br>spinner = `var(--color-brand-text-on)` |

## 尺寸档

| 档 | 中文 | 规格 |
|---|---|---|
| xs | 超小 | 不适用 |
| sm | 小 | height = `var(--size-control-sm)`<br>padding-x = `var(--space-inset-sm)` |
| md | 中 | height = `var(--size-control-md)`<br>padding-x = `var(--space-inset-md)` |
| lg | 大 | height = `var(--size-control-lg)`<br>padding-x = `var(--space-inset-lg)` |
| xl | 超大 | 不适用 |

## 语义色

| 语义 | 底色 | 文字 |
|---|---|---|
| brand | `var(--color-brand-bg)` | `var(--color-brand-text-on)` |
| danger | `var(--color-danger-bg)` | `var(--color-brand-text-on)` |
| success | `var(--color-success-bg)` | `var(--color-brand-text-on)` |
| warning | `var(--color-warning-bg)` | `var(--color-brand-text-on)` |
| info | `var(--color-brand-bg-soft)` | `var(--color-brand-text)` |

## 组件令牌

13 个，全部就地定义在 `look.css`：

`--button-height`、`--button-padding-x`、`--button-gap`、`--button-radius`、`--button-font`、`--button-bg`、`--button-bg-hover`、`--button-bg-active`、`--button-fg`、`--button-border`、`--button-ring`、`--button-duration`、`--button-ease`

## 布局

- **display**：inline-flex
- **align**：center
- **justify**：center
- **gap**：var(--space-inline-sm)
- **radius**：var(--radius-control)
- **font**：var(--text-body-strong)
- **transition**：var(--motion-duration-fast) var(--motion-ease-standard)

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
