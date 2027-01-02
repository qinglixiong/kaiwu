# 05 Component
> 状态：in-progress · 状态由 [`layer-map.json`](../layer-map.json) 与[资产版本清单](../../../../standards/资产版本清单.json)现算，规则见 [QUALITY-STANDARDS.md](../QUALITY-STANDARDS.md)；本文件只做导航与归属，事实归下面五份。

## 目标

任意组件在外壳 × 主题 × 密度 × 断点四维下契约一致；组件保持无头核心，宿主差异经薄绑定承接，不带业务语义。

## 归属目录

- 组件包：[`platform/frontend/components/`](../../../../../frontend/components/)，`button`、`cascade-dropdown`、`cascade-nav`、`checkbox`、`dialog`、`input`、`select`、`switch`、`table`、`tabs`、`toast` 共 11 个；另有共享 `tests/` 目录，不算组件包。
- 纯刻度原语：[`platform/frontend/primitives/base-primitives/`](../../../../../frontend/primitives/base-primitives/)，只供壳结构件复用。
- 层归属机读映射：[`layer-map.json`](../layer-map.json)；人工投影：[ASSET-REGISTRY.md](../ASSET-REGISTRY.md)。

## 文档导航

| 文件 | 固定职责 |
|---|---|
| [TARGET.md](TARGET.md) | 目标效果与可观察完成态 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 结构、职责边界与「不得」清单 |
| [CONTRACTS.md](CONTRACTS.md) | 契约入口、关键字段、消费方与缺口 |
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | 磁盘现状定位、代码-文档差异记录 |
| [ACCEPTANCE.md](ACCEPTANCE.md) | 可执行验收项与可观察结果 |

## 封层判据

通用判据见 [ROADMAP.md](../ROADMAP.md) 第三节；本层细则落在 [ACCEPTANCE.md](ACCEPTANCE.md)。
