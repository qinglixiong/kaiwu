#!/bin/sh
# 双击打开验收台：先按当前源码重建（确定性壳+分片+发布清单），再走根启动器只挂验收台剖面
# 默认地址 http://localhost:5173/console/；若 5173 被占用，启动器自动顺延到下一个可用端口并打印实际地址
cd "$(dirname "$0")" || exit 1
node skeleton/I_delivery/I01_build/generators/derived-project/build.mjs || exit 1
KAIWU_OPEN=1 exec node 启动.mjs console
