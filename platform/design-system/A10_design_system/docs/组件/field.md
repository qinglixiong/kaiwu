<!-- 自动生成：node delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# field · default

版本 0.2.0｜更新 2026-12-22｜来源 自研；参照 W3C WAI Forms Tutorial 2025（label/aria-describedby/aria-invalid）

## 何时用

> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。

## 部件

共 5 个可样式化部件：`root`、`label`、`control`、`hint`、`error`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | root.fg = `var(--color-text-primary)` |
| `hover` | 悬停 | 不适用 |
| `active` | 按下 | 不适用 |
| `focus-visible` | 键盘聚焦 | root.ring = `var(--color-border-focus)` |
| `disabled` | 禁用 | root.bg = `var(--color-bg-disabled)`<br>root.fg = `var(--color-text-disabled)` |
| `selected` | 选中 | 不适用 |
| `invalid` | 校验失败 | root.border = `var(--color-danger-text)` |
| `loading` | 加载中 | 不适用 |

## 尺寸档

| 档 | 中文 | 规格 |
|---|---|---|
| sm | 小 | 不适用 |
| md | 中 | control-height = `var(--size-control-md)`<br>padding-x = `var(--space-inset-sm)` |
| lg | 大 | 不适用 |
| xs | 超小 | 不适用 |
| xl | 超大 | 不适用 |

## 语义色

| 语义 | 底色 | 文字 |
|---|---|---|
| brand | `var(--color-brand-bg)` | `var(--color-brand-text-on)` |

## 组件令牌

12 个，全部就地定义在 `look.css`：

`--field-gap`、`--field-label-fg`、`--field-label-font`、`--field-control-height`、`--field-control-border`、`--field-control-radius`、`--field-control-bg`、`--field-control-fg`、`--field-control-font`、`--field-hint-fg`、`--field-error-fg`、`--field-ring`

## 布局

- **display**：grid
- **gap**：var(--space-stack-xs)
- **font**：var(--text-body)

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
