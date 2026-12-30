#!/usr/bin/env node
/**
 * 开发态统一应用入口：先装配平台适配器（仓库 templates/ 与公开契约），再运行统一应用 CLI。
 * 发布包不使用本文件，由包内 bin 装配 bundled adapter 后直接调用 runAppCli。
 */
import { installPlatformPorts } from '../../tooling/workspace/manager/adapters/platform.ts';
import { runAppCli } from './hosts/node-http/server.ts';

installPlatformPorts();
process.exitCode = await runAppCli(process.argv.slice(2));
