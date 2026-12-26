#!/usr/bin/env node
/**
 * project-inspect：只读的 Project Manifest 巡检器。
 *
 * 只做三件事：读取 kaiwu.project.json → 分析 Manifest → 解析 Location。
 * - 不执行 Manifest 里声明的任何 command，也不启动任何 runner；
 * - 不读取旧版 project.config.json，也不回退到任何历史配置；
 * - 不写文件、不建缓存、不创建目录，除 stdout / stderr 之外没有任何副作用。
 *
 * 用法：
 *   node platform/tools/project-inspect.ts                 # 巡检当前目录
 *   node platform/tools/project-inspect.ts <projectRoot>   # 巡检指定项目根
 *   node platform/tools/project-inspect.ts <root> --json   # 机器可读输出
 *
 * 退出码：0 = 无 error 级诊断；1 = 存在 error 级诊断或读取失败；2 = 参数错误。
 */
import path from 'node:path';
import { loadProjectManifest } from '../public/contracts/project-model/src/load.ts';
import { analyzeProjectManifest } from '../public/contracts/project-model/src/analyze.ts';
import { resolveProjectLocations } from '../public/contracts/project-model/src/locations.ts';
import { createBudgetUsage } from '../public/contracts/project-model/src/budget.ts';
import type { Diagnostic } from '../public/contracts/shared/types/index.ts';

/** 只读巡检使用的固定预算：显式、有限，与产品构建无关。 */
const INSPECT_BUDGET = {
  maxFiles: 20000,
  maxEntries: 100000,
  maxDepth: 32,
  maxBytes: 64 * 1024 * 1024,
  maxMembers: 64,
  maxProjects: 64,
  maxPathEntries: 10000,
  maxManifestBytes: 1024 * 1024,
} as const;

export interface InspectReport {
  readonly ok: boolean;
  readonly projectRoot: string;
  readonly projectId: string | null;
  readonly name: string | null;
  readonly kind: string | null;
  readonly modules: readonly string[];
  readonly locations: readonly {
    readonly locationId: string;
    readonly kind: string;
    readonly status: string;
    readonly files: number;
  }[];
  readonly sourceFiles: Readonly<Record<string, number>>;
  readonly commands: readonly { readonly commandId: string; readonly purpose: string; readonly argv: readonly string[] }[];
  readonly diagnostics: readonly Diagnostic[];
}

function usage(): string {
  return [
    'project-inspect：只读巡检 kaiwu.project.json（不执行命令、不读旧 project.config.json）',
    '',
    '用法：node platform/tools/project-inspect.ts [projectRoot] [--json]',
    '  projectRoot   项目根目录（默认当前工作目录）',
    '  --json        输出机器可读 JSON',
    '  --help        显示本帮助',
  ].join('\n');
}

function summarizeDiagnostics(diagnostics: readonly Diagnostic[]): { errors: number; warnings: number } {
  let errors = 0;
  let warnings = 0;
  for (const item of diagnostics) {
    if (item.severity === 'error') errors += 1;
    else warnings += 1;
  }
  return { errors, warnings };
}

/** 纯函数式巡检：输入项目根，输出报告，不产生任何副作用。 */
export async function inspectProject(projectRoot: string): Promise<InspectReport> {
  const root = path.resolve(projectRoot);
  const diagnostics: Diagnostic[] = [];

  const loaded = await loadProjectManifest(root);
  if (!loaded.ok) {
    return {
      ok: false,
      projectRoot: root,
      projectId: null,
      name: null,
      kind: null,
      modules: [],
      locations: [],
      sourceFiles: {},
      commands: [],
      diagnostics: loaded.diagnostics,
    };
  }

  const manifest = loaded.value;
  const analyzed = analyzeProjectManifest(manifest);
  diagnostics.push(...analyzed.diagnostics);

  const resolved = await resolveProjectLocations(root, manifest, INSPECT_BUDGET, { usage: createBudgetUsage() });
  diagnostics.push(...resolved.diagnostics);

  const sourceCounts: Record<string, number> = {};
  if (resolved.ok) {
    for (const file of resolved.value.sourceFiles) {
      sourceCounts[file.languageRefId] = (sourceCounts[file.languageRefId] ?? 0) + 1;
    }
  }

  const errors = diagnostics.filter((item) => item.severity === 'error').length;
  return {
    ok: errors === 0,
    projectRoot: root,
    projectId: manifest.projectId,
    name: manifest.name,
    kind: manifest.kind,
    modules: manifest.modules.map((module) => module.moduleId),
    locations: resolved.ok
      ? resolved.value.locations.map((location) => ({
        locationId: location.locationId,
        kind: location.kind,
        status: location.status,
        files: location.files.length,
      }))
      : manifest.locations.map((location) => ({
        locationId: location.locationId,
        kind: location.kind,
        status: 'unresolved',
        files: 0,
      })),
    sourceFiles: sourceCounts,
    commands: manifest.commands.map((command) => ({
      commandId: command.commandId,
      purpose: command.purpose,
      argv: command.argv ?? [],
    })),
    diagnostics,
  };
}

function render(report: InspectReport): string {
  const lines: string[] = [];
  lines.push(`项目：${report.name ?? '(未命名)'} [${report.kind ?? '?'}]`);
  lines.push(`projectId：${report.projectId ?? '(缺失)'}`);
  lines.push(`根目录：${report.projectRoot}`);
  lines.push(`模块（${report.modules.length}）：${report.modules.join(', ') || '(无)'}`);
  lines.push(`Location（${report.locations.length}）：`);
  for (const location of report.locations) {
    lines.push(`  - ${location.locationId} [${location.kind}] ${location.status} · ${location.files} 个文件`);
  }
  const languages = Object.entries(report.sourceFiles).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  lines.push(`源文件（${languages.reduce((sum, [, count]) => sum + count, 0)}）：`
    + (languages.map(([language, count]) => `${language}=${count}`).join(' ') || '(无)'));

  lines.push(`命令（${report.commands.length}，仅展示，不执行）：`);
  for (const command of report.commands) {
    lines.push(`  - ${command.commandId} [${command.purpose}] ${command.argv.join(' ') || '(无 argv)'}`);
  }

  const { errors, warnings } = summarizeDiagnostics(report.diagnostics);
  lines.push(`诊断：error ${errors} / warning ${warnings}`);
  for (const item of report.diagnostics.slice(0, 50)) {
    lines.push(`  - ${item.severity.toUpperCase()} ${item.code}${item.pointer ? ' @ ' + item.pointer : ''}：${item.message}`);
  }
  if (report.diagnostics.length > 50) lines.push(`  ... 其余 ${report.diagnostics.length - 50} 条省略`);
  return lines.join('\n');
}

async function main(argv: readonly string[]): Promise<number> {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(usage());
    return 0;
  }

  let json = false;
  const positional: string[] = [];
  for (const arg of argv) {
    if (arg === '--json') json = true;
    else if (arg.startsWith('--')) {
      console.error(`未知参数：${arg}\n\n${usage()}`);
      return 2;
    } else positional.push(arg);
  }
  if (positional.length > 1) {
    console.error(`最多接受一个项目根目录。\n\n${usage()}`);
    return 2;
  }

  const report = await inspectProject(positional[0] ?? process.cwd());
  if (json) console.log(JSON.stringify(report, null, 2));
  else console.log(render(report));
  return report.ok ? 0 : 1;
}

const invokedDirectly = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (invokedDirectly) {
  process.exitCode = await main(process.argv.slice(2));
}

export { main as runProjectInspect };
