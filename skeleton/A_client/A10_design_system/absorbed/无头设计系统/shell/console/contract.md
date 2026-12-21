# Shell 契约 · console 外壳

状态：演进中（几何数值随源码校准；交互形态冻结）
一句话：统一软件外壳（console 方案）——左栏导航 + 内容 + 右栏的窗口框架，所有项目共用，不推倒重做。

## 接口面
- 几何与状态唯一事实：`foundation/kernel/design/shell/console/contract.json`（geometry / status / source 三节）；CSS 投影 `shell-geometry.generated.css`（由 build-shell-tokens.mjs 从 contract.json 生成）。
- 冲突裁定：contract.json 与源码 tokens 冲突时以源码为准（contract.json source.note 已声明，草案数值未落地不算事实）。

## 行为条款
- **外壳原有交互与侧栏展开方式不得擅自改动；只允许按需求增加槽位**——加东西走槽位（如顶栏窗口按钮槽 `windowControlsWidth`），不改既有交互。
- 顶栏通栏：横跨左栏与内容两列，两列都从顶栏下沿开始；窗口按钮槽默认宽 0 完全不可见，桌面端改值后三区一起让位。
- 结构分隔线用结构色（border-l3），不用文字 disabled 色。
- 多项目切换在左栏项目行下拉选，不是树里的分组；单项目时项目层不占行。

## 限制
- 数值以 contract.json geometry 为唯一引用（`--hs-*` 令牌投影），禁止在组件里写死像素。

## 不支持
- 不做主题切换交互（主题走 themes 层）；不内嵌业务逻辑——业务只经页面槽位进入。

## 门禁
- `design`（令牌、CSS 值域、静态内联）+ `generated`（投影同步）。
