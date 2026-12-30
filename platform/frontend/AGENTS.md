# Kaiwu frontend — 前端能力资产规则

> 先读[根 AGENTS.md](../../AGENTS.md) 与[平台指引](../AGENTS.md)；本文件只写本目录增量规则，正文唯一。

- 改这里前先读 `platform/frontend/README.md` 与 `platform/governance/standards/设计系统与组件标准.md`（§0 平台底座优先：新增能力/资产先判底座是否已覆盖，有则消费、不得自造第二份；防组件私藏状态机与样板内联覆盖，底座原语成为默认惯例后退役）。
- 每个能力包必须保留：`README.md`、`manifest.json`、`version.json`、`contract.d.ts`（或等价公开契约）、`tests/`；版本多处一致（含 `.capability.json`）。
- 包之间只通过公开契约协作；不得 import 另一个包的 `src/` 私有实现。删除任一包后平台桶内其它包必须零引用。
- Theme 与 Layout/Shell 正交：主题只改语义 token 映射，不改组件行为、状态机或业务数据；组件不复制主题色值/间距。
- 组件保持 headless：状态、props、事件、无障碍语义是契约；宿主差异放 binding，不放业务逻辑。
- 不为了目录整齐新增包或拆包；新包必须有真实消费者与独立演进价值。
- 需要验证时按需手动运行：`node platform/tools/typecheck.ts`、受影响的前端测试（`npm run test:scope` / `npm run test:one <文件>`）、`node platform/tools/check-capabilities.ts`；不是每次改完的默认步骤。
- 新增品类（一类交互问题的标准解）先登记 `platform/governance/standards/品类目录.json` 并补标准 §8 的收口/放开/门槛，再到样板间挂真实 stories；不在品类页另造预览。
