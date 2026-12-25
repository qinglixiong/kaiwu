> **历史参考模板（ADR-0071）**：此模板只用于平台仓库内旧 host/System 样板和兼容验证，不用于创建独立商业产品。新产品使用 platform/tools/create-product.mjs，默认 TypeScript-first、ESM-first、独立仓库。此模板的 MJS、System 声明和旧目录约定不得复制到新产品。

---

# {{projectTitle}}（{{projectId}}）

由 `新建项目.mjs` 按平台标准生成的**独立项目**：项目是主体，按需选用平台能力库（15 个 System / 83 个层组件）里的系统；起步已选用 `app-shell`（外壳）与 `host`（通用宿主）。

- 项目清单：`project.json`（`runtime:"host"`；`systems` 只列项目选用的系统——模板页面使用 `app-shell`、host 运行形态使用 `host`；增删系统引用后必须同步，门禁 `检查系统装配.mjs` 会校验）
- 默认页面：`/{{projectId}}/business/main/home`
- 活文档：`docs/一页纸.md`、`docs/需求清单.md`、`docs/contracts/{{projectId}}.openapi.json`（契约先于代码，参考文档由 `live-docs` 生成）
- 运行：`node 启动.mjs`（本仓开发工具统一发现并按 `/{{projectId}}/` 前缀托管，方便单地址联调；不代表项目归属平台）
- 验收：`node platform/quality/J06_scripts/脚本/检查全部.mjs`
