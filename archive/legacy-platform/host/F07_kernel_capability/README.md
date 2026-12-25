# F07 内核能力层

- 目录：`host/F07_kernel_capability/`
- 六边形环位：被驱动侧适配器（外圈）
- 放什么：时钟、ID、随机数、加解密原语等底层能力
- 不放什么：不放业务规则；外部 SDK/驱动只住本层/本域，不得渗入内层。
- 允许依赖：`D_domain` 类型与 `D08_port`（实现它们）、`H_cross_cutting`、本域存储/基础设施层。
- 完成检查：实现端口接口；对端口跑契约测试；换库/换模型不改内核。
- 行业参考：可替换接口：Clock / IdGenerator / Crypto
- 详则：`governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md`
