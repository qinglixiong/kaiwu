# Kaiwu app — 统一平台应用与业务模块规则

> 先读[根 AGENTS.md](../../AGENTS.md) 与[平台指引](../AGENTS.md)；本文件只写本目录增量规则，正文唯一。`platform/modules/**` 同受本文件约束。

- `platform/app/` 是统一应用骨架（composition root）：入口、Shell 装配、模块注册、路由、上下文与渲染；`platform/modules/` 是 Kaiwu 自身的业务模块（`studio` / `projects` / `workspace` / `workbench` / `assets`）。
- 模块只通过 `platform/app/types.ts` 的模块契约挂载；模块之间不互相 import，不渲染全局 Shell，不复制主题 token、几何或样式。
- 应用与模块直接消费 `platform/frontend/**` 的公开契约，不建第二套 Shell 或令牌副本。
- 用户通过 Kaiwu 创建的产品保持独立仓库，不成为本目录模块。
- 改动前读 `platform/app/README.md`、[ADR-0076](../../platform/governance/decisions/adr/ADR-0076-Kaiwu统一平台单应用形态与五区前端基线.md)、[ADR-0077](../../platform/governance/decisions/adr/ADR-0077-Kaiwu三层边界-平台能力-统一应用骨架-业务模块.md)。
- 需要验证时按需手动运行：`npm run check`、`npm run test:scope` / `npm run test:one <文件>`，或受影响的最小用例，不是每次改完的默认步骤。
