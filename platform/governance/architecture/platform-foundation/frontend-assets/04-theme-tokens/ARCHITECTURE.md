# 结构与职责边界

> 事实定位与差异记录归 [IMPLEMENTATION.md](IMPLEMENTATION.md)；契约入口与字段归 [CONTRACTS.md](CONTRACTS.md)。

## 一、本层组成

### cockpit-tokens — 外观词汇与度量刻度

三层变量，前缀统一 `--kw-`：

- **primitives**：纯刻度（间距基准、字号、圆角、控件档），只供 semantic 引用，不随主题或明暗变化；字面值只允许出现在这一层。
- **semantic**：语义角色（surface / label / brand / state / space / font / motion），主题与明暗只翻这一层。
- **components**：组件与外壳自有尺寸，组件吃自己的档，不借其它组件的档。

外壳几何刻度（轨道宽/高、断点、层级）以 `geometry/app-shell/contract.json` 为唯一真源，由生成器派生出 `appearance/shell-geometry.generated.css`，不手抄。

### cockpit-theme — 品牌外观覆写

在 `[data-theme='cockpit']` 与 `[data-theme='cockpit-dark']` 作用域内覆写 `--kw-s-*` 语义角色；manifest 的 `tokenOverrides` light/dark 清单是覆写范围的契约面。`indigo-theme`、`paper-theme` 是同一形态的目录资产，现状与缺口见 [IMPLEMENTATION.md](IMPLEMENTATION.md) 与 [CONTRACTS.md](CONTRACTS.md)。

## 二、职责边界

- **令牌是外观与度量契约**：规定有哪些词汇、每个词汇归哪一层、谁能改；消费方引用词汇得到外观，不在消费方复制数值。
- **主题是品牌外观覆写**：只映射令牌里已存在的语义角色，不新造词汇，也不改几何、布局、状态机或业务行为。
- **profile / density 不是本层主题**：外观语汇档与松紧档归 02 Shell、03 Layout；主题不绑定外壳族，也不预设某皮肤只能配某外壳。
- **几何真源在令牌几何契约**：组件档在 components 层；契约之外，主题与组件都不维护第二份几何数值。

## 三、与上下层的关系

- **上游**：本层词汇在平台内冻结，上游无其它资产层。
- **下游 05 Component**：组件本地 CSS 只消费 semantic 角色，颜色不写字面量；组件尺寸档在 components 层。
- **下游 02 / 03**：外壳与布局消费外壳几何令牌；profile 夹带结构值的边界问题归 02 Shell 跟进。
- **消费侧**：showcase 投影扫描主题目录生成标本；预览客户端按主题族与明暗派生 `data-theme`。

## 四、不得清单

- 主题不得覆写圆角、控件高、间距、图标档等几何/尺寸角色；不得出现 `--kw-s-radius-*`、`--kw-s-size-control-*`、`--kw-c-shell-*` 声明。
- 主题不得新造令牌词汇；覆写只能落在 `tokenOverrides` 清单登记的语义角色内。
- primitives 层之外不得出现字面值；页面与组件不得直接引用 `--kw-p-*`。
- 不得手改 `shell-geometry.generated.css`；几何值只改 `geometry/app-shell/contract.json` 再生成。
- 不得把抽屉宽、行高、区域分隔、搜索高这类结构值写进主题 CSS 或令牌；结构归布局声明。
- 不得为不同皮肤各建一套独立设计系统；所有皮肤共享同一套 semantic 词汇面。
- 不得在 manifest 与目录扫描之外维护第二份手工皮肤注册表；契约级注册表的缺口见 [CONTRACTS.md](CONTRACTS.md)。
