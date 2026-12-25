# {{title}}（{{id}}）

独立三目录项目：`frontend/` + `backend/` + `contracts/`，零第三方依赖、零平台运行时依赖。

## 常用命令

```bash
node build.mjs && node server.mjs   # 默认 http://127.0.0.1:5199/
node check.mjs
node --test tests/*.test.mjs
```

环境变量：`PORT`、`HOST`。运行数据写 `.data/`（已 gitignore）。

## 目录

- `frontend/`：纯视图模型与页面；构建产物在 `frontend/dist/`。
- `backend/`：纯函数路由；构建产物在 `backend/dist/`。
- `contracts/`：只放类型、常量、Schema 声明。
- `assets/`：复制安装的能力包，带 `.provenance.json`。
- `tests/`：项目自带契约与端到端测试。
- `AGENTS.md`：AI 项目入口，改代码前先读。