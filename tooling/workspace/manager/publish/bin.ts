#!/usr/bin/env node
/**
 * 发布包入口：只负责装配 bundled 适配器并运行同一份 CLI core。
 * 资源根由本文件位置确定（包内 `resources/`）；不读 cwd、不猜仓库根、不读环境变量。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installBundledPorts } from './adapters/bundled.ts';
import { runManagerCli } from '../cli-core.ts';

const RESOURCE_MANIFEST = path.join('resources', 'manifest.json');

/** 本文件位于发布产物 `lib/tooling/workspace/manager/publish/`，包根固定为上溯五级（构建布局约束）。 */
function resolvePackageRoot(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
}

/** 装机自检：包内资源清单缺失时立即失败，而不是等到生成项目时才报找不到模板。 */
function resolveBundledResources(packageRoot: string): string {
  const manifestPath = path.join(packageRoot, RESOURCE_MANIFEST);
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`CLI 包资源清单缺失：${manifestPath}（安装不完整，请重新安装）`);
  }
  return path.join(packageRoot, 'resources');
}

installBundledPorts(resolveBundledResources(resolvePackageRoot()));

// bin 入口经 npm bin shim（符号链接）调用时 argv[1] 不等于本文件真实路径，因此无条件执行。
process.exitCode = await runManagerCli(process.argv.slice(2));
