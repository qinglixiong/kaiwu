#!/usr/bin/env node
/** Kaiwu 最小 CLI：项目创建、检查、上下文、能力资产、契约。薄入口，核心在 platform/tools/kaiwu-core.mjs。 */
import { createKaiwuCore } from './platform/tools/kaiwu-core.mjs';
import { formatDiffReport } from './platform/tools/copy-asset.mjs';

const core = createKaiwuCore();

function usage() {
  console.log([
    'Kaiwu CLI',
    '',
    '  node kaiwu.mjs create <id> --title "<标题>" [--root <目录>] [--no-verify]',
    '  node kaiwu.mjs build <项目>',
    '  node kaiwu.mjs check <项目>',
    '  node kaiwu.mjs test <项目>',
    '  node kaiwu.mjs context <项目>',
    '  node kaiwu.mjs contract check <项目>',
    '  node kaiwu.mjs capability list',
    '  node kaiwu.mjs capability status <项目>',
    '  node kaiwu.mjs capability diff <项目> [资产]',
    '  node kaiwu.mjs capability add <项目> <资产源路径>',
    '  node kaiwu.mjs capability upgrade <项目> <资产> [--apply]',
    '',
    '说明：<项目> 可传 projects/<id>、绝对路径或项目 id；所有命令都不依赖平台运行时。',
  ].join('\n'));
}

function flagValue(argv, name, fallback) {
  const index = argv.indexOf(name);
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
}

function finish(result, label) {
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  console.log(`[kaiwu ${label}] 退出码 ${result.status}`);
  return result.status;
}

function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h') {
    usage();
    return 0;
  }
  if (command === 'create') {
    const id = rest[0];
    const title = flagValue(rest, '--title', id);
    const root = flagValue(rest, '--root', undefined);
    const created = core.createProject({ id, title, root });
    console.log(`[kaiwu create] 已创建 ${created.dir}（${created.files.length} 个文件）`);
    if (rest.includes('--no-verify')) return 0;
    const checked = core.checkProject(created.dir);
    return finish(checked, 'create/check');
  }
  if (command === 'build') return finish(core.buildProject(rest[0]), 'build');
  if (command === 'check') return finish(core.checkProject(rest[0]), 'check');
  if (command === 'test') return finish(core.testProject(rest[0], rest.slice(1)), 'test');
  if (command === 'context') {
    console.log(core.getContext(rest[0]));
    return 0;
  }
  if (command === 'contract') {
    if (rest[0] !== 'check') throw new Error('用法：node kaiwu.mjs contract check <项目>');
    const result = core.checkContracts(rest[1]);
    console.log(`[kaiwu contract check] ${result.ok ? '通过' : '失败'}：${result.files?.join('、') || ''}`);
    for (const problem of result.problems) console.log(`  - ${problem}`);
    return result.ok ? 0 : 1;
  }
  if (command === 'capability') {
    const sub = rest[0];
    if (sub === 'list') {
      const catalog = core.listCapabilities();
      for (const entry of catalog.entries) {
        console.log(`${entry.asset.padEnd(18)} ${String(entry.version).padEnd(8)} ${entry.side.padEnd(9)} ${entry.kind.padEnd(14)} ${entry.summary}`);
      }
      console.log(`共 ${catalog.summary.total} 项；安装副本 ${catalog.summary.installedCopies} 个；问题 ${catalog.summary.issues.length} 条`);
      return catalog.summary.issues.length ? 1 : 0;
    }
    if (sub === 'status') {
      const result = core.capabilityStatus(rest[1]);
      for (const entry of result.entries) console.log(`[${entry.status}] ${entry.asset} version=${entry.version} source=${entry.source}`);
      for (const violation of result.violations) console.log(`[违规] ${violation.path}：${violation.reason}`);
      return result.violations.length ? 1 : 0;
    }
    if (sub === 'diff') {
      const reports = core.diffCapability(rest[1], rest[2]);
      console.log(formatDiffReport(reports));
      return reports.some((r) => r.error) ? 1 : 0;
    }
    if (sub === 'add') {
      const result = core.addCapability(rest[1], rest[2]);
      console.log(`[kaiwu capability add] ${result.provenance.source} → ${result.target}（version=${result.provenance.version}）`);
      return 0;
    }
    if (sub === 'upgrade') {
      const result = core.upgradeCapability(rest[1], rest[2], { apply: rest.includes('--apply') });
      console.log(formatDiffReport([{ asset: result.asset, source: result.source, version: result.provenance?.version, diff: result.diff }]));
      console.log(result.applied ? `[kaiwu capability upgrade] 已同步 assets/${result.asset}` : '[kaiwu capability upgrade] 仅差异审查，确认后追加 --apply');
      return 0;
    }
    throw new Error('未知 capability 子命令；运行 node kaiwu.mjs --help');
  }
  throw new Error(`未知命令：${command}；运行 node kaiwu.mjs --help`);
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(`[kaiwu] 错误：${error.message}`);
  process.exitCode = 1;
}