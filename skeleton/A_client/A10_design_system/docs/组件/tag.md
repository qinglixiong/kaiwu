<!-- 自动生成：node I_delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# tag · default

版本 0.1.0｜更新 2026-12-20｜来源 自研；参照 W3C Design Tokens 2025.10 与 Adobe Spectrum 三档

## 何时用

> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。

## 部件

共 4 个可样式化部件：`root`、`label`、`icon`、`close`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | bg = `var(--color-brand-bg-soft)`<br>fg = `var(--color-brand-text)` |
| `hover` | 悬停 | bg = `var(--color-bg-hover)` |
| `active` | 按下 | 不适用 |
| `focus-visible` | 键盘聚焦 | ring = `var(--color-border-focus)` |
| `disabled` | 禁用 | bg = `var(--color-bg-disabled)`<br>fg = `var(--color-text-disabled)` |
| `selected` | 选中 | bg = `var(--color-bg-selected)`<br>border = `var(--color-border-strong)` |
| `invalid` | 校验失败 | bg = `var(--color-danger-bg-soft)`<br>fg = `var(--color-danger-text)` |
| `loading` | 加载中 | 不适用 |

## 尺寸档

| 档 | 中文 | 规格 |
|---|---|---|
| xs | 超小 | 不适用 |
| sm | 小 | height = `var(--size-control-sm)`<br>padding-x = `var(--space-inset-sm)`<br>font = `var(--text-caption)` |
| md | 中 | height = `var(--size-control-md)`<br>padding-x = `var(--space-inset-md)`<br>font = `var(--text-caption)` |
| lg | 大 | 不适用 |
| xl | 超大 | 不适用 |

## 语义色

| 语义 | 底色 | 文字 |
|---|---|---|
| brand | `var(--color-brand-bg-soft)` | `var(--color-brand-text)` |
| danger | `var(--color-danger-bg-soft)` | `var(--color-danger-text)` |
| success | `var(--color-success-bg-soft)` | `var(--color-success-text)` |
| warning | `var(--color-warning-bg-soft)` | `var(--color-warning-text)` |
| info | `var(--color-bg-sunken)` | `var(--color-text-secondary)` |

## 组件令牌

7 个，全部就地定义在 `look.css`：

`--tag-height`、`--tag-padding-x`、`--tag-radius`、`--tag-font`、`--tag-bg`、`--tag-fg`、`--tag-border`

## 布局

- **display**：inline-flex
- **align**：center
- **gap**：var(--space-inline-sm)
- **radius**：var(--radius-pill)

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
