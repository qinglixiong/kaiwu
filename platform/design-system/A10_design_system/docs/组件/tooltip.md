<!-- 自动生成：node delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# tooltip · default

版本 0.2.0｜更新 2026-12-22｜来源 自研；参照 W3C WAI-ARIA APG Tooltip Pattern 2025

## 何时用

> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。

## 部件

共 2 个可样式化部件：`root`、`text`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | root.bg = `var(--color-bg-raised)`<br>root.fg = `var(--color-text-primary)` |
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
| sm | 小 | 不适用 |
| md | 中 | padding = `var(--space-inset-sm)`<br>max-width = `var(--size-tooltip-max)` |
| lg | 大 | 不适用 |
| xs | 超小 | 不适用 |
| xl | 超大 | 不适用 |

## 语义色

| 语义 | 底色 | 文字 |
|---|---|---|
| brand | `var(--color-brand-bg)` | `var(--color-brand-text-on)` |

## 组件令牌

7 个，全部就地定义在 `look.css`：

`--tooltip-bg`、`--tooltip-fg`、`--tooltip-radius`、`--tooltip-padding`、`--tooltip-font`、`--tooltip-shadow`、`--tooltip-max`

## 布局

- **display**：inline-block
- **radius**：var(--radius-control)
- **font**：var(--text-caption)
- **shadow**：var(--elevation-overlay)

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
