<!-- 自动生成：node delivery/I01_build/generators/docs/build.mjs，请勿手改 -->
# table · default

版本 0.2.0｜更新 2026-12-21｜来源 自研；内化对标 AG Grid Enterprise / MUI X Data Grid Premium / TanStack Table / W3C APG Table + WCAG 2.2 AA（仅公开文档/行为，未取源码，clean-room refactor）

## 何时用

> 待补：在本目录新建 `usage.md` 写清「什么时候用、什么时候不用」，生成时自动带入，生成器不覆盖它。

## 部件

共 13 个可样式化部件：`root`、`toolbar`、`scroll`、`caption`、`header`、`header-cell`、`row`、`cell`、`divider`、`empty`、`loading`、`error`、`pagination`

## 状态

| 状态 | 中文 | 定义 |
|---|---|---|
| `default` | 默认 | root.bg = `var(--color-bg-surface)`<br>header.bg = `var(--color-bg-fill-strong)`<br>header.fg = `var(--color-text-tertiary)`<br>divider = `var(--color-border-hairline)` |
| `hover` | 悬停 | row.bg = `var(--color-bg-hover)` |
| `active` | 按下 | 不适用 |
| `focus-visible` | 键盘聚焦 | cell.ring = `var(--color-border-focus)` |
| `disabled` | 禁用 | row.fg = `var(--color-text-disabled)` |
| `selected` | 选中 | row.bg = `var(--color-bg-selected)` |
| `invalid` | 校验失败 | 不适用 |
| `loading` | 加载中 | state.fg = `var(--color-text-tertiary)` |

## 尺寸档

| 档 | 中文 | 规格 |
|---|---|---|
| xs | 超小 | 不适用 |
| sm | 小 | 不适用 |
| md | 中 | 不适用 |
| lg | 大 | 不适用 |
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

17 个，全部就地定义在 `look.css`：

`--table-row-height`、`--table-cell-padding-x`、`--table-cell-padding-y`、`--table-bg`、`--table-header-bg`、`--table-row-hover`、`--table-row-selected`、`--table-row-stripe`、`--table-divider`、`--table-head-divider`、`--table-border-strong`、`--table-fg`、`--table-header-fg`、`--table-state-fg`、`--table-danger-fg`、`--table-ring`、`--table-radius`

## 布局

- **density**：按 density=compact/standard/comfortable 切换行高与内边距令牌，尺寸档不适用
- **variant**：default 基线 / bordered 全边框 / striped 斑马纹（组件内标准维度）
- **stickyHeader**：表头粘性由 data-sticky-header 与容器 maxHeight 配合
- **align**：start
- **divider**：var(--border-hairline)

## 约束

- 本层只给外观；键盘、焦点流转归 A02，框架绑定归 A08，组件实现归 A01。
- 样式里不得出现颜色与像素字面值，门禁 R4 会拦。
