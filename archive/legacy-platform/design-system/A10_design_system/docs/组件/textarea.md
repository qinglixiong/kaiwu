<!-- 自动生成：node delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# textarea · default

版本 0.1.0｜更新 2026-12-22｜来源 自研；参照 W3C WAI-ARIA APG Textbox（多行）与 Adobe Spectrum 文本域

## 何时用

> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。

## 部件

共 6 个可样式化部件：`root`、`label`、`field`、`placeholder`、`helper`、`error`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | field.bg = `var(--color-bg-surface)`<br>field.fg = `var(--color-text-primary)`<br>field.border = `var(--color-border-hairline)`<br>placeholder = `var(--color-text-tertiary)` |
| `hover` | 悬停 | field.border = `var(--color-border-strong)` |
| `active` | 按下 | field.border = `var(--color-border-strong)` |
| `focus-visible` | 键盘聚焦 | field.border = `var(--color-border-focus)`<br>field.ring = `var(--color-border-focus)` |
| `disabled` | 禁用 | field.bg = `var(--color-bg-disabled)`<br>field.fg = `var(--color-text-disabled)` |
| `selected` | 选中 | 不适用 |
| `invalid` | 校验失败 | field.border = `var(--color-border-danger)`<br>error = `var(--color-danger-text)` |
| `loading` | 加载中 | 不适用 |

## 尺寸档

| 档 | 中文 | 规格 |
|---|---|---|
| xs | 超小 | 不适用 |
| sm | 小 | min-height = `var(--size-control-sm)`<br>padding-x = `var(--space-inset-sm)`<br>padding-y = `var(--space-inset-xs)`<br>font = `var(--text-caption)` |
| md | 中 | min-height = `var(--size-control-md)`<br>padding-x = `var(--space-inset-md)`<br>padding-y = `var(--space-inset-sm)`<br>font = `var(--text-body)` |
| lg | 大 | min-height = `var(--size-control-lg)`<br>padding-x = `var(--space-inset-lg)`<br>padding-y = `var(--space-inset-md)`<br>font = `var(--text-body)` |
| xl | 超大 | 不适用 |

## 语义色

| 语义 | 底色 | 文字 |
|---|---|---|
| neutral | `—` | `—` |
| danger | `—` | `var(--color-danger-text)` |
| success | 不适用 | 不适用 |
| warning | 不适用 | 不适用 |
| info | 不适用 | 不适用 |

## 组件令牌

12 个，全部就地定义在 `look.css`：

`--textarea-min-height`、`--textarea-padding-x`、`--textarea-padding-y`、`--textarea-radius`、`--textarea-font`、`--textarea-bg`、`--textarea-fg`、`--textarea-placeholder`、`--textarea-border`、`--textarea-ring`、`--textarea-disabled-bg`、`--textarea-error`

## 布局

- **display**：flex
- **direction**：column
- **gap**：var(--space-stack-xs)
- **radius**：var(--radius-control)

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
