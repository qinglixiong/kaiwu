# 前端资产文档防腐规则（QUALITY-STANDARDS）

> 状态：accepted · 本文件是平台基础建设文档树（`platform/governance/architecture/platform-foundation/`）的防腐规则唯一 owner。同一主题的其他入口只链接，不复制本文件条文。机检实现只有一处：[`check-docs.ts`](../../../../../platform/tools/check-docs.ts) 的 `platform-foundation` 段。

## 一、六条规则

1. **单一 owner**：同一事实只在一份文件里写，其余文件只写链接。层 README 只做导航与状态，层内事实分别归 TARGET / ARCHITECTURE / CONTRACTS / IMPLEMENTATION / ACCEPTANCE。
2. **行数上限**：`README.md`、`TARGET.md` ≤40 行；`ARCHITECTURE.md` ≤120 行；其余层文件 ≤80 行。超限即检查失败。
3. **数据不进散文**：资产版本、日期、成熟度是 `platform/governance/standards/资产版本清单.json` 与各能力包 `manifest.json` 的唯一事实；本树任何 md 里不得出现登记表的版本字面量，需要写版本时链接登记表。`ASSET-REGISTRY.md` 是 `layer-map.json` + 登记表的投影，只列层归属，不抄版本。
4. **状态派生**：层状态不由人写，由 [`layer-map.json`](layer-map.json) 的引用现算——取该层 `assets` 与 `derivesFrom` 中 maturity ≥ `in-progress` 的条目里最弱的一档；`maturity=research` 的保留位不计入派生，只在层 README 标「保留位」。层 README 的 `> 状态：<词>` 必须与算出的词逐字一致。词只有登记表那三个：`research` / `in-progress` / `production-ready`（口语里的 building = `in-progress`，production = `production-ready`）。
5. **能机检的不写散文**：一条验收只要能写成检查，就写成 `check-*` 并在 `ACCEPTANCE.md` 里指向命令；`ACCEPTANCE.md` 每条必须是「动作 → 可观察结果」，没有可观察结果的不许留在文件里。
6. **契约与文档同批**：改契约、改目录、改成熟度，同批改这里的对应文件；被取代的文件直接删，Git 就是历史，不保留双份、不写“旧版曾如何”。

## 二、每个文件的固定职责

| 文件 | 只写什么 | 不写什么 |
|---|---|---|
| `README.md` | 层目标一句话、状态行、归属目录、六个文件的导航、封层判据指针 | 架构论证、验收细节、数据 |
| `TARGET.md` | 目标效果、可观察的完成态（≤40 行） | 现状差距长清单 |
| `ARCHITECTURE.md` | 结构与职责边界、“不得”清单、与上下层的关系 | 文件台账、实现细节 |
| `CONTRACTS.md` | owner 契约入口与关键字段、谁消费它；契约缺位如实写缺口 | 复述类型定义全文 |
| `IMPLEMENTATION.md` | 代码里现在真实是什么、在哪；**文档说法与代码不符时以代码为准并在此记一行差异** | 计划、路线 |
| `ACCEPTANCE.md` | 每条「动作 → 可观察结果」，能指向 `check-*` 的直接指 | 目标描述、愿望 |

## 三、机检覆盖（全部经 `npm run check:docs`）

- 树内 `REQUIRED` 文件齐全、行数上限、`> 状态：` 与登记表现算值一致、词汇合法；
- 树内 md 出现的登记表版本字面量 = 0；
- `ACCEPTANCE.md` 每条含 `→` 与一处反引号内命令或路径；
- 跨文件重复正文行（≥40 字符的相同行同时出现在两个树内 md）= 0，防止复制第二份 owner；
- 现有检查（相对链接可解析、内联仓库路径存在、ADR 索引覆盖）继续生效。
