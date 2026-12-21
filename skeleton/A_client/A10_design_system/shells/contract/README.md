# shells/contract · 壳槽位契约（App Shell Named Slots）

- 唯一源：`shell-contract.json`（槽位字典，v1.0.0，12 槽，`main` 必填）。
- 能力声明 schema：`shell-capabilities.schema.json`；每套壳在自己的目录放 `capabilities.json`，必须覆盖全部槽位并声明 `provided / degraded / unsupported`，`degraded` 必须显式指向 `provided` 目标槽。
- 页面模型契约：`A_client/A01_view/contracts/page-model.schema.json`（A01 纯函数 `createPageModel` / `validatePageModel`）。
- 容器适配器类型契约：`container-adapter.contract.json`（协议信封、双向消息类型与 7 项必测一致性项）；Web Component / iframe 当前仅保留类型空位，生产启用清单为空。
- 壳接入规程：`J_governance/J02_docs/壳接入规程.md`（新壳声明、选型、契约测试与登记唯一流程）。
- 门禁：`J_governance/J03_rules/门禁/检查壳契约.mjs`（R-CN-24）；契约测试：`I_delivery/I03_test/tests/shell-contract.test.mjs`。
- 决策记录：`J_governance/J02_docs/adr/ADR-0017-壳槽位契约与页面模型标准.md`、`J_governance/J02_docs/adr/ADR-0043-容器适配器契约与壳接入规程.md`。
