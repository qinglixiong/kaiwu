# cockpit-tokens — 驾驶舱设计令牌（唯一一套）

三层变量，前缀统一 `--kw-`：

| 层 | 作用 | 规则 |
|---|---|---|
| primitives | 原始刻度（颜色阶、间距 4px 基准、字号、圆角、控件档） | 只允许这一层出现字面值 |
| semantic | 语义角色（surface / label / brand / state / space / font / motion） | 主题与明暗只翻这一层 |
| components | 组件绑定（button / toast / table 等） | 组件只消费语义角色，不自造数值 |

`appearance/tokens.css` 是三层主体；`base.css` 是重置与工具类；`texture.css` 是质感层；`shell-geometry.generated.css` 是外壳几何变量。

**来源**：自 headless-shell 驾驶舱设计层内化，变量与类名前缀由 `--hs-` / `.hs-` 统一改为 `--kw-` / `.kw-`。这是平台唯一认可用的一套；旧 archive 的 `design-tokens` / `standard-theme` 已删除，历史由 Git 保存。

**不许做的事**：页面直接用 `--kw-p-*`；组件自造数值；在主题里改几何。
