# 03 Layout
> 状态：in-progress

同一外壳在不同视口与密度下，几何由求值器一次算出、DOM 接结果、CSS 不再算第二套。本层依赖 02 Shell，见 [ROADMAP.md](../ROADMAP.md) 依赖图。

## 归属

- 登记资产：`layout-tracks`，契约包 [`platform/public/contracts/layout-tracks/`](../../../../../public/contracts/layout-tracks/)；登记行与成熟度见[资产版本清单](../../../../standards/资产版本清单.json)。
- 未登记引用：`shell-layout`，契约包 [`platform/public/contracts/shell-layout/`](../../../../../public/contracts/shell-layout/)；缺口定性见 [CONTRACTS.md](CONTRACTS.md)。
- 几何求值实现挂在现役外壳实现 `partition` 上（02 Shell 层），本层无自有求值代码；层归属机读映射：[`layer-map.json`](../layer-map.json)，人工投影：[ASSET-REGISTRY.md](../ASSET-REGISTRY.md)。

## 文件导航

| 文件 | 固定职责 |
|---|---|
| [TARGET.md](TARGET.md) | 目标效果与可观察完成态 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 结构、职责边界与「不得」清单 |
| [CONTRACTS.md](CONTRACTS.md) | 契约入口、关键字段、消费方与缺口 |
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | 代码现状定位、文档-代码差异记录 |
| [ACCEPTANCE.md](ACCEPTANCE.md) | 可执行验收项与可观察结果 |

## 封层判据

通用判据见 [ROADMAP.md](../ROADMAP.md) 第三节；本层细则在 [ACCEPTANCE.md](ACCEPTANCE.md)。防腐规则（单一 owner、行数、状态派生、版本字面量禁用）：[QUALITY-STANDARDS.md](../QUALITY-STANDARDS.md)。
