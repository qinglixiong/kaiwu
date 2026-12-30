#!/usr/bin/env node
/**
 * 发布包入口：workspace/project 走 manager core，capability 走 tooling core，二者与仓库内开发入口是同一份实现。
 * 资源根由本文件位置确定（包内 `resources/`）；不读 cwd、不猜仓库根、不读环境变量。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installBundledPorts } from './adapters/bundled.ts';
import { runManagerCli } from '../cli-core.ts';
import { createKaiwuCore, runCapabilityCommand } from '../../../../platform/tools/kaiwu-core.ts';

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

function packageVersion(packageRoot: string): string {
  const pkg = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')) as { version?: string };
  return pkg.version ?? 'unknown';
}

const packageRoot = resolvePackageRoot();
const resourcesRoot = resolveBundledResources(packageRoot);
installBundledPorts(resourcesRoot);

const argv = process.argv.slice(2);
const [command] = argv;

if (command === '--version' || command === '-v') {
  process.stdout.write(`${packageVersion(packageRoot)}\n`);
  process.exitCode = 0;
} else if (command === 'app') {
  // 统一应用（五区 Shell + Studio + 五个业务模块）随 CLI 一体分发：前端资产、模板与治理清单全部取自包内 resources/。
  const { runAppCli } = await import('../../../../platform/app/hosts/node-http/server.ts');
  process.exitCode = await runAppCli(argv.slice(1), { resourcesRoot });
} else if (command === 'capability') {
  // capability 需要平台来源资产：来源根就是包内 resources/（镜像仓库相对路径）。
  try {
    const core = createKaiwuCore({ repoRoot: resourcesRoot });
    process.exitCode = runCapabilityCommand(core, argv.slice(1));
  } catch (error) {
    process.stderr.write(`[kaiwu capability] ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
} else {
  // bin 入口经 npm bin shim（符号链接）调用时 argv[1] 不等于本文件真实路径，因此无条件执行。
  process.exitCode = await runManagerCli(argv);
}
