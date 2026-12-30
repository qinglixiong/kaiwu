# Kaiwu backend — 后端能力资产规则

> 先读[根 AGENTS.md](../../AGENTS.md) 与[平台指引](../AGENTS.md)；本文件只写本目录增量规则，正文唯一。

- 后端能力是 Ports & Adapters 中的适配器：实现公开契约，不定义或改写端口语义。
- 契约包（`platform/public/contracts/**`）不得反向依赖本目录；一致性测试套件放在契约包，由各适配器在自己的 `tests/` 中调用。
- 适配器之间不得互相 import（含源码与测试源码之外的运行时模块；依赖方向只能是适配器 → 契约 port）。跨适配器共享的运行时纯逻辑（如集合名校验、ID 生成）单源放在其声明的契约 port 子模块（如 `storage-port/src/records.ts`），经 `#kaiwu/<port>/<子模块>` 导入：仓库根与产品 `package.json` 的 `imports` 各自解析到源码树与 `deps/contracts/<name>/` 稳定锚点，子路径直引、不走含 `node:*` 的总桶。
- 每个适配器保留自包含的类型声明 `contract.d.ts`、`manifest.json`（`dependencies` 声明所依赖的契约 port）、`version.json`、`README.md` 与 `tests/`。
- Node 内置模块（`node:fs`、`node:sqlite` 等）只允许出现在本目录适配器；领域/契约代码保持 runtime-agnostic。
- 数据目录必须限制在调用方传入的 `dir` 内；写入优先原子替换；错误路径要可测试。
- 删除一个能力包后平台桶内其它包必须零引用；新增或修改适配器行为时用当次一致性测试（`tests/conformance.test.ts`）证明合规。
- 需要验证时按需手动运行：`node platform/tools/typecheck.ts`、受影响的后端测试（`npm run test:scope` / `npm run test:one <文件>`）、`node platform/tools/check-capabilities.ts`；不是每次改完的默认步骤。
