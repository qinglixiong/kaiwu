> **参考项目声明（ADR-0071）**：本目录是 Kaiwu 平台仓库中的参考/演示/验证项目，不自动代表独立商业产品。本文记录的是该样板当前代码的局部事实，不是新产品模板或全平台规范。不要复制本文件、旧 MJS 命令、三目录结构或旧 System/Layer 声明作为新产品起点。新商业产品使用 platform/tools/create-product.mjs，在平台仓库之外生成独立项目。存量样板按实际变更逐步迁移；TypeScript-first / ESM-first 适用于新增和重构的长期业务逻辑，简单 MJS 工具入口可保留。

---

# AGENTS.md · admin-scaffold（Scaffold 管理后台）

> 项目级 AI 入口。进入本项目先读本文件；跨项目/平台规则只在触发时再读根 `AGENTS.md`。

## 项目定位

- 一句话：三目录自包含的综合管理后台——用户/部门/岗位/角色/菜单/字典/参数、数据范围、日志、代码生成与 ZIP 下载。
- 不做什么：不依赖平台运行时、根装配配置或根统一启动器；不引入第三方依赖。
- 运行形态：独立 Node HTTP 服务，`node server.mjs` 一条命令启动。

## 常用命令

| 用途 | 命令 | 说明 |
|---|---|---|
| 构建 | `node build.mjs` | 编译 `frontend/*.ts`、`backend/*.ts` 到各自 `dist/` |
| 检查 | `node check.mjs` | 项目级质量门，走本地 `assets/project-gate/` |
| 测试 | `node --test tests/*.test.mjs` | 内核契约单测与独立服务端到端冒烟 |
| 启动 | `node server.mjs` | 默认 `http://127.0.0.1:5202/` |
| 权限套切换 | `PERMISSION_SET=cooladmin PORT=5302 node server.mjs` | 验证权限套可替换 |

环境变量：`PORT`、`HOST`、`PERMISSION_SET`。演示账号 `admin` / `chensy` / `wumin` / `sunhao`，口令均为 `admin123`（`sunhao` 停用）。数据落 `.data/admin-scaffold.json`。

## 目录与模块地图

| 路径 | 职责 | 备注 |
|---|---|---|
| `frontend/app.ts` | 登录、工作台、按权限投影的 10 个管理页、日志导出、代码导入 | |
| `frontend/view-model.ts` / `render.ts` | 视图模型与 HTML/图表渲染 | 纯函数 |
| `backend/core.ts` / `seed.ts` | 领域模型、权限、不变量守卫与种子 | |
| `backend/data-scope.ts` / `domain-service.ts` | 五种数据范围与业务服务 | 领域层 |
| `backend/routes.ts` / `http.ts` | 全部 `/api` 业务路由、权限强制、CSV 导出 | 应用层入口 |
| `backend/log-view.ts` / `zip.ts` | 日志统计与热力、ZIP 下载 | 独立子模块 |
| `contracts/` | 常量、错误码、Schema、类型声明 | 只放声明 |
| `assets/design-tokens/`、`assets/project-gate/` | 平台复制资产 | 带 `.provenance.json` |

## 能力与依赖

- 第三方依赖：无。
- 复制资产：`design-tokens` 与 `project-gate`；升级先 `copy-asset --diff`，确认后 `--apply`。
- 平台依赖：运行时、构建、项目检查零平台依赖。

## 关键契约

| 契约 | 位置 | 消费方 |
|---|---|---|
| 权限/菜单/数据范围常量 | `contracts/constants.json` | 后端策略、前端投影 |
| 错误码 | `contracts/error-codes.json` | 统一错误响应 |
| 请求体 Schema | `contracts/*.schema.json` | 后端校验 |
| 类型声明 | `contracts/types.d.ts` | 前后端共享声明 |

## 常见任务路线

- 加业务域页面：先补 `contracts/` → `backend/domain-service.ts` 与 `routes.ts` → 前端视图 → 补契约与端到端。
- 改数据范围：从 `backend/data-scope.ts` 起改，后端路由必须强制；补越权反例。
- 改日志/导出：动 `backend/log-view.ts` 或 `zip.ts`，同步 `tests/`。

## 约束与禁区

- 不读取根装配文件或 `../../` 越界引用；不写平台门面导入（`check.mjs` 扫描）。
- `contracts/` 只放声明；运行数据、导出产物不提交。
- 不改 `dist/`；不引入第三方依赖；不跳过测试换绿灯。
- 权限过滤不得只做前端裁剪，后端必须再次强制。

## 验证与交付

- 交付前至少运行：`node build.mjs`、`node check.mjs`、`node --test tests/*.test.mjs`。
- 交付说明包含：改了什么、为什么、影响模块、测试命令与退出码、未测范围、是否改契约、风险与回滚。