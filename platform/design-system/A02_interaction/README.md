# A02 交互层

- 目录：`design-system/A02_interaction/`
- 六边形环位：驱动侧适配器（外圈）
- 放什么：点击、输入、手势、键盘、导航触发
- 不放什么：不藏业务规则；不直接访问数据库/持久化实现。
- 允许依赖：内层（`C_application`、`D_domain` 类型与 `D08_port`）、`H_cross_cutting`、本域下层；跨边界走 `B07_contract`。
- 完成检查：只做翻译/交互/展示/聚合；换端只动 `A_client`；交互逻辑可脱离后端测试。
- 行业参考：事件驱动、焦点与快捷键管理、无障碍交互
- 详则：`governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md`
