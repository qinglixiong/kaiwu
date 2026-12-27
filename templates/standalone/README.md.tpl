# {{title}}（{{id}}）

由 Kaiwu 独立产品模板 `node-service` 生成的自包含产品骨架，零第三方运行依赖，不依赖平台仓库即可构建、测试与运行。

## 语义入口

- `kaiwu.project.json`：唯一机器可读声明（`kaiwu.project/1`），定义项目身份、模块、路径（`locations`）、运行目标、契约、命令、能力副本、环境与元数据。
- `authority-registry.json`：主题权威登记表（`kaiwu.ai-control-plane.registry/1`），控制面按任务定位唯一权威文档。
- `project-context.json`：项目上下文（`kaiwu.project-context/1`），区分用户要求/偏好/参考/AI 建议/已批准决策/未知/假设/任务与证据。
- `AGENTS.md`：AI 协作入口与边界。

## 命令

```bash
npm install
npm run typecheck
npm run build
npm test
npm run check
npm start
```

Node 基线：>=24（推荐当前 Active LTS）。生成物 `frontend/dist`、`backend/dist` 不手改；改源码后重建。