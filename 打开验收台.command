#!/bin/sh
# 双击打开验收台：统一走根启动器（只挂载验收台剖面），默认地址 http://localhost:5173/console/
cd "$(dirname "$0")" || exit 1
if [ ! -f skeleton/J_governance/J10_console/out/index.html ]; then
  node skeleton/J_governance/J10_console/src/build.mjs
fi
KAIWU_OPEN=1 exec node 启动.mjs console
