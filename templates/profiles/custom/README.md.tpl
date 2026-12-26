# {{title}}（{{id}}）

由 Kaiwu 独立产品模板 `{{kind}}` profile 生成的自包含产品骨架，零第三方运行依赖，不依赖平台仓库即可构建、测试与运行。

## 语义入口

- `project.config.json`：唯一机器可读声明（`kaiwu.product/2`），定义运行目标、源码范围、模块、契约、命令、路径映射、能力副本与上下文位置。
- `project-context.json`：项目上下文（`kaiwu.project-context/1`）。
- `AGENTS.md`：AI 协作入口与边界。

## 命令

```bash
npm run build
npm test
npm run check
```

命令以 `project.config.json` 为准；生成物不手改。Node 基线：>=24。
