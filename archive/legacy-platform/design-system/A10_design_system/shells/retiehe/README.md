# shells/retiehe · 热铁盒「积木台」工作台壳（recipe: retiehe）

热铁盒工作台**骨架结构**内化套：顶栏 + 功能列（模块）+ 模块列（页面）+ 主内容 + 移动端底部 Tab。

## 结构

- `appearance.json` — 外观契约（anatomy＝topbar / fn-nav / mod-nav / content / overlay / mobile-tabbar；states＝docked / compact）。
- `passport.json` — 资产护照（来源 / 许可 / 消费方 / 测试与门禁指向）。
- `look.css` — 区域布局与视觉；颜色只绑 A10 语义角色，几何经壳私有 `--rt-*` 变量镜像，零裸值。
- `src/geometry.mjs` — 壳几何单一事实源（look.css 顶部 `--rt-*` 与 appearance.json.geometry 均镜像本文件；测试断言三方一致）。
- `src/client-adapter.mjs` — 壳客户端行为：深浅色初始化与切换、动效偏好、Escape 收起浮层、窄屏点模块/页面时追加 `rt-seg=l3` 直达界面分段；`.rt-shell` 缺失时不做任何事。
- `src/index.mjs` — 再导出缝。
- `tests/shell.test.mjs` — 几何三方对账、能力声明底线、适配器渲染标记、客户端脚本语法与标记。

## 几何（唯一源 `src/geometry.mjs`）

| 项 | 值（px） |
| --- | --- |
| 顶栏高 `topbarHeight` | 38 |
| 功能列宽 `fnWidth` | 152（≤1200→136、≤900→124） |
| 模块列宽 `modWidth` | 152（≤1200→136、≤900→124） |
| 底部 Tab 高 `tabbarHeight` | 54 |
| 紧凑断点 `compactBreakpoint` | 650 |

宽屏（>650px）三栏：功能列 ｜ 模块列 ｜ 主内容；窄屏（≤650px）单栏，底部 Tab 在「功能 / 模块 / 界面 / 我的」间切换，移动滚动与图标文字复刻按原版源码级基线（`reference-baseline.json`）。

## 能力声明（`capabilities.json`，契约 v1.1.0）

- **provided**：`project-switcher`、`brand`、`primary-nav`、`topbar`、`main`、`user-menu`、`overlay`；能力 `project-switcher`、`theme-toggle`、`motion-reduce`。
- **degraded → main（inline）**：`page-header`（页头内联在主内容区顶部）。
- **unsupported（可选增强，页面依赖即预检拦截 + 运行时 `ShellContractError`）**：槽位 `tabs`、`detail-panel`、`notifications`、`footer`；能力 `rail-collapse`、`drawer`、`tabs`、`right-overlay`、`bottom-status`、`dock-bar`、`flush-layout`、`keyboard-shortcuts`。

## 装配

项目 `project.json` 写 `"shell": "retiehe"` 即套用本壳；宿主适配器为 C05 `platform/host/C05_composition_root/src/app/shell-retiehe.mjs`。

## 与热铁盒的边界

只内化**壳结构**（顶栏 / 双列导航 / 移动端底部 Tab 的地标与槽位骨架）：

- 不复制热铁盒配色——颜色全部走 A10 语义令牌，由主题包填值；
- 不复制其 FontAwesome 图标集——图标走 A10 `#icon-*` 线框符号；
- 不复制其业务 DockBar 与业务入口——业务条目由宿主项目导航树注入。

## 门禁

- R-CN-24 `检查壳契约.mjs`：能力声明过 schema、底线槽位/能力不 unsupported、native 适配器已注册实现。
- R-DOM-01 `检查领域互斥.mjs`：look.css 无裸色值 / 实名字体 / 裸圆角 / 裸时长 / 主题名分支，不引 L1 刻度变量。
