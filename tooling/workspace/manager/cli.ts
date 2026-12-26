#!/usr/bin/env node
/**
 * Kaiwu Workspace & Project Manager CLI.
 * One non-interactive interface for humans and AI agents; `--json` is the stable machine contract.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ManagerError, errorMessage, usageError } from './errors.ts';
import { discoverProjects } from './discovery.ts';
import {
  copyManagedProject,
  createManagedProject,
  initManagedProject,
  templateCatalog,
} from './project.ts';
import {
  getWorkspaceStatus,
  initializeWorkspace,
  listWorkspaceMembers,
  relocateWorkspaceMember,
  removeWorkspaceMember,
  resolveWorkspaceRoot,
  upsertWorkspaceMember,
} from './workspace.ts';

const RESULT_SCHEMA = 'kaiwu.cli-result/1';

export interface CliIo {
  readonly cwd?: string;
  readonly stdout?: (text: string) => void;
  readonly stderr?: (text: string) => void;
}

export interface CliEnvelope<T = unknown> {
  readonly schema: typeof RESULT_SCHEMA;
  readonly ok: boolean;
  readonly command: string;
  readonly exitCode: number;
  readonly changed: boolean;
  readonly dryRun: boolean;
  readonly data?: T;
  readonly error?: { readonly code: string; readonly message: string; readonly details?: Record<string, unknown> };
  readonly diagnostics: readonly unknown[];
}

interface GlobalOptions {
  readonly json: boolean;
  readonly dryRun: boolean;
  readonly help: boolean;
  readonly workspace?: string;
}

interface ParsedGlobals {
  readonly globals: GlobalOptions;
  readonly rest: string[];
}

function parseGlobals(argv: readonly string[]): ParsedGlobals {
  let json = false;
  let dryRun = false;
  let help = false;
  let workspace: string | undefined;
  const rest: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] as string;
    if (arg === '--json') json = true;
    else if (arg === '--dry-run') dryRun = true;
    else if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--workspace') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) throw usageError('--workspace 缺少路径值');
      workspace = value;
      index += 1;
    } else if (arg.startsWith('--workspace=')) {
      const value = arg.slice('--workspace='.length);
      if (!value) throw usageError('--workspace 缺少路径值');
      workspace = value;
    } else {
      rest.push(arg);
    }
  }
  return { globals: { json, dryRun, help, ...(workspace === undefined ? {} : { workspace }) }, rest };
}

interface FlagSpec {
  readonly key: string;
  readonly kind: 'boolean' | 'value';
}

function parseCommandArgs(
  command: string,
  args: readonly string[],
  specs: Readonly<Record<string, FlagSpec>>,
): { values: Record<string, string | boolean | undefined>; positionals: string[] } {
  const values: Record<string, string | boolean | undefined> = {};
  const positionals: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] as string;
    if (!arg.startsWith('--')) {
      positionals.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);
    const spec = specs[name];
    if (spec === undefined) throw usageError(`${command} 不支持参数：${name}`);
    if (values[spec.key] !== undefined) throw usageError(`${command} 参数重复：${name}`);
    if (spec.kind === 'boolean') {
      if (inline !== undefined) throw usageError(`${command} 参数 ${name} 不接受值`);
      values[spec.key] = true;
    } else {
      const value = inline ?? args[index + 1];
      if (value === undefined || value === '' || (inline === undefined && value.startsWith('--'))) {
        throw usageError(`${command} 参数 ${name} 缺少值`);
      }
      values[spec.key] = value;
      if (inline === undefined) index += 1;
    }
  }
  return { values, positionals };
}

function stringFlag(values: Record<string, string | boolean | undefined>, key: string): string | undefined {
  const value = values[key];
  return typeof value === 'string' ? value : undefined;
}

function boolFlag(values: Record<string, string | boolean | undefined>, key: string): boolean {
  return values[key] === true;
}

function usage(): string {
  return [
    'Kaiwu 工作区与独立项目管理 CLI',
    '',
    '用法：node tooling/workspace/manager/cli.ts <command> [args] [--json] [--dry-run] [--workspace <path>]',
    '',
    '工作区：',
    '  workspace init [dir] [--name <name>]              初始化空工作区（默认当前目录），创建 .kaiwu/ 与 projects/',
    '  workspace add <projectPath> [--id <memberId>] [--as project|repository]',
    '                                                   把已有项目或仓库纳入工作区；工作区内进共享 Manifest，工作区外进本地登记',
    '  workspace remove <memberId>                      仅移除工作区登记，不删除磁盘项目',
    '  workspace relocate <memberId> <newPath>          项目移动/重命名后恢复识别（projectId 必须保持不变）',
    '  workspace list                                   列出工作区成员（共享 + 本地外部成员）',
    '  workspace status                                 校验成员路径、Manifest、projectId 与 Git 独立边界',
    '  workspace discover [root] [--depth <n>] [--follow-symlinks]',
    '                                                   只读扫描项目候选，不自动登记',
    '',
    '项目：',
    '  project create <name> [--path <dir>] [--title <标题>] [--template <kind>] [--no-git] [--allow-nested-git]',
    '                                                   创建独立项目；未给 --path 时默认落在当前目录（或工作区 projects/ 下）',
    '  project init [dir] [--name <slug>] [--title <标题>] [--template <kind>] [--no-git] [--allow-nested-git]',
    '                                                   在已有空目录（或仅含 .git 的目录）就地初始化项目',
    '  project copy <source> <name> [--path <dir>] [--title <标题>] [--no-git] [--allow-nested-git]',
    '                                                   复制已有项目为独立项目：新 projectId、新 Git 历史、不复制 .git/依赖/秘密',
    '  project templates                                列出可用模板',
    '',
    '全局选项：',
    '  --json             输出唯一机器可读结果对象（kaiwu.cli-result/1）到 stdout',
    '  --dry-run          只输出计划，不写文件',
    '  --workspace <path> 指定工作区根；add/remove/relocate/list/status 必须能解析到工作区',
    '  --help, -h         显示本帮助',
    '',
    '退出码：0 成功（含幂等无变化）/ 1 操作失败 / 2 参数错误 / 3 冲突（目录已存在、非空、重名等）',
    '--workspace 用于 project create/init/copy 时表示“同时登记到该工作区”，并写入 workspaceRef 提示。',
  ].join('\n');
}

function humanCreate(command: string, data: Record<string, unknown>): string {
  const dryRun = data.dryRun === true;
  const lines: string[] = [];
  lines.push(dryRun ? `[${command}] 预览（未写入）` : `[${command}] 已创建独立项目`);
  lines.push(`  名称：${String(data.name)}（${String(data.title)}）`);
  lines.push(`  projectId：${String(data.projectId)}`);
  lines.push(`  目录：${String(data.rootPath)}`);
  lines.push(`  模板：${String(data.templateId)}@${String(data.templateVersion)}`);
  lines.push(`  文件：${(data.files as unknown[] | undefined)?.length ?? 0}`);
  if (data.gitInitialized === true) lines.push('  Git：已初始化独立仓库（main），未配置远端、未提交');
  else if (!dryRun) lines.push('  Git：未初始化');
  const workspace = data.workspace as { memberId?: string; scope?: string; workspaceRoot?: string } | undefined;
  if (workspace) lines.push(`  工作区：${workspace.workspaceRoot} · 成员 ${workspace.memberId}（${workspace.scope === 'workspace' ? '工作区内' : '工作区外'}）`);
  if (Array.isArray(data.files) && dryRun) {
    for (const file of data.files) lines.push(`    + ${String(file)}`);
  }
  return lines.join('\n');
}

function humanRender(command: string, data: unknown): string {
  if (command === 'workspace.list') {
    const value = data as { name: string; workspaceId: string; rootPath: string; members: Array<Record<string, unknown>> };
    const lines = [`工作区：${value.name}（${value.workspaceId}）`, `根目录：${value.rootPath}`, `成员（${value.members.length}）：`];
    for (const member of value.members) {
      const scope = member.scope === 'workspace' ? '共享' : '外部';
      const missing = member.exists === true ? '' : ' [缺失]';
      lines.push(`  - ${String(member.memberId)} [${scope}/${String(member.kind)}] ${String(member.path)}${missing}`);
    }
    return lines.join('\n');
  }
  if (command === 'workspace.status') {
    const value = data as { ok: boolean; name: string; workspaceId: string; rootPath: string; members: Array<Record<string, unknown>>; diagnostics: Array<Record<string, unknown>> };
    const lines = [`工作区：${value.name}（${value.workspaceId}）`, `根目录：${value.rootPath}`, `状态：${value.ok ? '通过' : '存在错误'}`, `成员（${value.members.length}）：`];
    for (const member of value.members) {
      const scope = member.scope === 'workspace' ? '共享' : '外部';
      const diagnostics = (member.diagnostics as Array<{ severity: string; code: string }> | undefined) ?? [];
      const worst = diagnostics.some((item) => item.severity === 'error') ? '错误' : diagnostics.length ? '警告' : '正常';
      lines.push(`  - ${String(member.memberId)} [${scope}/${String(member.kind)}] git=${String(member.git)} ${worst} ${String(member.absolutePath)}`);
      for (const item of diagnostics) lines.push(`      ${item.severity.toUpperCase()} ${item.code}`);
    }
    return lines.join('\n');
  }
  if (command === 'workspace.discover') {
    const value = data as { rootPath: string; projects: Array<Record<string, unknown>>; invalid: Array<Record<string, unknown>>; truncated: boolean; skippedSymlinks: number };
    const lines = [`扫描根：${value.rootPath}`, `发现项目（${value.projects.length}）：`];
    for (const project of value.projects) lines.push(`  - ${String(project.relativePath)}  ${String(project.name)} [${String(project.kind)}] ${String(project.projectId)}`);
    if (value.invalid.length) {
      lines.push(`无效候选（${value.invalid.length}）：`);
      for (const candidate of value.invalid) lines.push(`  - ${String(candidate.relativePath)}`);
    }
    if (value.truncated) lines.push('注意：达到扫描预算，结果已截断');
    lines.push(`跳过符号链接：${value.skippedSymlinks}`);
    return lines.join('\n');
  }
  if (command === 'project.templates') {
    const value = data as { templates: Array<{ kind: string; templateId: string; templateVersion: string; projectKind: string }> };
    return value.templates.map((item) => `${item.kind.padEnd(20)} ${item.templateId}@${item.templateVersion} → kaiwu.project kind=${item.projectKind}`).join('\n');
  }
  if (command === 'workspace.add' || command === 'workspace.remove' || command === 'workspace.relocate' || command === 'workspace.init') {
    return JSON.stringify(data, null, 2);
  }
  return humanCreate(command, data as Record<string, unknown>);
}

function changedOf(command: string, data: unknown): boolean {
  if (typeof data !== 'object' || data === null) return false;
  const record = data as Record<string, unknown>;
  if (typeof record.changed === 'boolean') return record.changed;
  if (typeof record.removed === 'boolean') return record.removed;
  if (typeof record.dryRun === 'boolean' && record.dryRun) return false;
  return command === 'project.create' || command === 'project.init' || command === 'project.copy' || command === 'workspace.init';
}

async function dispatch(command: string, args: readonly string[], globals: GlobalOptions, cwd: string): Promise<{ data: unknown; exitCode: number }> {
  if (command === 'workspace.init') {
    const parsed = parseCommandArgs(command, args, { '--name': { key: 'name', kind: 'value' } });
    if (parsed.positionals.length > 1) throw usageError('workspace init 最多接受一个目录参数');
    const result = await initializeWorkspace({
      ...(parsed.positionals[0] === undefined ? {} : { dir: parsed.positionals[0] }),
      ...(stringFlag(parsed.values, 'name') === undefined ? {} : { name: stringFlag(parsed.values, 'name') as string }),
      cwd,
      dryRun: globals.dryRun,
    });
    return { data: result, exitCode: 0 };
  }
  if (command === 'workspace.add') {
    const parsed = parseCommandArgs(command, args, {
      '--id': { key: 'id', kind: 'value' },
      '--relocate': { key: 'relocate', kind: 'boolean' },
      '--as': { key: 'as', kind: 'value' },
      '--description': { key: 'description', kind: 'value' },
    });
    if (parsed.positionals.length !== 1) throw usageError('workspace add 需要且只接受一个 <projectPath>');
    const as = stringFlag(parsed.values, 'as');
    if (as !== undefined && as !== 'project' && as !== 'repository') throw usageError('--as 只能是 project 或 repository');
    const workspaceRoot = resolveWorkspaceRoot(globals.workspace, cwd);
    const result = await upsertWorkspaceMember({
      workspaceRoot,
      projectPath: path.resolve(cwd, parsed.positionals[0] as string),
      ...(stringFlag(parsed.values, 'id') === undefined ? {} : { memberId: stringFlag(parsed.values, 'id') as string }),
      relocate: boolFlag(parsed.values, 'relocate'),
      ...(as === undefined ? {} : { as }),
      ...(stringFlag(parsed.values, 'description') === undefined ? {} : { description: stringFlag(parsed.values, 'description') as string }),
    });
    return { data: result, exitCode: 0 };
  }
  if (command === 'workspace.remove') {
    const parsed = parseCommandArgs(command, args, {});
    if (parsed.positionals.length !== 1) throw usageError('workspace remove 需要且只接受一个 <memberId>');
    const workspaceRoot = resolveWorkspaceRoot(globals.workspace, cwd);
    const result = await removeWorkspaceMember({ workspaceRoot, memberId: parsed.positionals[0] as string });
    return { data: result, exitCode: 0 };
  }
  if (command === 'workspace.relocate') {
    const parsed = parseCommandArgs(command, args, {});
    if (parsed.positionals.length !== 2) throw usageError('workspace relocate 需要 <memberId> <newPath>');
    const workspaceRoot = resolveWorkspaceRoot(globals.workspace, cwd);
    const result = await relocateWorkspaceMember({
      workspaceRoot,
      memberId: parsed.positionals[0] as string,
      newPath: path.resolve(cwd, parsed.positionals[1] as string),
    });
    return { data: result, exitCode: 0 };
  }
  if (command === 'workspace.list') {
    const parsed = parseCommandArgs(command, args, {});
    if (parsed.positionals.length !== 0) throw usageError('workspace list 不接受位置参数');
    const workspaceRoot = resolveWorkspaceRoot(globals.workspace, cwd);
    return { data: await listWorkspaceMembers(workspaceRoot), exitCode: 0 };
  }
  if (command === 'workspace.status') {
    const parsed = parseCommandArgs(command, args, {});
    if (parsed.positionals.length !== 0) throw usageError('workspace status 不接受位置参数');
    const workspaceRoot = resolveWorkspaceRoot(globals.workspace, cwd);
    const status = await getWorkspaceStatus(workspaceRoot);
    return { data: status, exitCode: status.ok ? 0 : 1 };
  }
  if (command === 'workspace.discover') {
    const parsed = parseCommandArgs(command, args, {
      '--depth': { key: 'depth', kind: 'value' },
      '--follow-symlinks': { key: 'follow', kind: 'boolean' },
    });
    if (parsed.positionals.length > 1) throw usageError('workspace discover 最多接受一个根目录参数');
    const depthText = stringFlag(parsed.values, 'depth');
    let maxDepth: number | undefined;
    if (depthText !== undefined) {
      const parsedDepth = Number(depthText);
      if (!Number.isInteger(parsedDepth) || parsedDepth < 0 || parsedDepth > 64) throw usageError('--depth 必须是 0–64 的整数');
      maxDepth = parsedDepth;
    }
    const result = await discoverProjects(parsed.positionals[0] === undefined ? cwd : path.resolve(cwd, parsed.positionals[0]), {
      ...(maxDepth === undefined ? {} : { maxDepth }),
      followSymlinks: boolFlag(parsed.values, 'follow'),
    });
    return { data: result, exitCode: 0 };
  }
  if (command === 'project.create') {
    const parsed = parseCommandArgs(command, args, {
      '--path': { key: 'path', kind: 'value' },
      '--title': { key: 'title', kind: 'value' },
      '--template': { key: 'template', kind: 'value' },
      '--no-git': { key: 'noGit', kind: 'boolean' },
      '--allow-nested-git': { key: 'allowNestedGit', kind: 'boolean' },
    });
    if (parsed.positionals.length !== 1) throw usageError('project create 需要且只接受一个 <name>');
    const result = await createManagedProject({
      name: parsed.positionals[0] as string,
      cwd,
      ...(stringFlag(parsed.values, 'path') === undefined ? {} : { path: stringFlag(parsed.values, 'path') as string }),
      ...(stringFlag(parsed.values, 'title') === undefined ? {} : { title: stringFlag(parsed.values, 'title') as string }),
      ...(stringFlag(parsed.values, 'template') === undefined ? {} : { template: stringFlag(parsed.values, 'template') as string }),
      ...(globals.workspace === undefined ? {} : { workspace: globals.workspace }),
      git: !boolFlag(parsed.values, 'noGit'),
      dryRun: globals.dryRun,
      allowNestedGit: boolFlag(parsed.values, 'allowNestedGit'),
    });
    return { data: result, exitCode: 0 };
  }
  if (command === 'project.init') {
    const parsed = parseCommandArgs(command, args, {
      '--name': { key: 'name', kind: 'value' },
      '--title': { key: 'title', kind: 'value' },
      '--template': { key: 'template', kind: 'value' },
      '--no-git': { key: 'noGit', kind: 'boolean' },
      '--allow-nested-git': { key: 'allowNestedGit', kind: 'boolean' },
    });
    if (parsed.positionals.length > 1) throw usageError('project init 最多接受一个目录参数');
    const result = await initManagedProject({
      cwd,
      ...(parsed.positionals[0] === undefined ? {} : { dir: parsed.positionals[0] as string }),
      ...(stringFlag(parsed.values, 'name') === undefined ? {} : { name: stringFlag(parsed.values, 'name') as string }),
      ...(stringFlag(parsed.values, 'title') === undefined ? {} : { title: stringFlag(parsed.values, 'title') as string }),
      ...(stringFlag(parsed.values, 'template') === undefined ? {} : { template: stringFlag(parsed.values, 'template') as string }),
      ...(globals.workspace === undefined ? {} : { workspace: globals.workspace }),
      git: !boolFlag(parsed.values, 'noGit'),
      dryRun: globals.dryRun,
      allowNestedGit: boolFlag(parsed.values, 'allowNestedGit'),
    });
    return { data: result, exitCode: 0 };
  }
  if (command === 'project.copy') {
    const parsed = parseCommandArgs(command, args, {
      '--path': { key: 'path', kind: 'value' },
      '--title': { key: 'title', kind: 'value' },
      '--no-git': { key: 'noGit', kind: 'boolean' },
      '--allow-nested-git': { key: 'allowNestedGit', kind: 'boolean' },
    });
    if (parsed.positionals.length !== 2) throw usageError('project copy 需要 <source> <name>');
    const result = await copyManagedProject({
      source: parsed.positionals[0] as string,
      name: parsed.positionals[1] as string,
      cwd,
      ...(stringFlag(parsed.values, 'path') === undefined ? {} : { path: stringFlag(parsed.values, 'path') as string }),
      ...(stringFlag(parsed.values, 'title') === undefined ? {} : { title: stringFlag(parsed.values, 'title') as string }),
      ...(globals.workspace === undefined ? {} : { workspace: globals.workspace }),
      git: !boolFlag(parsed.values, 'noGit'),
      dryRun: globals.dryRun,
      allowNestedGit: boolFlag(parsed.values, 'allowNestedGit'),
    });
    return { data: result, exitCode: 0 };
  }
  if (command === 'project.templates') {
    const parsed = parseCommandArgs(command, args, {});
    if (parsed.positionals.length !== 0) throw usageError('project templates 不接受位置参数');
    return { data: { templates: templateCatalog() }, exitCode: 0 };
  }
  throw usageError(`未知命令：${command.replace('.', ' ')}；运行 --help 查看用法`);
}

function mapUnexpectedError(error: unknown): ManagerError {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? (error as { code?: unknown }).code
    : undefined;
  if (typeof code === 'string' && ['EACCES', 'EPERM', 'EROFS', 'ENOSPC', 'ENOTDIR', 'EISDIR'].includes(code)) {
    return new ManagerError('FILE_WRITE_FAILED', errorMessage(error), 1, { errno: code });
  }
  return new ManagerError('INTERNAL_ERROR', errorMessage(error), 1);
}

export async function runManagerCli(argv: readonly string[], io: CliIo = {}): Promise<number> {
  const writeOut = io.stdout ?? ((text: string) => process.stdout.write(text + '\n'));
  const writeErr = io.stderr ?? ((text: string) => process.stderr.write(text + '\n'));
  const cwd = io.cwd ?? process.cwd();
  let globals: GlobalOptions = { json: false, dryRun: false, help: false };
  let command = 'kaiwu';
  let exitCode = 0;

  try {
    const parsed = parseGlobals(argv);
    globals = parsed.globals;
    if (globals.help || parsed.rest.length === 0) {
      writeOut(usage());
      return 0;
    }
    const [group, sub, ...rest] = parsed.rest;
    if (group !== 'workspace' && group !== 'project') {
      throw usageError(`未知命令组：${group ?? ''}；运行 --help 查看用法`);
    }
    if (sub === undefined || sub.startsWith('--')) throw usageError(`${group} 缺少子命令；运行 --help 查看用法`);
    command = `${group}.${sub}`;
    const outcome = await dispatch(command, rest, globals, cwd);
    exitCode = outcome.exitCode;
    if (globals.json) {
      const envelope: CliEnvelope = {
        schema: RESULT_SCHEMA,
        ok: exitCode === 0,
        command,
        exitCode,
        changed: changedOf(command, outcome.data),
        dryRun: globals.dryRun,
        data: outcome.data,
        diagnostics: [],
      };
      writeOut(JSON.stringify(envelope, null, 2));
    } else {
      writeOut(humanRender(command, outcome.data));
      if (exitCode !== 0) writeErr(`[${command}] 存在错误诊断，退出码 ${exitCode}`);
    }
    return exitCode;
  } catch (error) {
    const managerError = error instanceof ManagerError ? error : mapUnexpectedError(error);
    exitCode = managerError.exitCode;
    if (globals.json) {
      const envelope: CliEnvelope = {
        schema: RESULT_SCHEMA,
        ok: false,
        command,
        exitCode,
        changed: false,
        dryRun: globals.dryRun,
        error: {
          code: managerError.code,
          message: managerError.message,
          ...(managerError.details === undefined ? {} : { details: managerError.details }),
        },
        diagnostics: [],
      };
      writeOut(JSON.stringify(envelope, null, 2));
    } else {
      writeErr(`[${command}] 错误 ${managerError.code}：${managerError.message}`);
    }
    return exitCode;
  }
}

const invokedDirectly = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  process.exitCode = await runManagerCli(process.argv.slice(2));
}
