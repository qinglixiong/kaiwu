# 验收台（projects/console）

工程验收的唯一入口：单文件控制台，按骨架目录树、文档、设计系统、组件、交互、契约、应用地图等视图生成，只扫 `skeleton/` 与 `projects/*/project.json` 声明。

- 生成源（唯一事实源）：`skeleton/J_governance/J10_console/`；构建产物 `skeleton/J_governance/J10_console/out/index.html` 入库并由门禁逐字节比对。
- 本项目按标准项目结构声明（`project.json` / `modules` / `pages` / `server.mjs` / `tests`），运行时为独立界面项目（`runtime: standalone`），由 C05 宿主挂载在统一入口的 `/console/` 路径下，不再单独占端口。
- 打开方式：
  - `node 启动.mjs` → 访问 `http://localhost:5173/console/`
  - 或双击根目录 `打开验收台.command`（后台走 `node 启动.mjs console` 并自动打开浏览器）
  - 或 `node 启动.mjs console`（只挂载验收台）
- 重建产物：`node skeleton/J_governance/J10_console/src/build.mjs`
