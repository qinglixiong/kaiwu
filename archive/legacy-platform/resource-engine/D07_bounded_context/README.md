# D07 限界上下文层

- 目录：`resource-engine/D07_bounded_context/`
- 六边形环位：内核逻辑（纯）
- 放什么：业务边界与外部概念的翻译
- 不放什么：不放 IO、网络、数据库、UI、框架、当前时间/随机/全局状态；不放别的层的规则；不产生副作用。
- 允许依赖：本域内核层（D01–D07、D09）、`D08_port`、`H_cross_cutting` 纯工具。
- 完成检查：无副作用、优先纯函数；不启动数据库/服务即可单测；外部能力一律经 `D08_port`。
- 行业参考：Context Map、防腐接口
- 详则：`governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md`
