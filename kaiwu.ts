#!/usr/bin/env node
/** Kaiwu CLI：产品创建入口 + 存量平台样板的兼容开发/验证命令。薄入口。 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKaiwuCore, runCapabilityCommand } from './platform/tools/kaiwu-core.ts';

const repoRoot = path.dirname(fileURLToPath(import.meta.url));
const gateEntry = path.join(repoRoot, 'platform/tools/check-all.ts');
const core = createKaiwuCore();

function usage() {
  console.log([
    'Kaiwu CLI · 独立产品创建与存量平台样板验证',
    '',
    '  【平台诊断（手动，按需）】',
    '  node kaiwu.ts check                     手动诊断：密钥不入库 + 类型检查（两项，秒级；非默认步骤、非合并门禁）',
    '  node kaiwu.ts verify                    同 check（兼容别名）',
    '  node kaiwu.ts check --list              列出诊断项',
    '',
    '  【统一应用】',
    '  node kaiwu.ts app [--workspace <工作区目录>] [--port 4319] [--render-mode ssr|csr|static]  本地启动 Kaiwu 五区统一应用（无账号，模块见 platform/modules）',
    '  node kaiwu.ts export [--workspace <工作区目录>] [--out dist/static] [--layout console|topnav] [--route <routeId>]  构建期导出静态页面（纯标记 + 样式，不挂客户端入口）',
    '  【会话状态体检（只读、不联网、按需）】',
    '  node kaiwu.ts status [--json] [--repo <路径>]',
    '      一次输出：分支与主线关系、脏工作区、未合并分支、登记表基线、最近提交与处置提示',
    '',
    '  【施工档提示（只读、按需；建议不是判定）】',
    '  node kaiwu.ts diff-risk [--range <from..to>] [--json]',
    '      按改动面给出 T0–T3 建议档位与依据；T4 需人工判断；不阻断、不进检查',
    '',
    '  【主题权威检索（只读、按需）】',
    '  node kaiwu.ts control-plane [--task "<任务描述>"] [--json]',
    '      读主题权威登记表：输出基线、命中的唯一权威文档与待裁决项；不是每个任务的前置步骤',
    '',
    '  【工作区与独立项目】',
    '  node kaiwu.ts workspace init [dir] [--name <name>]',
    '  node kaiwu.ts workspace add <projectPath> [--workspace <root>] [--as project|repository]',
    '  node kaiwu.ts workspace remove|relocate|list|status|discover ... [--workspace <root>] [--json]',
    '  node kaiwu.ts project create <name> [--path <dir>] [--workspace <root>] [--template <kind>] [--json]',
    '  node kaiwu.ts project init [dir] [--name <slug>] [--workspace <root>] [--json]',
    '  node kaiwu.ts project copy <source> <name> [--path <dir>] [--workspace <root>] [--json]',
    '  node kaiwu.ts project templates [--json]',
    '  node kaiwu.ts deps install <项目目录>',
    '',
    '  【项目与能力资产】',
    '  node kaiwu.ts product create --id <id> --title "<标题>" --out <独立产品目录> [--git-init]',
    '  node kaiwu.ts create <id> --title "<标题>" --out <目录> [--no-verify]  # 兼容入口：在平台仓库之外生成最小样板',
    '  node kaiwu.ts build <项目>',
    '  node kaiwu.ts test <项目>',
    '  node kaiwu.ts context <项目>',
    '  node kaiwu.ts contract check <项目>',
    '  node kaiwu.ts capability list',
    '  node kaiwu.ts capability status <项目>',
    '  node kaiwu.ts capability diff <项目> [资产]',
    '  node kaiwu.ts capability add <项目> <资产源路径>',
    '  node kaiwu.ts capability upgrade <项目> <资产> [--apply]',
    '  node kaiwu.ts capability uninstall <项目> <资产> [--apply]  # 默认只读预览；--apply 删本地副本',
    '',
    '退出码：0 通过 / 1 检查失败 / 2 参数或范围非法；workspace/project 子命令另用 3 表示冲突（目录已存在、非空、重名等）。不传参数只打印本帮助。',
  ].join('\n'));
}

function flagValue(argv: string[], name: string, fallback?: string): string | undefined {
  const key = name.startsWith('--') ? name : `--${name}`;
  const eq = argv.find((a) => a.startsWith(`${key}=`));
  if (eq) return eq.slice(key.length + 1);
  const index = argv.indexOf(key);
  const next = argv[index + 1];
  return index >= 0 && next && !next.startsWith('--') ? next : fallback;
}

interface CommandResult {
  status: number | null;
  stdout: string | null;
  stderr: string | null;
}

function finish(result: CommandResult, label: string): number | null {
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  console.log(`[kaiwu ${label}] 退出码 ${result.status}`);
  return result.status;
}

/** 调用手动诊断 check-all.ts（按需）；退出码与输出摘要均由该工具提供 */
function runGate(args: string[], label: string): number {
  const r = spawnSync(process.execPath, [gateEntry, ...args], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  console.log(`[kaiwu ${label}] 退出码 ${r.status}`);
  return r.status ?? 1;
}

function main(argv: string[] = process.argv.slice(2)): number | null {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h') {
    usage();
    return 0;
  }
  if (command === 'check' || command === 'verify') {
    return runGate(rest, 'check');
  }
  if (command === 'app') {
    const script = path.join(repoRoot, 'platform/app/dev-entry.ts');
    const result = spawnSync(process.execPath, [script, ...rest], { cwd: process.cwd(), stdio: 'inherit' });
    return result.status ?? 1;
  }
  if (command === 'export') {
    const script = path.join(repoRoot, 'platform/tools/export-static.ts');
    const result = spawnSync(process.execPath, [script, ...rest], { cwd: process.cwd(), stdio: 'inherit' });
    return result.status ?? 1;
  }
  if (command === 'status' || command === 'diff-risk') {
    const script = path.join(repoRoot, command === 'status' ? 'platform/tools/status.ts' : 'platform/tools/diff-risk.ts');
    const result = spawnSync(process.execPath, [script, ...rest], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    return result.status ?? 1;
  }
  if (command === 'control-plane') {
    const script = path.join(repoRoot, 'platform/tools/control-plane.ts');
    const result = spawnSync(process.execPath, [script, ...rest], { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    return result.status ?? 1;
  }
  if (command === 'workspace' || command === 'project') {
    const script = path.join(repoRoot, 'tooling/workspace/manager/cli.ts');
    const result = spawnSync(process.execPath, [script, ...argv], { cwd: process.cwd(), stdio: 'inherit' });
    return result.status ?? 1;
  }
  if (command === 'deps') {
    if (rest[0] !== 'install') throw new Error('用法：node kaiwu.ts deps install <项目目录>');
    const script = path.join(repoRoot, 'platform/tools/deps-install.ts');
    const result = spawnSync(process.execPath, [script, ...rest.slice(1)], { cwd: process.cwd(), stdio: 'inherit' });
    return result.status ?? 1;
  }
  if (command === 'product') {
    if (rest[0] !== 'create') throw new Error('用法：node kaiwu.ts product create --id <id> --title <title> --out <path>');
    const script = path.join(repoRoot, 'platform/tools/create-product.ts');
    const result = spawnSync(process.execPath, [script, ...rest.slice(1)], { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    return finish(result, 'product create');
  }
  if (command === 'create') {
    console.warn('[kaiwu create] 兼容入口：只生成独立目录的最小样板；独立商业产品请使用 kaiwu product create --out <平台仓库之外路径>。');
    const id = rest[0];
    const title = flagValue(rest, '--title', id);
    const root = flagValue(rest, '--out', flagValue(rest, '--root', undefined));
    const created = core.createProject({ id, title, root });
    console.log(`[kaiwu create] 已创建 ${created.dir}（${created.files.length} 个文件）`);
    if (rest.includes('--no-verify')) return 0;
    const checked = core.checkProject(created.dir);
    return finish(checked, 'create/check');
  }
  if (command === 'build') return finish(core.buildProject(rest[0]), 'build');
  if (command === 'test') return finish(core.testProject(rest[0], rest.slice(1)), 'test');
  if (command === 'context') {
    console.log(core.getContext(rest[0]));
    return 0;
  }
  if (command === 'contract') {
    if (rest[0] !== 'check') throw new Error('用法：node kaiwu.ts contract check <项目>');
    const result = core.checkContracts(rest[1]);
    console.log(`[kaiwu contract check] ${result.ok ? '通过' : '失败'}：${result.files?.join('、') || ''}`);
    for (const problem of result.problems) console.log(`  - ${problem}`);
    return result.ok ? 0 : 1;
  }
  if (command === 'capability') return runCapabilityCommand(core, rest);
  throw new Error(`未知命令：${command}；运行 node kaiwu.ts --help`);
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(`[kaiwu] 错误：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
