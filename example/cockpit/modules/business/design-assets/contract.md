# 模块契约 · design-assets（设计资产）

状态：可用（组件中心：总览 + 5 个组件分组 + 22 个组件详情 + 16 个组合配方）
一句话：驾驶舱面向用户的设计资产展示面——把地基里的界面组件与组合配方按用户要做的事摊开，先看清真实长相与用法，再接入页面。

## 接口面（module.ts 与 pages 声明事实）
- `id: 'design-assets'`（= 目录名）· 分区 `business/` · `order: 25` · icon `palette`
- 侧栏三级树（模块 › 分组页 › 组件/配方叶），页面顺序由 `page.order` 显式声明：
  - `pages/components/`：组件中心总览，`/design-assets`，独立型标签（document）
  - `pages/content/`：数据与内容，`/design-assets/content`，`order: 10`，连接 `children` 组件叶
  - `pages/input/`：录入与选择，`/design-assets/input`，`order: 20`
  - `pages/navigation/`：导航与定位，`/design-assets/navigation`，`order: 30`
  - `pages/feedback/`：反馈与浮层，`/design-assets/feedback`，`order: 40`
  - `pages/layout/`：布局与操作，`/design-assets/layout`，`order: 50`
  - `pages/recipes/`：组合配方，`/design-assets/recipes`，`order: 60`，连接 `children` 配方叶
- 分组页均为 `match: 'prefix'` 且带 `children`，标签默认切换型（switch）：同一分组共用一个标签，切换组件/配方只更新标签标题、图标与路径；详情路径 `/design-assets/<group>/<component>` 或 `/design-assets/recipes/<Recipe>`。分组页本身作为落地页（`/design-assets/<group>`、`/design-assets/recipes`）从总览与详情面包屑进入，侧栏高亮该分组并自动展开（分组点击仍只展开/收起）；总览声明 `match: 'exact'`，不会抢子路由高亮。组件分组 children 由 `projects/cockpit/shared/domain/component-groups.ts` 的 `componentGroupPageOf()` 派生；配方分组 children 由 `projects/cockpit/shared/domain/recipe-catalog.ts` 的 `recipeGroupPageOf()` 派生，均不手写。
- 页面实现住 `projects/cockpit/shared/ui/ComponentCenterPage.tsx` + `component-center.css`，按 URL 段识别视图：总览 / 组件分组页 / 组件详情 / 配方目录 / 配方详情；6 个分组页 view.tsx 只注入 `scenariosOf`（配方页额外注入 `recipeScenariosOf`）后复用同一页面组件。

## 行为条款
- 组件目录单一事实源是 `projects/cockpit/shared/domain/component-groups.ts`：分组标题、说明、图标、成员顺序与中文名都住这里；测试 `projects/cockpit/tests/component-catalog.test.ts` 校验它与 `registry.json` 完全一致（不漏、不重、中文名不漂移）。
- 组件元数据只读生成物：`registry.json`（名称/说明/适用场景/示例/变体）与 `component-api.json`（属性），不手写组件条目；新组件进 registry 后按 `CATEGORY_GROUP` 自动兜底归组，并在目录测试提醒补入分组。
- 组合配方目录单一事实源是 `projects/cockpit/shared/domain/recipe-catalog.ts`：分类、标题、摘要、适用场景、组成与使用提醒住这里；配方清单由 `foundation/kernel/design/catalog.json` 的 `recipes/*.tsx` 生成物校验（`projects/cockpit/tests/recipe-catalog.test.ts`），不漏项、不重名，且每个配方必须有 `previews/recipes/<Name>.preview.tsx` 真实预览。
- 场景预览由路由壳注入 `scenariosOf` / `recipeScenariosOf`（地基 `foundation/frontends/web/react/demo/ui/preview-registry.ts` 自动发现 `previews/*.preview.tsx` 与 `previews/recipes/*.preview.tsx`）；预览件导出 `scenarios` 时按场景逐个展示，否则回落默认导出的单场景。
- 表格是首个多场景组件：浏览与流程 / 服务端分页 / 状态与异常 / 快速编辑 quick-edit / 批量录入 entry，每个场景只讲一种真实用法与行为。
- 页面模板使用 `PageShell`，样式只消费 `--hs-*` 令牌；组件详情用面包屑给出「组件中心 › 分组 › 当前组件」层级并支持逐级返回。

## 限制
- 当前承载界面组件与组合配方两种资产类型；令牌 / 主题 / 布局等后续资产类型以本模块为入口新增页面，不预造空页。
- 预览是真实组件在生产样式下的展示，不另造一套仿真样式；无预览文件的组件显示空态并提示补 `previews/<组件>.preview.tsx`，配方缺预览时测试直接拦截。

## 不支持
- 不在组件中心内编辑组件契约或样式（修改仍走地基设计与门禁）。
- 不按项目复制组件清单，也不承载具体业务模块的页面开发。

## 门禁
- `modules`（目录发现 / id=目录名 / 加载器齐全 / PageShell 模板）
- `design`（令牌、CSS 值域、无障碍）
- `architecture`（项目只引 ui/renderers/demo；demo 资源仅由已挂载模块引用）
- 测试：`foundation/tests/{tabs,nav}.test.ts` 守标签模式与页面排序，`projects/cockpit/tests/component-catalog.test.ts` 与 `recipe-catalog.test.ts` 守组件/配方目录一致性与预览齐全