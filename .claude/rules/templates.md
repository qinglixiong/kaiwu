---
paths:
  - "templates/**"
---

# 产品模板规则

- 模板是薄壳：只放配置、装配与最小启动代码，不放业务逻辑；能力通过 `assets/<capability>/` 或公开契约接入。
- 模板变化必须保持独立产品 clean-checkout 端到端通过：`node --test platform/tools/tests/create-product.test.ts` 与 `tooling/workspace/tests/autonomy.test.ts`。
- 模板内能力副本的 provenance/sha256 必须同步更新（用生成器或快照脚本，不手改 digest）；版本号与 `manifest.json`、`version.json`、`.capability.json` 一致。
- 模板不得在运行时依赖 Kaiwu 平台仓库路径；生成后的产品必须能脱离平台独立 `build/check/test/start`。
- 模板的 AI 指令（`AGENTS.md.tpl`）保持精简，指向产品自己的 `project.config.json` 与 `project-context.json`，不复制平台治理。
- 需要验证时按需手动运行：`npm test` 或受影响的最小用例（如 `node --test templates/standalone/tests/contract.test.ts`、`platform/tools/tests/create-product.test.ts`、`platform/tools/tests/profile-generation-baseline.test.ts`）；不是每次改完的默认步骤。
