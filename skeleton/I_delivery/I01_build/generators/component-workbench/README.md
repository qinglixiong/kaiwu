# component-workbench · 组件展台生成器

- 输入：`A_client/A10_design_system/components/*/*/manifest.json`（组件唯一清单）与 A01/A08 声明式渲染源码。
- 输出：`A_client/A10_design_system/dist/workbench/`（`index.html` 目录页 + 每个组件一页），`dist/` 不入库，由 `build-all.mjs` 重建。
- 预览链路：A01 `STANDARD_COMPONENTS[component]` → A08 `renderVNodeToString`，与生产同源，不另写一套预览 HTML。
- 验收台：`J_governance/J10_console/src/build.mjs` 直接调用 `render.mjs` 的 `renderWorkbenchViews()`，生成 `~组件展台` 与 `components/<component>/<recipe>/~展台` 两个视图，不读 `dist/`。
- 用法：`node I_delivery/I01_build/generators/component-workbench/build.mjs [--check]`。
- 页面形态：目录页按组件分组列出状态与能力汇总；单组件页包含全部清单预览、能力矩阵、参数/槽位/无障碍说明；支持 capability 分组的组件（如 Table）额外生成可切换排序/筛选/分页/选择/列状态/密度/边框/斑马纹的 playground，预览与生产走同一渲染路径。
- 门禁：`J_governance/J03_rules/门禁/检查组件清单.mjs`（R-CN-25）、`检查组件消费与展台.mjs`（R-CN-26，按钮/表格手写域基线）与 `检查表格内化.mjs`（R-CN-27 表格清洁室边界）；一致性测试 `I_delivery/I03_test/tests/components/{button,table}.conformance.test.mjs`；标准见 `J_governance/J02_docs/设计系统与组件标准.md`。