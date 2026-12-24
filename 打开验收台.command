#!/bin/sh
# 双击打开验收台：先按当前源码重建派生产物；开发统一走默认开发服务（自动发现全部项目、页面内可切换）。
# 已有统一开发服务在运行则复用并打开 /console/（不另起进程）；没有才启动默认 dev 服务（默认 5180，被占用自动顺延）。
# 验收台线上仍是独立静态站点（projects/console/out），开发托管与线上部署互不冲突。
#
# 【旧关口降级标注】本入口仅用于本仓开发期聚合预览与验收台，项目独立运行不需要它；
# 项目按 `frontend/backend/contracts` 三目录自带 `build.mjs`/`server.mjs`/`check.mjs` 自包含运行。
# 存量路径保持兼容，不作为项目运行的必经关口；新口径以 R-ADM-01 定义式准入为准。
cd "$(dirname "$0")" || exit 1
node platform/delivery/I01_build/generators/derived-project/build.mjs || exit 1
exec node 启动.mjs open /console/
