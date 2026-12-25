# console

> 消费侧桶 `frontend` · 种类 `layouts` · 版本 `0.1.0` · 来源 `platform/frontend/layouts/console`

## 职责

五区控制台布局（rail/topbar/tabstrip/content/bottom）：纯函数布局求值、断点抽屉换结构、左栏收放与右栏浮层几何。
外观与几何数值唯一源为 appearance/appearance.json 与 src/geometry.ts；不读全局、不做 DOM，不含能力预检或降级协商。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现文件。

- `createShellState(options): ShellState`
- `isDrawer / railWidth / gridTemplate / rightOverlayBox`
- `REGIONS / GEOMETRY / GEOMETRY_VARS / geometryValue`
- `appearance/look.css + appearance/appearance.json`

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。
`tests/` 下的卸载测试以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切

- archive/legacy-platform/design-system/A10_design_system/shells/console/src/geometry.mjs
- archive/legacy-platform/design-system/A10_design_system/shells/console/src/shell.mjs
- archive/legacy-platform/design-system/A10_design_system/shells/console/look.css
- archive/legacy-platform/design-system/A10_design_system/shells/console/appearance.json
- archive/legacy-platform/design-system/A10_design_system/shells/console/capabilities.json
