# 验收台（派生站点项目）

- 项目位置：`projects/console/`；产物目录：`projects/console/out/`（生成物不手改）。
- 项目性质：**正常项目 + 地基派生站点**。本目录只写项目声明（`project.json`）、内部模块声明（`modules/derived/*/module.json`）、服务端托管（`server.mjs`）与端到端测试；页面内容、导航、外壳、样式全部由地基生成器按模块装配生成。
- 模块声明（都在本项目 `modules/derived/` 下，侧栏按 `order` 从上往下排）：`delivery` 验收与交付、`contracts` 契约与依赖、`design` 设计系统、`workbench` 组件展台、`docs` 文档树、`directory` 目录树（默认折叠，文件索引）；各模块只有一份 `module.json`（标题/顺序/提供者唯一事实源），合在一起生成同一个站点。视图型分组平铺为页面入口，目录型分组（文档树/目录树）按路径成树。
- 内容边界（ADR-0039）：目录树只做物理结构映射（`metadataOnly`，点开只看路径/类型/大小/行数元数据，不内嵌正文）；文档树拥有全部受管 Markdown 的正文；组件展台/设计系统/契约/交付各自拥有生成的 `~` 视图；源码/JSON/测试等正文不进入站点产物。整站上传预算由发布预检守住（≤4.75 MiB）。
- 生成源：`skeleton/I_delivery/I01_build/generators/derived-project/`（统一静态壳 + 模块契约 + 标准提供者库）；模块与壳解耦，新增模块不改壳、不各自写样式。
- 访问方式（单入口）：日常开发走默认统一开发服务 `node 启动.mjs` → `http://localhost:5180/console/`（全部项目同服务托管，页面右下角可切换；或双击 `打开验收台.command`，其走 `node 启动.mjs open /console/`：已有默认开发服务则直接复用打开，不另起进程；没有才启动默认 dev 服务）。`node 启动.mjs console` 剖面只用于单独调试/交付构建；线上静态发布站点 `layered-console` 上传 `projects/console/out/`。旧 `defaultRoute` 业务页路径会 302 回 `/console/`。
- 重建：`node skeleton/I_delivery/I01_build/generators/derived-project/build.mjs [--check]`。
