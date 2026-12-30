#!/usr/bin/env node
/**
 * 平台资产拷源码分发器命令行入口（资产语义在 ./copy-asset/core.ts，输出与参数在 ./copy-asset/cli.ts）。
 *
 * 用法：
 *   node platform/tools/copy-asset.ts <资产源路径> --project <项目根> [--as <资产名>]
 *   node platform/tools/copy-asset.ts --check <项目根> | --verify <项目根> | --self-test
 */
import { runCli } from './copy-asset/cli.ts';

runCli();
