# 04 Theme & Token
> 状态：in-progress

令牌层冻结外观词汇与度量刻度，主题层在令牌词汇内提供可切换品牌外观；视觉只走令牌，结构不由主题决定。本层可与 02 Shell、03 Layout 并行，并行划分见 [ROADMAP.md](../ROADMAP.md)。

## 归属

- 登记资产：令牌资产 [`cockpit-tokens`](../../../../../frontend/tokens/cockpit-tokens/)，主题资产 [`cockpit-theme`](../../../../../frontend/themes/cockpit-theme/)；登记行与成熟度见[资产版本清单](../../../../standards/资产版本清单.json)。
- 未登记引用：`indigo-theme`、`paper-theme`（`frontend/themes/` 目录资产，无登记表行）；缺口定性见 [CONTRACTS.md](CONTRACTS.md)。
- 层归属机读映射：[`layer-map.json`](../layer-map.json)；人工投影：[ASSET-REGISTRY.md](../ASSET-REGISTRY.md)。

## 文件导航

| 文件 | 固定职责 |
|---|---|
| [TARGET.md](TARGET.md) | 目标效果与可观察完成态 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 结构、职责边界与「不得」清单 |
| [CONTRACTS.md](CONTRACTS.md) | 契约入口、关键字段、消费方与缺口 |
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | 代码现状定位、文档-代码差异记录 |
| [ACCEPTANCE.md](ACCEPTANCE.md) | 可执行验收项与可观察结果 |

## 封层判据

封层通用判据见 [ROADMAP.md](../ROADMAP.md) 第三节；本层细则在 [ACCEPTANCE.md](ACCEPTANCE.md)。防腐规则（单一 owner、行数、状态派生、版本字面量禁用）：[QUALITY-STANDARDS.md](../QUALITY-STANDARDS.md)。
