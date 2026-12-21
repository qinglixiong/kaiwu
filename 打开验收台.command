#!/bin/sh
# 双击打开验收台：先按当前源码重建派生产物；开发统一走默认开发服务（自动发现全部项目、页面内可切换）。
# 已有统一开发服务在运行则复用并打开 /console/（不另起进程）；没有才启动默认 dev 服务（默认 5173，被占用自动顺延）。
# 验收台线上仍是独立静态站点（projects/console/out），开发托管与线上部署互不冲突。
cd "$(dirname "$0")" || exit 1
node skeleton/I_delivery/I01_build/generators/derived-project/build.mjs || exit 1
exec node 启动.mjs open /console/
