# I04 制品与依赖层

- 目录：`delivery/I04_artifact/`
- 六边形环位：开发期/治理（不参与运行时）
- 放什么：平台依赖锁 platform.lock.json（lockfile.mjs --write/--check）、制品指纹与分段 manifest、许可证/NOTICES/SBOM 清单
- 不放什么：不被运行时依赖；不进入业务运行时依赖环。
- 允许依赖：开发期可读任意域；生成物不手改。
- 完成检查：运行时不依赖它；产物与检查可机器复跑；文档/规则可追溯唯一事实源。
- 行业参考：Lockfile、SLSA/制品清单、许可证清单、SBOM、NOTICES
- 详则：`governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md`
