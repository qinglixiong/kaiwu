# shells/contract · 壳槽位契约（App Shell Named Slots）

- 唯一源：`shell-contract.json`（槽位字典，v1.0.0，12 槽，`main` 必填）。
- 能力声明 schema：`shell-capabilities.schema.json`；每套壳在自己的目录放 `capabilities.json`，必须覆盖全部槽位并声明 `provided / degraded / unsupported`，`degraded` 必须显式指向 `provided` 目标槽。
- 页面模型契约：`A_client/A01_view/contracts/page-model.schema.json`（A01 纯函数 `createPageModel` / `validatePageModel`）。
- 门禁：`J_governance/J03_rules/门禁/检查壳契约.mjs`（R-CN-24）；契约测试：`I_delivery/I03_test/tests/shell-contract.test.mjs`。
- 决策记录：`J_governance/J02_docs/adr/ADR-0017-壳槽位契约与页面模型标准.md`。
