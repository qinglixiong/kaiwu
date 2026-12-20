#!/bin/sh
# 双击打开验收台：固定地址 http://localhost:8787，内容永远是仓库最新构建
cd "$(dirname "$0")" || exit 1
if [ ! -f skeleton/J_governance/J10_console/out/index.html ]; then
  node skeleton/J_governance/J10_console/src/build.mjs
fi
open "http://localhost:8787" >/dev/null 2>&1 &
exec node skeleton/J_governance/J06_scripts/脚本/本地预览.mjs 8787
