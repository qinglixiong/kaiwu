<!-- 自动生成：node delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# popover · default

版本 0.1.0｜更新 2026-12-24｜来源 自研；参照 W3C WAI-ARIA APG 浮层模式与行业设计系统（Radix / Fluent / Carbon）

## 何时用

> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。

## 部件

共 2 个可样式化部件：`root`、`content`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | root.bg = `var(--color-bg-raised)`<br>root.fg = `var(--color-text-primary)`<br>root.border = `var(--color-border-hairline)` |
| `hover` | 悬停 | 不适用 |
| `active` | 按下 | 不适用 |
| `focus-visible` | 键盘聚焦 | root.outline = `var(--color-border-focus)` |
| `disabled` | 禁用 | 不适用 |
| `selected` | 选中 | 不适用 |
| `invalid` | 校验失败 | 不适用 |
| `loading` | 加载中 | 不适用 |

## 尺寸档

| 档 | 中文 | 规格 |
|---|---|---|
| sm | 小 | 不适用 |
| md | 中 | min-inline-size = `calc(var(--space-inset-lg) * 12)`<br>max-inline-size = `var(--size-panel-sm)`<br>padding = `var(--space-inset-sm)` |
| lg | 大 | 不适用 |
| xs | 超小 | 不适用 |
| xl | 超大 | 不适用 |

## 语义色

| 语义 | 底色 | 文字 |
|---|---|---|
| brand | `var(--color-bg-raised)` | `var(--color-text-primary)` |

## 组件令牌

9 个，全部就地定义在 `look.css`：

`--popover-bg`、`--popover-border`、`--popover-radius`、`--popover-shadow`、`--popover-padding`、`--popover-font`、`--popover-min-inline`、`--popover-max-inline`、`--popover-max-block`

## 布局

- **display**：flex
- **radius**：var(--radius-surface)
- **font**：var(--text-body)
- **shadow**：var(--elevation-overlay)
- **z-index**：var(--z-popover)

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
