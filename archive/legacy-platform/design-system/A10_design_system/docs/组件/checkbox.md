<!-- 自动生成：node delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# checkbox · default

版本 0.1.0｜更新 2026-12-22｜来源 自研；参照 W3C WAI-ARIA APG Checkbox 与 Adobe Spectrum 复选框

## 何时用

> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。

## 部件

共 6 个可样式化部件：`root`、`label`、`input`、`box`、`check`、`text`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | box.bg = `var(--color-bg-surface)`<br>box.border = `var(--color-border-strong)` |
| `hover` | 悬停 | box.border = `var(--color-border-focus)` |
| `active` | 按下 | box.border = `var(--color-border-focus)` |
| `focus-visible` | 键盘聚焦 | box.ring = `var(--color-border-focus)` |
| `disabled` | 禁用 | box.bg = `var(--color-bg-disabled)`<br>box.border = `var(--color-border-hairline)`<br>text.fg = `var(--color-text-disabled)` |
| `selected` | 选中 | box.bg = `var(--color-brand-bg)`<br>box.border = `var(--color-brand-bg)`<br>check.fg = `var(--color-brand-text-on)` |
| `invalid` | 校验失败 | box.border = `var(--color-border-danger)` |
| `loading` | 加载中 | 不适用 |

## 尺寸档

| 档 | 中文 | 规格 |
|---|---|---|
| xs | 超小 | 不适用 |
| sm | 小 | size = `var(--size-control-sm)`<br>font = `var(--text-caption)` |
| md | 中 | size = `var(--size-control-md)`<br>font = `var(--text-body)` |
| lg | 大 | size = `var(--size-control-lg)`<br>font = `var(--text-body)` |
| xl | 超大 | 不适用 |

## 语义色

| 语义 | 底色 | 文字 |
|---|---|---|
| neutral | `—` | `—` |
| brand | `—` | `—` |
| danger | `—` | `—` |
| success | 不适用 | 不适用 |
| warning | 不适用 | 不适用 |
| info | 不适用 | 不适用 |

## 组件令牌

9 个，全部就地定义在 `look.css`：

`--checkbox-size`、`--checkbox-box-bg`、`--checkbox-border`、`--checkbox-checked-bg`、`--checkbox-checked-border`、`--checkbox-check-color`、`--checkbox-focus-ring`、`--checkbox-disabled-bg`、`--checkbox-error`

## 布局

- **display**：inline-flex
- **direction**：row
- **align-items**：center
- **gap**：var(--space-inline-sm)

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
