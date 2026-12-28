# cockpit-tokens — 驾驶舱设计令牌（唯一一套）

三层变量，前缀统一 `--kw-`：

| 层 | 作用 | 规则 |
|---|---|---|
| primitives | 原始刻度（颜色阶、间距 4px 基准、字号、圆角、控件档） | 只允许这一层出现字面值 |
| semantic | 语义角色（surface / label / brand / state / space / font / motion） | 主题与明暗只翻这一层 |
| components | 组件绑定（button / toast / table 等） | 组件只消费语义角色，不自造数值 |

`appearance/tokens.css` 是三层主体；`base.css` 是重置与工具类；`texture.css` 是质感层；`shell-geometry.generated.css` 是外壳几何变量。

**外壳几何有唯一真源**：`geometry/app-shell/contract.json`。值只写在契约里，变量名由 `platform/tools/build-shell-tokens.ts` 加层前缀派生，产物 `appearance/shell-geometry.generated.css` 是生成物，不得手改。改几何 = 改契约 + `npm run tokens:build`；核对是否被手改 = `npm run tokens:check`（连跑两次产物必须完全一致）。断点（768 / 1024）也在契约里，因为 CSS 变量不能用于 `@media`，布局媒体查询的数值由检查与契约比对。

**来源**：自 headless-shell 驾驶舱设计层内化，变量与类名前缀由 `--hs-` / `.hs-` 统一改为 `--kw-` / `.kw-`。这是平台唯一认可用的一套；旧 archive 的 `design-tokens` / `standard-theme` 已删除，历史由 Git 保存。

**排版层级（0.2.0）**：`--kw-s-font-caption=12px`、`--kw-s-font-label/body/input=13px`、`--kw-s-font-emphasis=14px`、`--kw-s-font-title=16px`、`--kw-s-font-page-title=20px`，配套行高 `--kw-s-leading-caption/body=normal(1.55)` 与 `--kw-s-leading-title=tight(1.25)`；内容页标题使用 `--kw-s-font-heading-1/2/3`（20/16/14）。控件高度档为 24/24/28/32。不要把所有文字再压成单一 12px 档。

**不许做的事**：页面直接用 `--kw-p-*`；组件自造数值；在主题里改几何。
