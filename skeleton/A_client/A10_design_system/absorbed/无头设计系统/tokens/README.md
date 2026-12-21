# tokens/ — 多套令牌并存

每套令牌 = 一个目录，内含完整 `tokens.css`（primitives → semantic → components 三层，另有暗色翻 alias、密度调整两段）。换品牌 = 换一套，不删旧的。分层宪法见 `foundation/kernel/design/TOKENS.md`。

| 套 | 来源 | 说明 |
|---|---|---|
| `qoder/` | 家居户型设计站 frontend/base（升级版） | Qoder 绿灰 + 外壳几何 |

## 如何加一套（增加而非替换）

1. 复制任意一套到新目录（如 `tokens/my-brand/`）。
2. 改 `tokens.css` 里 primitives 层的 brand 色阶与中性色。
3. 在 `shell.config.ts` 里把 `design.tokens` 指过去。原有套不动。

## 分层约定

- `primitives` 原始刻度（字面值只在这里）→ `semantic` 用途角色 → `components` 组件私有绑定；原始刻度对外红灯。
- 组件只消费语义角色（如 `--hs-space-*`、`--hs-text-*`、`--hs-duration-*`）与自己的私有绑定；换套 = semantic 指向的 primitives 值变了，组件样式一行不改。
- 明暗观感由 `themes/` 与本套 token 内的暗色段共同提供；密度只改行高尺度，不改间距刻度。
