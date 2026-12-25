# A04 端侧用例层

- 目录：`client-runtime/A04_use_case/`
- 六边形环位：驱动侧适配器（外圈）
- 放什么：用户任务级流程：提交→校验→保存→跳转
- 不放什么：不藏业务规则；不直接访问数据库/持久化实现。
- 允许依赖：内层（`C_application`、`D_domain` 类型与 `D08_port`）、`H_cross_cutting`、本域下层；跨边界走 `B07_contract`。
- 完成检查：只做翻译/交互/展示/聚合；换端只动 `A_client`；交互逻辑可脱离后端测试。
- 行业参考：用例编排、流程状态机（端侧只做编排，不写业务规则）
- 详则：`governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md`
