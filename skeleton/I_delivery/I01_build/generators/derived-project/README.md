# derived-project · 派生站点生成器（单站点 + 项目内模块）

- 定位：地基唯一的派生站点装配引擎。**一个派生站点 = 一个标准项目**（`project.json` 声明 `derived`）；各导航功能区是该派生站点项目内部的模块，放在 `projects/<id>/modules/derived/<module>/module.json`，组合生成同一个站点 `projects/<id>/out/{index.html,chunks/c-*.js,version.json}`。不搞多派生站点、不做 `primary` 选择，产物不手改。
- 统一壳：`shell/index.template.html`、`shell/shell.css`、`shell/shell.js`、`shell/view.css` 四个文件由地基统一维护；壳只负责主题、侧栏分组、顶栏、底栏与路由，不写死任何视图路径或项目名。新增模块只改项目模块声明/提供者，不改壳、不各自写样式。
- 模块契约：项目侧 `modules/derived/<module>/module.json` 写 `id/title/hint/order/provider`（可选 `open`），是标题/顺序的唯一事实源；地基 `slices/` 是提供者库（`directory` 目录树、`docs` 文档树、`workbench` 组件展台、`design` 设计系统、`contracts` 契约与依赖、`delivery` 验收与交付），按 `provider` 产出节点/内容；最终模块产物通过 `contracts/slice.schema.json` 校验（id/title/hint/order/entry/nodes/contents）。新增模块 = 在 `slices/registry.mjs` 登记提供者（如需要）并在项目 `modules/derived/<module>/module.json` 声明挂载。
- 单站点约束：全仓只允许一个项目声明 `project.json.derived`；构建器、门禁、发布、预检、打包都只认这个站点，出现第二个声明会直接报错，要求合并进同一站点的模块区。
- 扫描：`scan.mjs` 覆盖 `skeleton/`、`projects/` 与根 `README.md`；排除运行态与派生物（`out`/`dist`/`.local`/项目 `data`）及迁入保真套 `absorbed`，保证产物只由受管内容决定、可复现。
- 页面投影：`pages/` 保留各生成视图页渲染函数（层内标准/中文架构地图/应用地图/设计令牌/图标总览/契约矩阵/交互契约/依赖图/交付与密钥等），内容全部进 `content` 并拆分为同源分片。
- 用法：`node skeleton/I_delivery/I01_build/generators/derived-project/build.mjs [--check]`；`--check` 逐字节比对产物及多余分片，供门禁与 CI 使用。
- 门禁：`J_governance/J03_rules/门禁/检查验收台.mjs`（R-CN-01..19），由 `检查全部.mjs` 统一调度。
