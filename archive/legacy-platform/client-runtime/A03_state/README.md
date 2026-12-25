# A03 状态层

- 目录：`client-runtime/A03_state/`
- 六边形环位：驱动侧适配器（外圈）
- 放什么：端侧状态：选中、表单态、会话、端缓存
- 不放什么：不藏业务规则；不直接访问数据库/持久化实现。
- 允许依赖：内层（`C_application`、`D_domain` 类型与 `D08_port`）、`H_cross_cutting`、本域下层；跨边界走 `B07_contract`。
- 完成检查：只做翻译/交互/展示/聚合；换端只动 `A_client`；交互逻辑可脱离后端测试。
- 行业参考：单向数据流、客户端 store；Zustand / Pinia / Redux
- 详则：`governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md`
