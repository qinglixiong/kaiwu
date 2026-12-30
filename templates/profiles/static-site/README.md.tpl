# {{title}}（{{id}}）

由 Kaiwu 独立产品模板 `{{kind}}` profile 生成的自包含产品骨架，零第三方运行依赖，不依赖平台仓库即可构建、测试与运行。

## 语义入口

- `kaiwu.project.json`：唯一机器可读声明（`kaiwu.project/1`），定义项目身份、模块、路径（`locations`）、运行目标、契约、命令、能力副本、环境与元数据。
- `authority-registry.json`：主题权威登记表（`kaiwu.ai-control-plane.registry/1`），控制面按任务定位唯一权威文档。
- `project-context.json`：项目上下文（`kaiwu.project-context/1`）。
- `AGENTS.md`：AI 协作入口与边界。

## 命令

```bash
npm run build
npm test
npm run check
```

命令以 `kaiwu.project.json` 的 `commands` 为准；生成物不手改。Node 基线：>=24。
## 前端消费形态

- `deps/`：平台运行时与组件、令牌资产以依赖形式安装（由 `kaiwu.platform-deps.json` 声明，版本锁定在 `kaiwu.deps.lock.json`，带 `entry/` 稳定入口）；升级走平台依赖同步，不手改依赖内容。
- 页面只消费资产公开入口与 React 19 官方薄绑定（`createReactButtonBinding` / `createReactDialogBinding`），不手写资产类名与结构。
- `react` / `react-dom` / `esbuild` 只在 `devDependencies`：构建期用 esbuild 打包客户端入口，产物已内联框架运行时，运行时零第三方依赖。
- 构建期预渲染静态标记，浏览器 hydration 接管交互；`dist/index.html` 可直接用浏览器打开，不需要 Node 服务。

