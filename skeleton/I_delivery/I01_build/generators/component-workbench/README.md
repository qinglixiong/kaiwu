# component-workbench · 组件展台生成器

- 输入：`A_client/A10_design_system/components/*/*/manifest.json`（组件唯一清单）与 A01/A08 声明式渲染源码。
- 输出：`A_client/A10_design_system/dist/workbench/`（`index.html` 目录页 + 每个组件一页），`dist/` 不入库，由 `build-all.mjs` 重建。
- 预览链路：A01 `STANDARD_COMPONENTS[component]` → A08 `renderVNodeToString`，与生产同源，不另写一套预览 HTML。
- 验收台：`J_governance/J10_console/src/build.mjs` 直接调用 `render.mjs` 的 `renderWorkbenchViews()`，生成 `~组件展台` 与 `components/<component>/<recipe>/~展台` 两个视图，不读 `dist/`。
- 用法：`node I_delivery/I01_build/generators/component-workbench/build.mjs [--check]`。
- 门禁：`J_governance/J03_rules/门禁/检查组件清单.mjs`（R-CN-25）与 `检查组件消费与展台.mjs`（R-CN-26）；标准见 `J_governance/J02_docs/设计系统与组件标准.md`。