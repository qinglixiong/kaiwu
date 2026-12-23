<!-- 自动生成：node delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# tabs · default

版本 0.2.0｜更新 2026-12-22｜来源 自研；参照 W3C WAI-ARIA APG Tabs Pattern 2025 与 Material 3 的页签形态

## 何时用

> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。

## 部件

共 2 个可样式化部件：`root`、`tab`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | root.fg = `var(--color-text-secondary)` |
| `hover` | 悬停 | root.fg = `var(--color-brand-text)` |
| `active` | 按下 | 不适用 |
| `focus-visible` | 键盘聚焦 | root.ring = `var(--color-border-focus)` |
| `disabled` | 禁用 | root.fg = `var(--color-text-disabled)` |
| `selected` | 选中 | root.fg = `var(--color-brand-text)`<br>root.border = `var(--color-brand-bg)` |
| `invalid` | 校验失败 | 不适用 |
| `loading` | 加载中 | 不适用 |

## 尺寸档

| 档 | 中文 | 规格 |
|---|---|---|
| sm | 小 | 不适用 |
| md | 中 | height = `var(--size-control-md)`<br>padding-x = `var(--space-inset-sm)` |
| lg | 大 | 不适用 |
| xs | 超小 | 不适用 |
| xl | 超大 | 不适用 |

## 语义色

| 语义 | 底色 | 文字 |
|---|---|---|
| brand | `var(--color-brand-bg)` | `var(--color-brand-text-on)` |

## 组件令牌

9 个，全部就地定义在 `look.css`：

`--tabs-border`、`--tabs-fg`、`--tabs-fg-selected`、`--tabs-indicator`、`--tabs-gap`、`--tabs-height`、`--tabs-ring`、`--tabs-duration`、`--tabs-ease`

## 布局

- **display**：flex
- **align**：center
- **gap**：var(--space-inline-sm)
- **radius**：var(--radius-none)
- **font**：var(--text-body)

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
