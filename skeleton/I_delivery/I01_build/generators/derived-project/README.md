# derived-project · 派生项目生成器

- 定位：所有“由地基投影出来的可运行项目”（验收台等）共用的生成器，不是某个项目的私有壳。派生项目本体是 `projects/<id>/` 正常项目，`project.json` 的 `derived` 字段声明要用哪些导航片与默认入口；本生成器扫描仓库后按声明构建静态产物到 `projects/<id>/out/`（`index.html` + `chunks/c-*.js` + `version.json`），产物不手改。
- 统一壳：`shell/index.template.html`、`shell/shell.css`、`shell/shell.js`、`shell/view.css` 四个文件由地基统一维护；壳只负责主题、侧栏分组、顶栏、底栏与路由，不写死任何视图路径或项目名。新增派生项目或导航片时只改源数据/片提供者，不改壳、不各自写样式。
- 导航片：`slices/` 是标准导航片注册表与提供者（`directory` 目录树、`docs` 文档树、`workbench` 组件展台、`design` 设计系统、`contracts` 契约与依赖、`delivery` 验收与交付）。每个片自带侧栏树与内容；片通过 `contracts/slice.schema.json` 契约校验（id/title/hint/order/entry/nodes/contents），侧栏一个分组即一个片，各片独立树层级。新增片 = 在 `slices/registry.mjs` 登记并实现提供者，在 `project.json` 的 `derived.slices` 挂上即可。
- 扫描：`scan.mjs` 覆盖 `skeleton/`、`projects/` 与根 `README.md`；排除运行态与派生物（`out`/`dist`/`.local`/项目 `data`）及迁入保真套 `absorbed`，保证产物只由受管内容决定、可复现。
- 页面投影：`pages/` 保留各生成视图页渲染函数（层内标准/中文架构地图/应用地图/设计令牌/图标总览/契约矩阵/交互契约/依赖图/交付与密钥等），内容全部进 `content` 并拆分为同源分片。
- 用法：`node skeleton/I_delivery/I01_build/generators/derived-project/build.mjs [--project <id>] [--check]`；支持 `--check` 逐字节比对产物及多余分片，供门禁与 CI 使用。
- 门禁：`J_governance/J03_rules/门禁/检查验收台.mjs`（R-CN-01..19），由 `检查全部.mjs` 统一调度。
