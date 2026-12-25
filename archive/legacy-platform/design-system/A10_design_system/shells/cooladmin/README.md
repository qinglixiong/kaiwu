# cool-admin 外观套壳体（recipe: cooladmin）

源 cool-admin-vue@a2d4ee9bbfd6bfce880382f0bf6f8dd8f3397a2d（MIT，厦门闪酷科技）主布局规格重实现。

## 布局

左全高侧栏（255px，折叠 67px，深蓝 #2c3147）＋右列（顶栏 46px ＋ 标签页 process ＋ 内容 views）。
断点 768px 侧栏转抽屉浮层。四区词表：slider / topbar / process / views。

## 几何单一事实源

壳自身 `src/geometry.mjs`（源 main/index.vue＋slider.vue＋topbar.vue＋process.vue＋views.vue 镜像）。
`look.css` 顶部 `--ca-*` 私有变量与 `appearance.json.geometry` 均镜像本文件，`tests/shell.test.mjs` 断言三方一致。改几何只改 `geometry.mjs`。

## 配套主题

颜色/圆角/排版由主题包 `themes/admin-blue`（Element Plus 蓝色管理后台基线，主色 #4165d7）提供。
装配：`data-brand="admin-blue"` ＋ 本壳 look.css。组件消费同一套语义令牌。

## 文件

- appearance.json — 外观契约（anatomy/states/breakpoint）
- passport.json — 护照（来源/许可/消费者/测试）
- look.css — 外观落地（几何走壳私有 `--ca-*`，颜色只消费 A10 语义角色）
- src/{geometry,shell,index}.mjs — 纯函数布局求值
- tests/shell.test.mjs — 单测（含几何镜像守门）

## 槽位契约适配（S43，2026-12-22）

- 能力声明：`capabilities.json` 对 A10 12 个标准槽位逐一声明能力——`brand` / `primary-nav` / `topbar` / `tabs` / `main` / `user-menu` / `overlay` 为 `provided`；`page-header` 显式降级到 `main`（inline，页头内联在内容区顶部）；`project-switcher` 显式降级到 `topbar`（replace，顶部工具区项目切换菜单）；`detail-panel` / `notifications` / `footer` 保持 `unsupported`，页面需要或注入这些槽位时由适配器显式报 `ShellContractError`，不静默丢内容。
- 渲染适配器：C05 `platform/host/C05_composition_root/src/app/shell-cooladmin.mjs` 按上述能力把页面模型渲染为 `ca-layout` / `ca-slider` / `ca-topbar` / `ca-process` / `ca-views` 结构，槽位落位带 `data-slot` 标记；壳内按钮消费 A01 标准 `Button`。
- 双壳契约测试：`platform/quality/I03_test/tests/shell-contract.test.mjs` 用同一套用例对 `console` 与 `cooladmin` 双跑，并验证驾驶舱形态页面模型跨壳渲染无页面代码分叉。
- 独立项目 `projects/cooladmin`：壳标记与断点单源接入（`data-slot` + `isDrawer()`），继续消费本目录 `look.css` 与 `themes/admin-blue`。
