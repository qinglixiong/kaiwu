---
name: design-system
description: 组件与设计系统执行入口。触发词：组件／组件库／设计系统／组件展台／组件文档／设计令牌／主题／新增组件／改组件／组件变体／图标／页面里手写按钮表格。命中后先读唯一标准与组件清单，再按分层落清单、契约、外观、展台与验收；不在项目里自建同类组件或自创维度。
when: 新增或修改组件、设计令牌、主题、组件展台/文档；页面需要按钮、输入、选择、表格、弹窗等 UI；或用户问「组件有什么变体/怎么声明/为什么各项目画得不一样」。
---

# design-system（薄技能，只放入口与义务）

> 本技能不复述标准正文。唯一源＝`J_governance/J02_docs/设计系统与组件标准.md`；决策记录＝`J_governance/J02_docs/adr/ADR-0018-组件标准与唯一源.md`；执行卡＝S40–S44。

## 命中后按序做

1. **读唯一源**：`J_governance/J02_docs/设计系统与组件标准.md`，以及 `A_client/A10_design_system/registry/component-manifest.schema.json`。
2. **先查后建**：查 A10 现有组件清单与 `J_governance/J02_docs/组件迁移账本.json`；已有组件只走标准入口，缺能力先改唯一源与清单，不在页面私自加参数或复制实现。
3. **分层落位**：纯计算进 A05、状态进 A03、交互进 A02、结构与声明式入口进 A01、外观/主题/令牌进 A10；生成展台归 I01、验收测试归 I03、门禁归 J03/J06。
4. **必须有证据**：清单字段完整、能力矩阵真实、每个 `supported` 变体有展台预览与测试；组件展台按 ADR-0036 为单壳派生视图（`~组件展台#component=<component>/<recipe>`，按需分片），不新增每组件独立 HTML/视图；生成物禁止手改。展台生成器 `I_delivery/I01_build/generators/component-workbench/build.mjs`、一致性测试 `I_delivery/I03_test/tests/components/{button,table}.conformance.test.mjs`、门禁 `J_governance/J03_rules/门禁/检查组件清单.mjs`、`J_governance/J03_rules/门禁/检查组件消费与展台.mjs`（按钮/表格手写域基线）与 `J_governance/J03_rules/门禁/检查表格内化.mjs`（表格清洁室与能力诚实）。存量基线 `J_governance/J02_docs/组件门禁基线.json` 按域只减不增；S42 决策见 `J_governance/J02_docs/adr/ADR-0035-表格标准组件内化与垂直样板.md`。
5. **外部对标/内化**：需要拿成熟项目做能力或行为参照时，按 `J_governance/J04_skills/技能/内化/SKILL.md` 九步走；先出 ⓪ 套规划表过目，不复制商业源码，不留许可隐患。
6. **不越权**：项目只消费标准组件（槽位/主题/组合层做差异），不手写组件类名；存量迁移按迁移账本执行，S44（2026-12-22）已收口：按钮/表格手写域清零，门禁零容忍。

## 与其他技能的关系

- 常态行业对标口径：`J_governance/J04_skills/技能/industry-best-practice/SKILL.md` §零。
- 外部资产内化唯一入口：`J_governance/J04_skills/技能/内化/SKILL.md`。
- 治理、变更分级、出卡与教学义务：`J_governance/J04_skills/技能/governance-role/SKILL.md`。