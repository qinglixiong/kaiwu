# Kaiwu backend — 后端能力资产规则

> 先读[根 AGENTS.md](../../AGENTS.md) 与[平台指引](../AGENTS.md)；本文件只写本目录增量规则，正文唯一。

- 后端能力是 Ports & Adapters 中的适配器：实现公开契约，不定义或改写端口语义。
- 契约包（`platform/public/contracts/**`）不得反向依赖本目录；一致性测试套件放在契约包，由各适配器在自己的 `tests/` 中调用。
- 适配器之间不得互相 import；每个适配器必须保留自己的 `contract.d.ts`（或公开契约副本）、`manifest.json`、`version.json`、`README.md` 与 `tests/`（含 `uninstall.test.ts`）。
- Node 内置模块（`node:fs`、`node:sqlite` 等）只允许出现在本目录适配器；领域/契约代码保持 runtime-agnostic。
- 数据目录必须限制在调用方传入的 `dir` 内；写入优先原子替换；错误路径要可测试。
- 删除一个能力包后平台桶内其它包必须零引用；不得放宽或删除卸载测试。
- 需要验证时按需手动运行：`node platform/tools/typecheck.ts`、受影响的后端测试（`npm run test:scope` / `npm run test:one <文件>`）、`node platform/tools/check-capabilities.ts`；不是每次改完的默认步骤。
