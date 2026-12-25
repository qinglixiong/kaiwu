> **历史验证报告（2026-12-26）**：本文记录旧会话加载协议的验证，不再定义新会话工作方式。当前入口与生命周期分别见 J09_control_plane/加载协议.md 和统一AI研发施工验证与交付流程目标版.md。

---

# 阶段 C · 真实新 AI 会话工作流验证报告

> 状态：**DONE**（E0 机器证据 + E2 源码事实）
> 依据：`ADR-0069` §五、总施工令 §7 / §14；上下文分层 L0→L3 与模板正本见 `AI高效开发工作流.md`、`模板/AI项目上下文/`。
> 会话形态：全新独立 general-purpose 子代理，无本会话历史、无平台全局规则预载，仅给下方任务卡与上下文边界。

## 一、任务卡（实例）

| 项 | 内容 |
|---|---|
| 目标 | `projects/storefront` 商品列表 `listProducts` 新增可选只读查询参数 `minStock`，过滤 `stock >= minStock`；缺省行为不变，非法值沿用既有 `validationFailed` 路径 |
| 范围 | `projects/storefront/backend/service.ts`、`projects/storefront/tests/` |
| 文件所有权 | 允许：上述两项；禁止：`contracts/`、`assets/`、`frontend/`、`server.mjs`、`build.mjs`、`check.mjs`、`AGENTS.md`、`project.config.json` 及任何仓库外文件 |
| 契约 | 无公开契约变更；新增可选查询参数，错误码沿用 `VALIDATION_FAILED` |
| 验收 | `node build.mjs`、`node check.mjs`、`node --test tests/*.test.mjs` 全绿；补测试覆盖 0/边界/非法值/组合筛选；不删改既有断言 |
| 禁改范围 | 不得读取根 `AGENTS.md`、根 `README.md`、`platform/`、根 `package.json`、`shell.config.mjs`、`启动.mjs`；不得 git commit/push |

## 二、实际读取文件与上下文范围（AI 自报 + 源码核对）

| 层级 | 文件（相对仓库根） | 行数 |
|---|---|---|
| L0 项目入口 | `projects/storefront/AGENTS.md` | 77 |
| L1 任务模块 | `projects/storefront/backend/service.ts` | 120 |
| L1 任务模块 | `projects/storefront/backend/http.ts` | 175 |
| L1 任务模块 | `projects/storefront/backend/errors.ts` | 39 |
| L1 任务模块 | `projects/storefront/backend/validation.ts` | 47 |
| L1 任务模块 | `projects/storefront/backend/seed.ts` | 16 |
| L1 契约 | `projects/storefront/contracts/constants.json` | 29 |
| L2 相关测试 | `projects/storefront/tests/e2e.test.mjs` | 205 |
| L2 相关测试 | `projects/storefront/tests/contract.test.mjs` | 187 |
| L2 相关测试 | `projects/storefront/tests/backend-switch.test.mjs` | 115 |
| L2 验证入口 | `projects/storefront/build.mjs` | 113 |
| L2 验证入口 | `projects/storefront/check.mjs` | 192 |

合计 **12 个文件、约 1315 行**，全部位于 `projects/storefront/`；另做 2 次目录列举（项目根与 `tests/`），未读任何文件内容。L3 平台全局规则 **0 次加载**。未读取根入口、平台治理、其他项目或根锁文件。

## 三、交付报告（实例）

- 改动：`projects/storefront/backend/service.ts` 的 `listProducts` 增加 `minStockText` 解析（`/^\d+$/` + `Number.isSafeInteger`，空/空白不生效，0 合法，非法值抛 `validationFailed('无效的最小库存')`）与过滤分支 `if (minStock !== null && (row.stock ?? 0) < minStock) return false;`，与 `status`/`q` 组合生效；新增 `projects/storefront/tests/min-stock.test.mjs` 3 项子测试；`node build.mjs` 重建 1 个产物 `backend/dist/service.mjs`。
- 原因：验证「只凭项目级 L0 入口与任务相关上下文即可完成真实业务改动并交付」，不加载平台全局规则。
- 影响模块：仅 `backend/service.ts` 与产物 `backend/dist/service.mjs`；`backend/http.ts` 已透传 `url.searchParams` 无需改动；前端、`contracts/`、`assets/` 未改。
- 路径澄清：本项目实际商品列表路径常量为 `CONSTANTS.PRODUCTS_LIST_PATH = '/api/products.list'`，按文件所有权未改接口路径。

### 机器验证（工作目录 `projects/storefront`，顺序执行）

| 命令 | 退出码 | 关键输出 |
|---|---|---|
| `node build.mjs` | 0 | `[build] TS -> .mjs 完成：1 个产物更新，零第三方依赖、零平台引用。` |
| `node check.mjs` | 0 | `5/5 PASS`（顶层准入 3/7 类；源码边界 35 文件 0 处禁止引用；契约一致性 30 处引用；assets 7 个能力包；自带单测 4 pass / 0 fail） |
| `node --test tests/*.test.mjs` | 0 | `tests 18 / pass 18 / fail 0 / skipped 0`（本次核验复跑同为 18 pass / 0 fail），含新增 3 项 minStock 子测试，原有 15 项全部通过 |

- 未执行 / 未测范围：未针对 `node:sqlite` 存储后端单独跑 minStock（服务层过滤与存储无关，`backend-switch.test.mjs` 仍全通过）；未启动独立 `server.mjs` 进程发 HTTP 请求（已在 `handleApi` 层覆盖 200/422）；前端未加 minStock 控件（不在任务范围）。
- 契约变化：无；风险：校验严格（拒绝 `+3`、`1e2`、超安全整数），非法 `minStock` 与非法 `status` 同时出现时先报 `status`（与既有顺序一致）。
- 回滚：删除 `tests/min-stock.test.mjs`，移除 `backend/service.ts` 中 `minStockText`/`minStock` 解析与过滤分支，重跑 `node build.mjs` 与上述三条验证命令。
- 耗时：阅读+实现+验证约 5–8 分钟，三条命令合计约 8.8 秒；首次运行即全绿，无失败、无阻塞。

## 四、结论与局限

- **DONE**：真实新会话在严格单项目上下文（12 文件 / 1315 行 / L3 零加载）下完成可验证业务改动，证明项目级 `AGENTS.md` + 模块地图 + 本地 `check.mjs` 足以支撑小任务闭环。
- 局限：本次为单一 `reference` 项目的小任务样本；跨模块/契约变更仍需 L1 任务说明与 L2 契约消费验证，不能据此宣称所有复杂任务均可脱离平台上下文。
