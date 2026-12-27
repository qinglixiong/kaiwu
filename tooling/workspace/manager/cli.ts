#!/usr/bin/env node
/**
 * 平台开发入口：装配平台适配器（仓库 templates/ + 公开 project-model 源码）后运行 CLI core。
 * 发布包不使用本文件，由包内 bin 装配 bundled adapter。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installPlatformPorts } from './adapters/platform.ts';
import { runManagerCli } from './cli-core.ts';

export * from './cli-core.ts';

installPlatformPorts();

const invokedDirectly = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  process.exitCode = await runManagerCli(process.argv.slice(2));
}
