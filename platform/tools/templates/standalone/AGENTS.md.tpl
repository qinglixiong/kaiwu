# AGENTS.md · {{id}}（{{title}}）

> 项目级 AI 入口。进入本项目先读本文件；跨项目/平台规则只在触发时再读根 `AGENTS.md`。

## 项目定位

- 一句话：{{title}}，独立运行的三目录最小项目。
- 不做什么：不依赖平台运行时、根装配配置或根统一启动器；不引入第三方依赖。
- 运行形态：独立 Node HTTP 服务，`node server.mjs` 启动（启动前自动构建）。

## 常用命令

| 用途 | 命令 | 说明 |
|---|---|---|
| 构建 | `node build.mjs` | TS → `frontend/dist/`、`backend/dist/` |
| 检查 | `node check.mjs` | 顶层准入、源码边界、契约声明、assets 凭证、自带单测 |
| 测试 | `node --test tests/*.test.mjs` | 契约与 HTTP 冒烟 |
| 启动 | `node server.mjs` | 默认 `http://127.0.0.1:5199/` |

环境变量：`PORT`、`HOST`。

## 目录与模块地图

| 路径 | 职责 | 备注 |
|---|---|---|
| `frontend/app.ts` | 纯视图模型 | 无 DOM/网络依赖 |
| `frontend/index.html` | 页面骨架 | 调用 `/frontend/dist/app.mjs` |
| `backend/http.ts` | `/api/*` 纯函数路由 | 无第三方依赖 |
| `server.mjs` | HTTP 服务与静态资源 | 启动前自动 build |
| `contracts/` | 类型与常量声明 | 只放声明 |
| `assets/project-gate/` | 项目级质量门复制资产 | 随包冻结准入定义 |
| `tests/contract.test.mjs` | 契约与端到端测试 | |

## 关键契约

| 契约 | 位置 | 消费方 |
|---|---|---|
| 服务名/端口/健康路径 | `contracts/constants.json` | 前端、后端、测试 |
| 返回体类型 | `contracts/types.d.ts` | 前后端类型 |

## 常见任务路线

- 加接口：`contracts/constants.json` 与 `types.d.ts` → `backend/http.ts` → 前端/测试。
- 加页面逻辑：`frontend/app.ts` 纯函数 → `index.html` 调用 → 补测试。
- 升级能力包：在仓库根运行 `node platform/tools/copy-asset.mjs --upgrade projects/{{id}} project-gate`，审查差异后追加 `--apply`。

## 约束与禁区

- 不读取根 `package.json`、`shell.config.mjs`、`启动.mjs`、`platform.lock.json`，不写 `../../` 越界引用（`check.mjs` 静态扫描）。
- `contracts/` 只放声明；`dist/` 不改；不引入第三方依赖；不跳过测试换绿灯。

## 验证与交付

- 交付前至少运行：`node build.mjs`、`node check.mjs`、`node --test tests/*.test.mjs`。
- 交付说明包含：改了什么、为什么、影响模块、测试命令与退出码、未测范围、是否改契约、风险与回滚。