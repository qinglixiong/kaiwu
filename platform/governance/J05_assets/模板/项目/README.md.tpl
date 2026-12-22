# {{projectTitle}}（{{projectId}}）

由 `新建项目.mjs` 按平台标准生成的起步项目（15 个 System / 83 个层组件之上的标准项目骨架）。

- 项目清单：`project.json`（`systems` 已按实际引用声明；增删系统引用后必须同步，门禁 `检查系统装配.mjs` 会校验）
- 默认页面：`/{{projectId}}/business/main/home`
- 活文档：`docs/一页纸.md`、`docs/需求清单.md`、`docs/contracts/{{projectId}}.openapi.json`（契约先于代码，参考文档由 `live-docs` 生成）
- 运行：`node 启动.mjs`（默认 5180，自动发现 `projects/`）
- 验收：`node platform/quality/J06_scripts/脚本/检查全部.mjs`
