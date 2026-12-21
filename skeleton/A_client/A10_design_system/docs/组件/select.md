<!-- 自动生成：node I_delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# select · default

版本 0.2.0｜更新 2026-12-22｜来源 自研；参照 W3C Design Tokens 2025.10 与 Adobe Spectrum 三档

## 何时用

> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。

## 部件

共 6 个可样式化部件：`root`、`label`、`field`、`chevron`、`menu`、`option`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | field.bg = `var(--color-bg-surface)`<br>field.border = `var(--color-border-hairline)`<br>option.bg = `var(--color-bg-surface)` |
| `hover` | 悬停 | field.border = `var(--color-border-strong)`<br>option.bg = `var(--color-bg-hover)` |
| `active` | 按下 | 不适用 |
| `focus-visible` | 键盘聚焦 | field.border = `var(--color-border-focus)`<br>field.ring = `var(--color-border-focus)` |
| `disabled` | 禁用 | field.bg = `var(--color-bg-disabled)`<br>field.fg = `var(--color-text-disabled)` |
| `selected` | 选中 | option.bg = `var(--color-bg-selected)`<br>option.fg = `var(--color-text-primary)` |
| `invalid` | 校验失败 | field.border = `var(--color-border-danger)` |
| `loading` | 加载中 | 不适用 |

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
| neutral | `—` | `—` |
| danger | `—` | `—` |
| success | 不适用 | 不适用 |
| warning | 不适用 | 不适用 |
| info | 不适用 | 不适用 |

## 组件令牌

9 个，全部就地定义在 `look.css`：

`--select-height`、`--select-padding-x`、`--select-radius`、`--select-bg`、`--select-border`、`--select-fg`、`--select-option-bg`、`--select-option-hover`、`--select-option-selected`

## 布局

- **display**：inline-flex
- **align**：center
- **gap**：var(--space-inline-sm)
- **menu**：var(--elevation-overlay)
- **radius**：var(--radius-control)

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
