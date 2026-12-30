# Kaiwu contracts — 公开契约规则

> 先读[根 AGENTS.md](../../../AGENTS.md) 与[平台指引](../../AGENTS.md)；本文件只写本目录增量规则，正文唯一。

- 契约包只包含：类型/接口（`contract.d.ts` / `contract.json`）、纯函数或纯运行时无关逻辑、`src/` 公开入口、一致性套件与 `tests/`；不得 import `platform/backend/**`、`platform/frontend/**`、`platform/app/**` 或具体适配器。
- Node 专属实现放在独立文件（如 `src/node.ts`），不得进入 runtime-neutral 入口；核心类型不依赖 `node:*`。
- 契约/Schema 变更必须同时更新：生成类型、示例、契约测试、README 与根 `CHANGELOG.md`；可用 `npm run contracts:check` 校验一致（按需手动运行）。
- 每个包保留 `README.md`、`manifest.json`、`version.json`、`.capability.json` 与 `tests/`；测试需覆盖包内自洽与跨包引用（后端适配器另有 `tests/uninstall.test.ts`）。
- 破坏性变更提升主版本，并在 CHANGELOG 写迁移方式；兼容代码用 `Compatibility (YYYY-MM): ...; drop <when>` 标记。
- 一致性测试只证明"套件能拒绝错误实现"与套件自身语义；真实适配器的通过证明放在适配器测试里。
- 需要验证时按需手动运行：`node platform/tools/typecheck.ts`、`npm run contracts:check`、受影响的契约测试（`npm run test:scope` / `npm run test:one <文件>`）；不是每次改完的默认步骤。
