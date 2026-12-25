---
name: design-system
description: 组件、设计系统、外壳契约与起手模板执行入口。触发词：组件／组件库／设计系统／组件展台／组件文档／设计令牌／主题／新增组件／改组件／组件变体／图标／页面里手写按钮表格／外壳契约／能力声明／原生控件迁移／起手模板／按设计系统检查。命中后先读唯一标准、壳契约与组件清单，再按分层落清单、契约、外观、展台与验收；不在项目里自建同类组件、自创维度或绕过壳/模板契约。
when: 新增或修改组件、设计令牌、主题、组件展台/文档、外壳能力或起手模板；页面需要按钮、输入、选择、表格、弹窗等 UI；做原生控件迁移；或用户要求按设计系统规范检查/审计时。
---

# design-system（薄技能，只放入口与义务）

> 本技能不复述标准正文。唯一源＝`governance/J02_docs/设计系统与组件标准.md`；决策记录＝`governance/J02_docs/adr/ADR-0018-组件标准与唯一源.md`；壳契约唯一源＝`design-system/A10_design_system/shells/contract/shell-contract.json`；组件清单契约＝`design-system/A10_design_system/registry/component-manifest.schema.json`；执行卡＝S40–S44。

## 命中后按序做

1. **读唯一源**：`governance/J02_docs/设计系统与组件标准.md`、`design-system/A10_design_system/registry/component-manifest.schema.json`、`design-system/A10_design_system/shells/contract/shell-contract.json`；涉及壳时同时读 `shell-capabilities.schema.json` 与各壳的 `passport.json` / `capabilities.json`。
2. **先查后建**：查 A10 现有组件清单与 `governance/J02_docs/组件迁移账本.json`；已有组件只走标准入口，缺能力先改唯一源与清单，不在页面私自加参数或复制实现。若仓库有组件与无头实现的对账表（如 `registry/headless-adapters.json`），必须双向对账，无未解释缺口。
3. **分层落位**：纯计算进 A05、状态进 A03、交互进 A02、结构与声明式入口进 A01、外观/主题/令牌进 A10；生成展台归 I01、验收测试归 I03、门禁归 J03/J06。
4. **必须有证据**：清单字段完整、能力矩阵真实、每个 `supported` 变体有展台预览与测试；组件展台按 ADR-0036 为单壳派生视图（`~组件展台#component=<component>/<recipe>`，按需分片），不新增每组件独立 HTML/视图；生成物禁止手改。展台生成器 `delivery/I01_build/generators/component-workbench/build.mjs`、一致性测试 `quality/I03_test/tests/components/{button,table}.conformance.test.mjs`、门禁 `governance/J03_rules/门禁/检查组件清单.mjs`、`governance/J03_rules/门禁/检查组件消费与展台.mjs`（按钮/表格手写域零容忍）与 `governance/J03_rules/门禁/检查表格内化.mjs`（表格清洁室与能力诚实）。S44 清零后 S45 已删除 `组件门禁基线.json`，组件门禁均零容忍无白名单；S42 决策见 `governance/J02_docs/adr/ADR-0035-表格标准组件内化与垂直样板.md`。
5. **外壳与适配器单一源**：壳槽位、能力、降级目标以契约为准；每套壳必须声明真实能力与适配器实现，不声明未实现能力。壳客户端行为只放壳适配器的唯一源，装配层只加载/组装，不在装配层复制脚本、不硬编码 `.hs-*` 类名或 `localStorage` 键名（门禁 `检查壳契约.mjs` 扫描）。
6. **页面只用标准组件**：页面通过 A01 页面模型与 A10/A01 标准组件表达界面，禁止在页面手写按钮/表格/下拉/输入/日期/弹窗/确认框等原生控件或壳布局类；存量迁移按迁移账本真正迁移，**只登记豁免不算完成**，审计时要把未迁移项列为未完成。
7. **起手模板走统一入口**：新建项目按统一模板入口生成（目标入口 `node 启动.mjs new <id> --template landing|workbench`），生成后必须通过模板门禁与项目测试；缺 CLI 接入就补 CLI，不另造第二套模板目录。
8. **外部对标/内化**：需要拿成熟项目做能力或行为参照时，按 `governance/J04_skills/技能/内化/SKILL.md` 九步走；先出 ⓪ 套规划表过目，不复制商业源码，不留许可隐患。
9. **运行态验收**：改了页面模型、宿主、壳客户端脚本或组件渲染后，不只看单测；必须重启实际运行进程并打开真实页面验证，不用旧进程结果冒充已修复。
10. **不越权**：项目只消费标准组件（槽位/主题/组合层做差异），不手写组件类名；共享源（规则、门禁、壳契约、令牌、生成器）改动走治理归口。

## 检查模式（用户说「按设计系统 Skill 检查/审计」时）

逐项执行并给证据，结果按表格输出：

| 检查项 | 判定（通过/不通过/不适用） | 证据（路径:行号或命令输出摘要） | 修复动作 |
|---|---|---|---|

必须覆盖：

1. 外壳契约与能力声明：`passport.json` / `capabilities.json` 是否齐全、无未知能力、降级目标真实、适配器有实现；`检查壳契约.mjs` 是否绿。
2. 平台运行时耦合：platform 运行时代码是否有 `.hs-*` 硬编码、私查壳节点、重复壳客户端脚本；壳客户端是否只有单一源。
3. 组件清单与对账：清单、变体、展台、测试、无头实现映射是否一致；`检查组件清单.mjs`、`检查组件消费与展台.mjs` 是否绿。
4. 原生控件残留：页面/项目资产中是否仍有原生控件（`select`/`input`/`textarea`/`date`/`alert`/`confirm` 等）；已登记豁免也要写明数量、范围与“未真正迁移”，不能报成零残留。
5. 视图与展台：`检查视图.mjs --strict`、`检查设计系统.mjs` 是否通过；生成物是否由源重生成而非手改。
6. 起手模板：统一 CLI 模板入口是否存在且可生成 landing / workbench，两套模板是否通过门禁与项目测试；缺 CLI 就是未完成项。
7. 运行态：若本轮有页面/壳/组件改动，是否有重启服务后真页面验证的证据。
8. 收尾：运行 `node kaiwu.mjs check`（L1 局部，必要时 `node kaiwu.mjs check --scope A10`）；不通过项按治理流程开干净分支修复并复验，只有复验通过才报完成。全量由显式 `node kaiwu.mjs verify --full` 或独立 workflow 执行。

## 与其他技能的关系

- 常态行业对标口径：`governance/J04_skills/技能/industry-best-practice/SKILL.md` §零。
- 外部资产内化唯一入口：`governance/J04_skills/技能/内化/SKILL.md`。
- 多代理并行/分支/worktree/合并：`governance/J04_skills/技能/多代理并行交付/SKILL.md`。
- 治理、变更分级、出卡与教学义务：`governance/J04_skills/技能/governance-role/SKILL.md`。