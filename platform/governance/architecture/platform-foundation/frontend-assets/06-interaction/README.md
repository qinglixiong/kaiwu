# 06 Interaction & Behavior
> 状态：in-progress

交互与状态行为跨外壳一致：键盘、焦点、浮层、持久化只走一套机制。本层是横切机制，没有独立资产目录，事实由承载资产派生；依赖关系见 [ROADMAP.md](../ROADMAP.md)。

## 归属

- 本层无登记资产（`assets` 为空）；状态按 [layer-map.json](../layer-map.json) 的 `derivesFrom` 现算：`partition`、`view-runtime`、`view-bindings`，三者成熟度见[资产版本清单](../../../../standards/资产版本清单.json)。
- 事实分散在三处承载：partition 的绑定与样式、`app/clients` 客户端状态机、`view-runtime` / `view-bindings` 协议层；代码定位见 [IMPLEMENTATION.md](IMPLEMENTATION.md)。
- 层归属人工投影：[ASSET-REGISTRY.md](../ASSET-REGISTRY.md)；防腐规则（单一 owner、行数、状态派生、版本字面量禁用）：[QUALITY-STANDARDS.md](../QUALITY-STANDARDS.md)。

## 文件导航

| 文件 | 固定职责 |
|---|---|
| [TARGET.md](TARGET.md) | 目标与完成态 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 结构、边界与不得清单 |
| [CONTRACTS.md](CONTRACTS.md) | 契约入口、字段、消费方与缺口 |
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | 代码现状定位与差异记录 |
| [ACCEPTANCE.md](ACCEPTANCE.md) | 可执行验收项与可观察结果 |

## 封层判据

封层口径：通用判据列在 [ROADMAP.md](../ROADMAP.md) 第三节，逐条验收见 [ACCEPTANCE.md](ACCEPTANCE.md)。本层不设独立资产树，验收挂在 02–05 承载资产上，任一承载层改行为都要同时过本层验收。
