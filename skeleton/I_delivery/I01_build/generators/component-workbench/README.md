# component-workbench · 组件展台生成器

- 输入：`A_client/A10_design_system/components/*/*/manifest.json`（组件唯一清单）与 A01/A08 声明式渲染源码。
- 页面形态：**单个工作台壳 + 组件路由 + 按需数据**。目录页列出全部组件与能力汇总；点击组件后按 `#component=<component>/<recipe>` 懒加载详情片段，展示全部清单预览、能力矩阵、参数/槽位/无障碍说明；能力分组型组件（如 Table）的 playground 与生产走同一渲染路径。不再为每个组件生成独立 HTML 页面，样式/壳/图标只保留一份。
- 输出：`A_client/A10_design_system/dist/workbench/` 是可选独立导出（`dist/` 不入库，由 `build-all.mjs` 重建）：
  - `index.html`：唯一入口（单壳 + 路由表）；
  - `assets/workbench.css`、`assets/workbench.js`：全展台共享样式与路由运行时；
  - `data/chunks/c-<hash>.js`：每个组件一段详情数据分片，格式与 J10 `out/chunks` 同源。
- 验收台：`I_delivery/I01_build/generators/derived-project/slices/component-workbench.mjs` 直接调用 `renderWorkbenchProjection()`，把结果注入「组件展台」导航片的 `~组件展台` 视图；组件详情由 I01 产出为隐藏懒加载分片，路由为 `#/workbench/skeleton/A_client/A10_design_system/~组件展台#component=<component>/<recipe>`，不读 `dist/`。
- 源码结构：`render.mjs` 纯渲染投影、`runtime.mjs` 客户端路由/分片加载（派生验收项目内嵌与独立导出共用）、`chunks.mjs` 分片协议、`build.mjs` 独立导出与 `--check`。
- 用法：`node I_delivery/I01_build/generators/component-workbench/build.mjs [--check]`。
- 门禁：`J_governance/J03_rules/门禁/检查组件清单.mjs`（R-CN-25）、`检查组件消费与展台.mjs`（R-CN-26，校验单壳视图/侧栏入口/每组件详情分片存在且旧独立视图清零，含按钮/表格手写域基线）与 `检查表格内化.mjs`（R-CN-27 表格清洁室边界）；一致性测试 `I_delivery/I03_test/tests/components/{button,table}.conformance.test.mjs`；标准见 `J_governance/J02_docs/设计系统与组件标准.md`。
