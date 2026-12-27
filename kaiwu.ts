#!/usr/bin/env node
/** Kaiwu CLI：产品创建入口 + 存量平台样板的兼容开发/验证命令。薄入口。 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKaiwuCore } from './platform/tools/kaiwu-core.ts';
import { formatDiffReport } from './platform/tools/copy-asset.ts';

const repoRoot = path.dirname(fileURLToPath(import.meta.url));
const gateEntry = path.join(repoRoot, 'platform/tools/check-all.ts');
const core = createKaiwuCore();

function usage() {
  console.log([
    'Kaiwu CLI · 独立产品创建与存量平台样板验证',
    '',
    '  【L0/L1 日常开发】',
    '  node kaiwu.ts check                     L1 局部：核心不变量 + 按变更范围命中的检查（默认）',
    '  node kaiwu.ts check --fast              L0 快子集：秒级结构/依赖/密钥/资产凭证',
    '  node kaiwu.ts check --project <id|路径> 只检查已登记独立项目（不检查其他项目）',
    '  node kaiwu.ts check --scope <范围>      存量兼容范围（层码 scope 正在退役）',
    '  node kaiwu.ts check --files a,b        以显式变更清单计算影响范围（CI/验收用）',
    '  node kaiwu.ts check <id>                项目自有 check.ts（等价 check --project <id>）',
    '',
    '  【L2 集成 / L3 全量】',
    '  node kaiwu.ts verify --integration      L2 集成：受影响层＋反向依赖消费者＋契约/安全',
    '  node kaiwu.ts verify --integration --async  异步投递，不阻塞开发（--drain 消费）',
    '  node kaiwu.ts verify --full             L3 全量：显式执行全部登记门禁（阶段性验收）',
    '',
    '  【统一应用】',
    '  node kaiwu.ts app [--workspace <工作区目录>] [--port 4319]  本地启动 Kaiwu 五区统一应用（无账号，模块见 platform/modules）',
    '  【AI 开发控制面（第一入口）】',
    '  node kaiwu.ts control-plane [--task "<任务描述>"] [--json]',
    '      读主题权威登记表：输出基线、命中的唯一权威文档、冲突待裁决项与必读顺序',
    '',
    '  【平台内嵌 Studio】',
    '  node kaiwu.ts studio [--workspace <工作区目录>] [--port 4317]  本地启动可视化工作区（无账号）',
    '',
    '  【工作区与独立项目】',
    '  node kaiwu.ts workspace init [dir] [--name <name>]',
    '  node kaiwu.ts workspace add <projectPath> [--workspace <root>] [--as project|repository]',
    '  node kaiwu.ts workspace remove|relocate|list|status|discover ... [--workspace <root>] [--json]',
    '  node kaiwu.ts project create <name> [--path <dir>] [--workspace <root>] [--template <kind>] [--json]',
    '  node kaiwu.ts project init [dir] [--name <slug>] [--workspace <root>] [--json]',
    '  node kaiwu.ts project copy <source> <name> [--path <dir>] [--workspace <root>] [--json]',
    '  node kaiwu.ts project templates [--json]',
    '',
    '  【并行会话身份与隔离 worktree】',
    '  node kaiwu.ts worktree new --type <feat|fix|docs|...> --topic <slug> [--base origin/main] [--dir <路径>]',
    '      --client <软件> --client-version <版本可选> --model <模型> --session <会话标签可选>',
    '      从当前身份生成规范分支与独立 worktree，并把会话清单写入该 worktree 的 gitdir',
    '  node kaiwu.ts session init [--type <t> --topic <slug>] [--client ... --model ... --session ...]  # 为当前 worktree 登记/修正规范分支名',
    '  node kaiwu.ts session show       打印当前 worktree 的执行会话身份行',
    '  node kaiwu.ts session check      校验分支名与基线后提交的 Agent-* trailer（check-all 已包含）',
    '',
    '  【任务认领（分支即认领，git 即事实）】',
    '  node kaiwu.ts task board [--json] [--free]      查看任务认领板（已认领/未认领）',
    '  node kaiwu.ts task claim <T#> [--type feat] [--topic <slug>] --client <软件> --model <模型> [--session <标签>]',
    '      校验未认领 → 建规范分支 feat/t<N>-<slug> + 独立 worktree + 推送（其他会话立即可见）',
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

/** 统一调用当前门禁链，退出码与输出摘要均由 platform/tools/check-all.ts 提供 */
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
  if (command === 'check') {
    const project = flagValue(rest, 'project');
    const scope = flagValue(rest, 'scope');
    if (rest.includes('--fast')) return runGate(['--fast'], 'check:L0');
    if (rest.includes('--files')) return runGate(['--files', flagValue(rest, 'files') ?? ''], 'check:explicit');
    if (project) return runGate(['--project', project], `check:project=${project}`);
    if (scope) return runGate(['--scope', scope], `check:scope=${scope}`);
    if (rest[0] && !rest[0].startsWith('--')) {
      const id = rest[0];
      return runGate(['--project', id], `check:project=${id}`);
    }
    return runGate([], 'check:L1');
  }
  if (command === 'verify') {
    if (rest.includes('--full') || rest.includes('--verify-full')) return runGate(['--full', ...rest.filter((a) => a !== '--full' && a !== '--verify-full')], 'verify:L3');
    if (rest.includes('--integration')) return runGate(['--integration', ...rest.filter((a) => a !== '--integration')], 'verify:L2');
    console.error('[kaiwu verify] 用法：node kaiwu.ts verify --integration [--async] | --full');
    return 2;
  }
  if (command === 'app') {
    const script = path.join(repoRoot, 'platform/app/server.ts');
    const result = spawnSync(process.execPath, [script, ...rest], { cwd: process.cwd(), stdio: 'inherit' });
    return result.status ?? 1;
  }
  if (command === 'control-plane') {
    const script = path.join(repoRoot, 'platform/tools/control-plane.ts');
    const result = spawnSync(process.execPath, [script, ...rest], { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    return result.status ?? 1;
  }
  if (command === 'studio') {
    const script = path.join(repoRoot, 'platform/studio/server.ts');
    const result = spawnSync(process.execPath, [script, ...rest], { cwd: process.cwd(), stdio: 'inherit' });
    return result.status ?? 1;
  }
  if (command === 'workspace' || command === 'project') {
    const script = path.join(repoRoot, 'tooling/workspace/manager/cli.ts');
    const result = spawnSync(process.execPath, [script, ...argv], { cwd: process.cwd(), stdio: 'inherit' });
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
  if (command === 'task') {
    const script = path.join(repoRoot, 'platform/tools/task-board.ts');
    const result = spawnSync(process.execPath, [script, ...rest], { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    if (rest.includes('--json')) {
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
      return result.status ?? 1;
    }
    return finish(result, 'task');
  }
  if (command === 'session') {
    const script = path.join(repoRoot, 'platform/tools/agent-session.ts');
    const result = spawnSync(process.execPath, [script, ...rest], { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    return finish(result, 'session');
  }
  if (command === 'worktree') {
    if (rest[0] !== 'new') throw new Error('用法：node kaiwu.ts worktree new --type <t> --topic <slug> [--base origin/main] [--dir <path>] [--client .. --model ..]');
    const script = path.join(repoRoot, 'platform/tools/agent-session.ts');
    const result = spawnSync(process.execPath, [script, 'worktree-new', ...rest.slice(1)], { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    return finish(result, 'worktree new');
  }
  if (command === 'capability') {
    const sub = rest[0];
    if (sub === 'list') {
      const catalog = core.listCapabilities();
      if (rest.includes('--json')) {
        console.log(JSON.stringify(catalog, null, 2));
        return catalog.summary.issues.length ? 1 : 0;
      }
      for (const entry of catalog.entries) {
        console.log(`${entry.asset.padEnd(18)} ${String(entry.version).padEnd(8)} ${String(entry.side ?? '').padEnd(9)} ${String(entry.kind ?? '').padEnd(14)} ${entry.summary}`);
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
    if (sub === 'uninstall') {
      const preview = core.uninstallCapability(rest[1], rest[2], { apply: false });
      const r = rest.includes('--apply') && !preview.blocked
        ? core.uninstallCapability(rest[1], rest[2], { apply: true, expectedScanDigest: preview.scanDigest })
        : preview;
      console.log(`[kaiwu capability uninstall] ${r.asset} version=${r.version} source=${r.source} sha256=${r.sha256}`);
      if (r.blocked) console.error(`  拒绝卸载：${r.reason}；引用：${r.references.map((x) => `${x.file}:${x.line}`).join('、')}；unknown：${r.unknowns.length}`);
      else if (r.applied) console.log(`  已删除 assets/${r.asset}；剩余副本门禁违规 ${r.remainingViolations!.length} 条`);
      else console.log(`  ${r.reason}；文件数 ${r.files}，扫描 ${r.scannedFiles.length} 文件，消费侧引用 ${r.references.length} 处`);
      return r.blocked ? 1 : 0;
    }
    throw new Error('未知 capability 子命令；运行 node kaiwu.ts --help');
  }
  throw new Error(`未知命令：${command}；运行 node kaiwu.ts --help`);
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(`[kaiwu] 错误：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
