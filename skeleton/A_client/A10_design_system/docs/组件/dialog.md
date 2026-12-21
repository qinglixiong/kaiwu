<!-- 自动生成：node I_delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# dialog · default

版本 0.2.0｜更新 2026-12-22｜来源 自研；参照 W3C Design Tokens 2025.10 与 Adobe Spectrum 三档

## 何时用

> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。

## 部件

共 7 个可样式化部件：`overlay`、`surface`、`header`、`title`、`body`、`footer`、`close`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | overlay = `var(--color-bg-mask)`<br>surface.bg = `var(--color-bg-raised)`<br>surface.shadow = `var(--elevation-modal)` |
| `hover` | 悬停 | 不适用 |
| `active` | 按下 | 不适用 |
| `focus-visible` | 键盘聚焦 | close.ring = `var(--color-border-focus)`<br>ring-width = `var(--border-strong)` |
| `disabled` | 禁用 | 不适用 |
| `selected` | 选中 | 不适用 |
| `invalid` | 校验失败 | 不适用 |
| `loading` | 加载中 | body.opacity = `not-applicable（保持可视，仅禁交互）` |

## 尺寸档

| 档 | 中文 | 规格 |
|---|---|---|
| xs | 超小 | 不适用 |
| sm | 小 | max-inline-size = `var(--size-panel-sm)` |
| md | 中 | max-inline-size = `var(--size-panel-md)` |
| lg | 大 | max-inline-size = `var(--size-panel-lg)` |
| xl | 超大 | 不适用 |

## 语义色

| 语义 | 底色 | 文字 |
|---|---|---|
| neutral | `—` | `—` |
| danger | 不适用 | 不适用 |
| success | 不适用 | 不适用 |
| warning | 不适用 | 不适用 |
| info | 不适用 | 不适用 |

## 组件令牌

6 个，全部就地定义在 `look.css`：

`--dialog-max-inline`、`--dialog-radius`、`--dialog-bg`、`--dialog-border`、`--dialog-shadow`、`--dialog-padding`

## 布局

- **position**：fixed
- **inset**：0
- **display**：grid
- **place**：center
- **radius**：var(--radius-surface)
- **padding**：var(--space-inset-lg)

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
