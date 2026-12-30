# Kaiwu templates — 产品模板规则

> 先读[根 AGENTS.md](../AGENTS.md)；本文件只写本目录增量规则，正文唯一。

- 模板是薄壳：只放配置、装配与最小启动代码，不放业务逻辑；平台能力与工具按 `deps/` 依赖消费（`kaiwu.platform-deps.json` 与 `includeGate`），模板内不放副本。
- 与 Profile 无关的入口脚本放 `templates/shared/`，由 `profile.json` 的 `sharedFiles` 声明并入（声明即产品内相对落位，如 `check.ts` 或 `scripts/build-support.ts`）；Profile 目录内不得重复定义同名文件。
- 模板变化牵动生成器与独立产品：保持独立产品 clean-checkout 端到端可用（如 `create-product`、`autonomy`、模板 `contract` 测试覆盖的路径）；需要回归证据时按末条按需运行，不是每次改完的默认步骤。
- 模板内能力副本的 provenance/sha256 必须同步更新（用生成器或快照脚本，不手改 digest）；版本号与 `manifest.json`、`version.json`、`.capability.json` 一致。
- 模板不得在运行时依赖 Kaiwu 平台仓库路径；生成后的产品必须能脱离平台独立 `build/check/test/start`。
- 模板的 AI 指令（`AGENTS.md.tpl`）保持精简，指向产品自己的 `project.config.json` 与 `project-context.json`，不复制平台治理。
- 需要验证时按需手动运行：`npm run test:scope` 或受影响的最小用例（`npm run test:one <文件>`）（如 `node --test templates/standalone/tests/contract.test.ts`、`platform/tools/tests/create-product.test.ts`、`platform/tools/tests/profile-generation-baseline.test.ts`）；不是每次改完的默认步骤。
