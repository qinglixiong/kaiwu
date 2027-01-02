# 02 Shell（外壳定义层）
> 状态：in-progress · 状态由 [`layer-map.json`](../layer-map.json) 与[资产版本清单](../../../../standards/资产版本清单.json)现算，规则见 [QUALITY-STANDARDS.md](../QUALITY-STANDARDS.md)；本文件只做导航与归属，事实归下面五份。

## 目标

同一产品换外壳：页面身份、路由、业务数据、权限与槽位语义不变，只换常驻容器的组成、落位与呈现形态。

## 归属目录

- 形态声明：[`platform/frontend/shells/forms/`](../../../../../frontend/shells/forms/)，`region-1` … `region-6` 六族
- 现役实现：[`platform/frontend/shells/implementations/partition/`](../../../../../frontend/shells/implementations/partition/)
- 保留位：`console`、`topnav`（maturity=research，不进层状态派生；登记表审计为 reserved，被选中即抛错，不静默降级）

## 文档导航

| 文件 | 固定职责 |
|---|---|
| [TARGET.md](TARGET.md) | 目标效果与可观察完成态 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 结构、职责边界与「不得」清单 |
| [CONTRACTS.md](CONTRACTS.md) | owner 契约入口、关键字段与消费方 |
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | 磁盘现状、代码-文档差异与不确定点 |
| [ACCEPTANCE.md](ACCEPTANCE.md) | 可执行验收项与可观察结果 |

## 封层判据

通用判据见 [ROADMAP.md](../ROADMAP.md) 第三节；本层细则落在 [ACCEPTANCE.md](ACCEPTANCE.md)。层归属投影：[ASSET-REGISTRY.md](../ASSET-REGISTRY.md)。
