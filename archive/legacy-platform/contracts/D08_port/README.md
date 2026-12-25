> **ARCHIVED / LEGACY CONTRACT SOURCE.** This directory records the former D08 port model and 15-System/83-Layer architecture. It is not the current architecture or a source for new development. Some active prototype tools still import schemas from this directory; those consumers are migration debt. Do not delete files until `tooling/shared`, `tooling/public-catalog`, `tooling/registration-simulator`, and the copied `project-gate` capability have moved to current contract owners and their tests/CI pass.

---

# D08 端口层

- 目录：`contracts/D08_port/`
- 六边形环位：端口（接口声明）
- 放什么：领域对外要求的接口 + 对外提供的能力接口
- 不放什么：不写实现、不引用数据库/网络/框架等技术类型；不放业务规则。
- 允许依赖：领域类型（D04 值对象等）与 `H_cross_cutting` 纯类型。
- 完成检查：只有接口/类型声明；实现全部在外圈；可有多实现。
- 行业参考：六边形端口：Repository / Clock / Notifier 接口
- 详则：`governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md`
