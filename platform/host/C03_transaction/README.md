# C03 事务协调层

- 目录：`host/C03_transaction/`
- 六边形环位：内圈编排
- 放什么：跨多步 / 跨服务的最终一致与补偿
- 不放什么：不写业务规则（规则归 `D_domain`）；不 import 适配器/数据库/框架；不直接做 IO。
- 允许依赖：`D_domain`（内核与 `D08_port`）、`H_cross_cutting`、同域编排层。
- 完成检查：只做编排；副作用经端口；可用假端口（内存实现）单测。
- 行业参考：Outbox、Saga、事务消息
- 详则：`governance/J02_docs/分层标准.md`

## 事务边界（与 D08 consistency.md 对齐）

- 本地事务：一组读写包进同一单 store 本地事务；`work(tx)` 抛错回滚（`src/unit-of-work.mjs`）。
- 跨 store：不承诺分布式强一致；`transactAcross()` 显式拒绝（`CROSS_STORE_TRANSACTION_UNSUPPORTED`）。跨 store 最终一致走 Outbox / Saga 编排，不在本层拼伪分布式事务。
- 未知 store / 空 store 名：装配即拒绝，不做隐式兜底。
