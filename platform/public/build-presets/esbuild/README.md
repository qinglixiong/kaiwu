# esbuild 构建预设

一个构建预设只回答「怎么把源码打成产物」，不掺应用装配。

- 同层：`../ts-node`（Node 原生 strip-types，零第三方依赖，直出 `.mjs`）
- 本目录：`bundleEntry(input, options)` 走 esbuild，负责 browser IIFE / bundle / define / minify，
  产物路径与体积按契约回传；调用方只给入口与产物路径，不再各自手写一份 esbuild options
- 入口不存在等构建失败直接抛错，不产出空产物；资产可整体删除（`removable: true`），删除后平台桶零引用
