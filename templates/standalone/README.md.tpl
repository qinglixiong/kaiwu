# {{title}}（{{id}}）

由 Kaiwu 独立产品模板 `node-service` 生成的自包含产品骨架，零第三方运行依赖，不依赖平台仓库即可构建、测试与运行。

## 语义入口

- `project.config.json`：唯一机器可读声明（`kaiwu.product/2`），定义运行目标、源码范围、模块、契约、命令、路径映射、能力副本与上下文位置。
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