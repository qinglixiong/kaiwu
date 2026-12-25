> **参考项目声明（ADR-0071）**：本目录是 Kaiwu 平台仓库中的参考/演示/验证项目，不自动代表独立商业产品。本文记录的是该样板当前代码的局部事实，不是新产品模板或全平台规范。不要复制本文件、旧 MJS 命令、三目录结构或旧 System/Layer 声明作为新产品起点。新商业产品使用 platform/tools/create-product.mjs，在平台仓库之外生成独立项目。存量样板按实际变更逐步迁移；TypeScript-first / ESM-first 适用于新增和重构的长期业务逻辑，简单 MJS 工具入口可保留。

---

# AGENTS.md · cockpit（驾驶舱）

> 项目级 AI 入口。进入本项目先读本文件；跨项目/平台规则只在触发时再读根 `AGENTS.md`。

## 项目定位

- 一句话：三目录自包含的经营驾驶舱——项目台账、收支流水、类别、交付物、设计资产、帮助文档、账号角色与审计。
- 不做什么：不依赖平台运行时、根装配配置或根统一启动器；不引入第三方依赖。
- 运行形态：独立 Node HTTP 服务，`node server.mjs` 一条命令启动。

## 常用命令

| 用途 | 命令 | 说明 |
|---|---|---|
| 构建 | `node build.mjs` | 编译 `frontend/*.ts`、`backend/*.ts` 到各自 `dist/` |
| 检查 | `node check.mjs` | 项目级质量门，走本地 `assets/project-gate/` |
| 测试 | `node --test tests/*.test.mjs` | 契约单测与独立服务端到端冒烟 |
| 启动 | `node server.mjs` | 默认 `http://127.0.0.1:5203/` |

配置：`project.config.json` 声明 `consumerSide=frontend`、`targetTier=G6`、适配器绑定与公开配置键。环境变量：`PORT`、`HOST`、`COCKPIT_DATA_FILE`、`COCKPIT_SESSION_SECRET`。演示账号：`admin/admin123`、`operator/operator123`、`viewer/viewer123`。数据落 `.data/cockpit.json`。

## 目录与模块地图

| 路径 | 职责 | 备注 |
|---|---|---|
| `frontend/app.ts` | 分区导航、项目/流水/类别/交付物/设计资产/帮助/管理界面 | |
| `frontend/view-model.ts` / `render.ts` | 视图模型与 HTML 渲染 | 纯函数 |
| `backend/service.ts` | 项目/流水/类别/交付物 CRUD、引用保护、账号角色设置与审计 | 业务用例 |
| `backend/http.ts` | `/api/*` 路由、分区读写强制、静态资源 | 应用层入口 |
| `backend/store.ts` | 本地 JSON 持久化 | 适配器 |
| `backend/seed.ts` | 种子数据读取 `data/seed.json` | 含 5 组 27 组件 18 配方与 3 篇帮助正文 |
| `data/seed.json` | 设计资产与帮助文档种子 | 只读种子 |
| `contracts/` | 常量、错误码、Schema、类型声明 | 只放声明 |
| `assets/design-tokens/`、`assets/project-gate/` | 平台复制资产 | 带 `.provenance.json` |

## 能力与依赖

- 第三方依赖：无。
- 复制资产：`design-tokens` 与 `project-gate`；升级先差异审查再 `--apply`。
- 平台依赖：运行时、构建、项目检查零平台依赖。

## 关键契约

| 契约 | 位置 | 消费方 |
|---|---|---|
| 分区/角色/动作常量 | `contracts/constants.json` | 前后端、权限守卫 |
| 错误码 | `contracts/error-codes.json` | 统一错误响应 |
| 请求体 Schema | `contracts/*.schema.json` | 后端校验 |
| 类型声明 | `contracts/types.d.ts` | 前后端共享声明 |

## 常见任务路线

- 加业务动作：`contracts/` → `backend/service.ts`（含引用保护与分区校验）→ `backend/http.ts` → 前端视图 → 端到端反例。
- 改设计资产/帮助数据：只改 `data/seed.json` 与消费视图，保持正文内化不依赖平台。
- 改角色分区：同步 `backend/http.ts`、`frontend` 导航投影与权限测试。

## 约束与禁区

- 不读取根装配文件或 `../../` 越界引用（`check.mjs` 扫描）。
- `contracts/` 只放声明；种子与运行数据分离，运行数据写 `.data/`。
- 不改 `dist/`；不引入第三方依赖；不跳过测试换绿灯。
- 分区权限必须后端强制，不能只靠前端隐藏。

## 验证与交付

- 交付前至少运行：`node build.mjs`、`node check.mjs`、`node --test tests/*.test.mjs`。
- 交付说明包含：改了什么、为什么、影响模块、测试命令与退出码、未测范围、是否改契约、风险与回滚。