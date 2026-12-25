# C04 任务调度与后台作业层

- 目录：`host/C04_scheduler/`
- 六边形环位：内圈编排
- 放什么：定时任务、队列消费、批处理
- 不放什么：不写业务规则（规则归 `D_domain`）；不 import 适配器/数据库/框架；不直接做 IO。
- 允许依赖：`D_domain`（内核与 `D08_port`）、`H_cross_cutting`、同域编排层。
- 完成检查：只做编排；副作用经端口；可用假端口（内存实现）单测。
- 行业参考：Cron、Queue Worker、任务调度器
- 详则：`governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md`
