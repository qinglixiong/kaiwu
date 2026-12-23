<!-- 自动生成：node delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# menu · default

版本 0.1.0｜更新 2026-12-24｜来源 自研；参照 W3C WAI-ARIA APG 浮层模式与行业设计系统（Radix / Fluent / Carbon）

## 何时用

> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。

## 部件

共 3 个可样式化部件：`root`、`item`、`separator`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | root.bg = `var(--color-bg-raised)`<br>root.fg = `var(--color-text-primary)`<br>item.hover-bg = `var(--color-bg-hover)`<br>item.selected-bg = `var(--color-bg-selected)` |
| `hover` | 悬停 | root.bg = `var(--color-bg-hover)` |
| `active` | 按下 | root.bg = `var(--color-bg-selected)` |
| `focus-visible` | 键盘聚焦 | root.outline = `var(--color-border-focus)` |
| `disabled` | 禁用 | root.fg = `var(--color-text-disabled)` |
| `selected` | 选中 | root.bg = `var(--color-bg-selected)` |
| `invalid` | 校验失败 | 不适用 |
| `loading` | 加载中 | 不适用 |

## 尺寸档

| 档 | 中文 | 规格 |
|---|---|---|
| sm | 小 | 不适用 |
| md | 中 | min-inline-size = `calc(var(--space-inset-lg) * 9)`<br>max-inline-size = `var(--size-panel-sm)`<br>padding = `var(--space-inset-xs)` |
| lg | 大 | 不适用 |
| xs | 超小 | 不适用 |
| xl | 超大 | 不适用 |

## 语义色

| 语义 | 底色 | 文字 |
|---|---|---|
| brand | `var(--color-bg-raised)` | `var(--color-text-primary)` |
| danger | `—` | `var(--color-danger-text)` |

## 组件令牌

10 个，全部就地定义在 `look.css`：

`--menu-bg`、`--menu-border`、`--menu-radius`、`--menu-shadow`、`--menu-padding`、`--menu-font`、`--menu-min-inline`、`--menu-max-inline`、`--menu-max-block`、`--menu-item-height`

## 布局

- **display**：flex
- **radius**：var(--radius-surface)
- **font**：var(--text-body)
- **shadow**：var(--elevation-overlay)
- **z-index**：var(--z-popover)

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
