# esbuild 构建预设（保留位）

一个构建预设只回答「怎么把源码打成产物」，不掺应用装配。

- 已装：`../ts-node`（Node 原生 strip-types，零第三方依赖）
- 本目录：esbuild 的位置已留，`bundleEntry` 签名与契约先定死，实现随模板自写的 esbuild 配置迁入时补
- 被调用即抛错，不静默降级；资产可整体删除（`removable: true`），删除后平台桶零引用
