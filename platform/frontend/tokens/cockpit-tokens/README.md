# cockpit-tokens — 驾驶舱设计令牌（唯一一套）

令牌是平台的外观与度量契约，不是样式表：它规定"有哪些词汇、每个词汇归哪一层、谁能改"，具体外观由消费方引用词汇得到。

三层变量，前缀统一 `--kw-`：

| 层 | 作用 | 职责 |
|---|---|---|
| primitives | 原始刻度（颜色阶、间距 4px 基准、字号、圆角、控件档） | 纯刻度，只供语义层引用；不随主题或明暗变化 |
| semantic | 语义角色（surface / label / brand / state / space / font / motion） | 主题与明暗只翻这一层 |
| components | 组件与外壳自有尺寸（button / row / surface / 外壳几何） | 组件吃自己的档位，不借其它组件的档 |

`appearance/tokens.css` 是三层主体；`base.css` 是重置、工具类与安全区；`texture.css` 是质感层；`shell-geometry.generated.css` 是外壳几何变量（生成物）。

**外壳几何有唯一真源**：`geometry/app-shell/contract.json`。值只写在契约里，变量名由 `platform/tools/build-shell-tokens.ts` 加层前缀派生，产物 `appearance/shell-geometry.generated.css` 不得手改。改几何 = 改契约 + `npm run tokens:build`；核对是否被手改 = `npm run tokens:check`（连跑两次产物必须完全一致）。契约里每个变量都显式声明 `kind`：`length`（加 px）、`number`（纯数，如 z 层）、`literal`（原样，如缓动与时长）。

断点也登记在同一个契约里（`xs=560 / md=768 / lg=1024`），因为 CSS 变量不能用于 `@media`；布局媒体查询的数值由 `platform/tools/tests/token-architecture.test.ts` 与契约比对，用未登记断点会失败。

**字号用途矩阵**：同一套字号档按用途取，不把所有文字压成单一档。`font-caption`(12) 用于导航行、面包屑、元信息与分组标题；`font-label`(13) 用于按钮与行标签；`font-body`(13) 用于正文；`font-input`(13) 用于输入；`font-emphasis`(14) 用于强调；`font-title`(16) 用于区块标题；`font-page-title`(20) 与 `heading-1/2/3` 用于页面与内容页标题。行高配套 `leading-caption` / `leading-body`（normal）与 `leading-title`（tight）。控件高度档 `size-control-xs|sm|md|lg`，数值只在 `tokens.css` 里维护一处。

导航按最复杂信息量取紧凑值（`nav-row-height` 24、分组标题 20、缩进 12、内边距 6、字号 caption、行内 1.25），靠外壳几何契约与 `shell.css` 消费，不写近似值。

**来源**：内化自早期驾驶舱设计层（primitives / semantic / components 三层），变量与类名前缀统一为 `--kw-` / `.kw-`。这是平台唯一认可用的一套；旧 archive 的 `design-tokens` / `standard-theme` 已删除，历史由 Git 保存。

**纪律由检查执行，不靠口头约定**：`platform/tools/tests/token-architecture.test.ts` 与 `frontend-token-coverage.test.ts` 在秒级内比对——几何只从契约生成、主题只覆写令牌已有词汇且清单与文件逐项一致、装配顺序固定为令牌先主题后、语义与组件层不得空转、布局与组件不直接吃 primitives、组件不借别人的档、断点与契约一致、公共面不写像素副本。新增定义文件只需改 `src/index.ts` 的 `COCKPIT_TOKEN_FILES`，测试从契约读取清单。
