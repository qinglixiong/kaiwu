# 验收台（派生项目）

- 项目位置：`projects/console/`；产物目录：`projects/console/out/`（生成物不手改）。
- 项目性质：**正常项目 + 地基派生**。本目录只写项目声明（`project.json`）、服务端托管（`server.mjs`）与端到端测试；页面内容、导航、外壳、样式全部由地基生成器按「导航片」生成。
- 导航片声明：`project.json.derived.slices` 启用 `directory`（目录树：地基 skeleton + 项目 projects）、`docs`（文档树：Markdown 文档）、`workbench`（组件展台）、`design`（设计系统）、`contracts`（契约与依赖）、`delivery`（验收与交付）。
- 生成源：`skeleton/I_delivery/I01_build/generators/derived-project/`（统一静态壳 + 导航片契约 + 标准片库）；片与壳解耦，新增片不改壳、不各自写样式。
- 访问方式：统一宿主 `/console/`；独立静态发布站点 `layered-console` 上传 `projects/console/out/`。
- 重建：`node skeleton/I_delivery/I01_build/generators/derived-project/build.mjs [--check]`。
