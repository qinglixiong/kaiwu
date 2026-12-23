# C04 任务调度与后台作业层

- 目录：`host/C04_scheduler/`
- 六边形环位：内圈编排
- 放什么：定时任务、队列消费、批处理
- 不放什么：不写业务规则（规则归 `D_domain`）；不 import 适配器/数据库/框架；不直接做 IO。
- 允许依赖：`D_domain`（内核与 `D08_port`）、`H_cross_cutting`、同域编排层。
- 完成检查：只做编排；副作用经端口；可用假端口（内存实现）单测。
- 行业参考：Cron、Queue Worker、任务调度器
- 详则：`governance/J02_docs/分层标准.md`

## 调度边界

- 触发：interval / cron 五字段；到期由 `tick()` 推进，调度器自身不启定时器、不睡眠。
- 重试：`retry.maxAttempts` 为 ≥1 整数、`backoffMs` 为非负整数；超限记 `failure`，未超限记 `retry`。
- 运行记录：每次尝试经记录端口落一条（runId / 时间 / 结果 / 错误）。
- 幂等：作业 handler 须可重复执行（重试/重放不产生重复副作用）；`runId` 供去重。幂等键与并发锁归 H06 / 用例层，不在本层实现。
