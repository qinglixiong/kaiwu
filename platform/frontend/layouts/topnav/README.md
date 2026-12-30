# topnav · 顶栏 + 内容区布局

> 消费侧桶 `frontend` · 种类 `layouts` · 版本 `0.1.0` · 来源 `platform/frontend/layouts/topnav`

## 职责

轻量顶栏应用外壳：顶栏承载项目切换、主导航、全局动作与账号入口，内容区通栏；窄屏主导航进入抽屉，详情与顶层容器走右浮层。物理结构只有 `header / content / overlay / drawer`，不包含侧边分区、标签带和底栏。

## 槽位绑定

完整声明见 `appearance/capabilities.json`（`kaiwu.shell-slots/1`，布局 id `topnav`）：

- `primary-nav`：桌面落 `header / menubar`，手机落 `drawer / drawer-list`。
- 导航承载声明：`appearance/navigation.json`（`kaiwu.navigation-layout/1`）声明 `primaryNav` 为 `menubar`、任意深度、支持局部导航（`menubar-panel`）；局部导航下顶栏以单个根菜单承载局部树，`utilities/system` 分区保持独立，窄屏抽屉显示根标题/返回与递归菜单，内容区顶部输出面包屑。
- `project-switcher`、`topbar`、`user-menu`：落 `header`，分别对应项目菜单、全局动作带、账号菜单。
- `brand`：显式降级到 `project-switcher`（`replace`），复用项目切换入口。
- `page-header`、`main`：落 `content`。
- `detail-panel`、`overlay`：落 `overlay`，分别按 20 / 10 排序。
- `tabs`、`footer`、`notifications`：本布局不提供，声明为 `unsupported`；页面若声明需要这些槽位，切布局预检会阻断。

## 公开面

- `renderTopnavShell(model, icon)`：标准顶栏 + 内容区 HTML 装配器（纯字符串，不依赖框架）。
- `renderTopnavTopActions(items, icon)`：顶栏动作带。
- `topnavShellRuntimeScript()`：项目/账号/分组菜单、窄屏抽屉、右浮层拖拽与 Esc 关闭；由 `renderTopnavShell` 自动内联。

## 依赖与预览

1. **加载顺序**：`cockpit-tokens/{tokens,base,texture,shell-geometry.generated}.css` → `cockpit-theme/theme.css` → `base-primitives/{surface,button,row}.css` → `svg-icons/icon.css` → 本包 `appearance/shell.css`。
2. **资产预览**：`stories/topnav-shell.json`（`kaiwu.asset-preview/1`），包含 `overview`（三端）、`navigation-menu`（桌面/平板）、`mobile-drawer`（手机）三个故事；每个故事通过 `props.slots` 声明覆盖的固定语义槽位，由统一应用资产体验中心按槽位分组展示。
3. **统一应用切换**：组合根以 `?layout=topnav` 选择本布局；渲染前对当前项目 Profile 做槽位/壳能力预检及布局导航能力预检（`kaiwu.navigation-layout/1`），不满足明确阻断。
4. **导航解析**：模块只声明 `navigation` / `navigationFor` 导航树与路由目标；导航根、局部导航、激活路径、面包屑与返回由平台 `navigation` 契约统一解析，topnav 只负责按 `menubar` / `drawer` 落位与递归呈现。
