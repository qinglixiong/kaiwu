# E06 事件存储层

- 目录：`E_data/E06_event_store/`
- 六边形环位：被驱动侧适配器（外圈）
- 放什么：只存事件、不存状态
- 不放什么：不放业务规则；外部 SDK/驱动只住本层/本域，不得渗入内层。
- 允许依赖：`D_domain` 类型与 `D08_port`（实现它们）、`H_cross_cutting`、本域存储/基础设施层。
- 完成检查：实现端口接口；对端口跑契约测试；换库/换模型不改内核。
- 行业参考：Event Store、Event Sourcing
- 详则：`J_governance/J02_docs/分层标准.md`
