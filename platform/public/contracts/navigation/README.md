# navigation — 标准导航模型、解析与布局能力预检契约

`kaiwu.navigation/1` 定义平台级导航领域模型：业务只声明一棵主导航树，平台解析当前导航根、局部导航、激活路径、面包屑与可见性，布局只决定落点与呈现形态。`kaiwu.navigation-layout/1` 声明一套布局能承载的导航形态与深度。

## 核心模型

- **业务声明**：`ModuleRegistration.routes` 定义路由与标签策略（`single` / `multi` / `none`）；`ModuleRegistration.navigation` 声明分区（`primary` / `utility`）→ 分组 / 分支页 / 页面项，允许任意深度。业务不再声明 `rail` / `rail-footer` 等物理位置。
- **路由与导航根**：路由声明 `localNav: true` 时，进入该路由且当前导航节点有子项，平台把导航根切换为该节点，并以同一棵树的子树生成局部导航；仍使用固定槽位 `primary-nav`，不新建第二个槽位。
- **解析**：`resolveNavigation(registry, location, filter)` 返回与布局无关的 `NavigationResolution`：根信息、分区树、激活路径、面包屑、当前路由与诊断。导航根由路由与树推导，可随 URL 深链恢复。
- **目标匹配**：`NavigationTarget` 支持同路由下的稳定参数（如 `assets.catalog?asset=console&story=overview`），参数子集匹配且参数最多者优先；用于同页局部导航，不强制每个子项占用独立路由或标签。
- **布局能力**：`appearance/navigation.json`（`kaiwu.navigation-layout/1`）声明主导航 `maxDepth` 与 `localNav` 支持情况；`preflightNavigation` 在渲染前对解析结果预检，深度超限或局部导航不支持时明确阻断，不静默退回页面自绘。

## 公开接口

- 声明：`ModuleRegistration`、`RouteDef`、`NavigationSectionDef`、`NavigationNodeDef`、`NavigationTarget`
- 注册：`createNavigationRegistry(modules, options?)`、`canAccessRoute`、`defaultRouteId`
- 解析：`resolveNavigation`、`navigationTargetSpec`、`sameNavigationTarget`
- 布局预检：`validateNavigationLayoutCapabilities`、`preflightNavigation`

## 名词归属

| 名词 | 归属 |
|---|---|
| 主导航、主分区 / 辅助分区、分组 / 分支页 / 页面项 | 业务声明 |
| 导航根、局部导航视图、激活路径、面包屑 | 平台解析 / 壳状态（由路由与树推导） |
| 落点、呈现形态、最大深度、局部导航承载能力 | 布局声明 |

## 边界

- 本包只含纯数据、校验与纯函数，不依赖 DOM、Node、框架或任何具体布局/应用。
- 标签策略是导航声明的一部分；标签状态机与壳呈现由布局/壳实现负责。
- 上下文控件（视图切换、筛选工具条）和详情呈现不属于导航树，不进入本契约。
