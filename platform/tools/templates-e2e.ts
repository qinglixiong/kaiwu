/**
 * 三模板端到端验收（按需运行，不进默认流程）：
 * 依次对全栈、静态、浏览器三个模板做 生成 → 构建 → 模板测试 → 项目自检，任一步失败即非零退出。
 *
 * 用法：node platform/tools/templates-e2e.ts [--keep]
 * 产物写到系统临时目录，跑完即删；`--keep` 保留现场便于排查。
 */
import { execFile } from 'node:child_process';
import { rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TEMPLATES = ['full-stack-web-app', 'static-site', 'browser-web-app'] as const;
const keep = process.argv.includes('--keep');

interface Result {
  readonly template: string;
  readonly files: string;
  readonly build: string;
  readonly tests: string;
  readonly check: string;
  readonly ok: boolean;
}

async function step(cwd: string, args: readonly string[]): Promise<{ code: number; output: string }> {
  try {
    const { stdout, stderr } = await run(process.execPath, [...args], { cwd, maxBuffer: 32 * 1024 * 1024 });
    return { code: 0, output: (stdout + stderr).trim() };
  } catch (error) {
    const failed = error as { code?: number; stdout?: string; stderr?: string };
    return { code: failed.code ?? 1, output: `${failed.stdout ?? ''}${failed.stderr ?? ''}`.trim() };
  }
}

function lastLine(output: string): string {
  const lines = output.split('\n').filter((line) => line.trim() !== '');
  return lines.at(-1) ?? '';
}

function buildLine(output: string): string {
  return output.split('\n').find((line) => line.includes('[build]'))?.trim() ?? lastLine(output);
}

function testCounts(output: string): string {
  const pass = /# pass (\d+)/.exec(output)?.[1] ?? '?';
  const fail = /# fail (\d+)/.exec(output)?.[1] ?? '?';
  return `pass ${pass} / fail ${fail}`;
}

async function verify(template: string, projectDir: string): Promise<Result> {
  const create = await step(repoRoot, ['kaiwu.ts', 'project', 'create', path.basename(projectDir), '--title', '验收', '--template', template, '--path', projectDir, '--no-git']);
  if (create.code !== 0) return { template, files: lastLine(create.output), build: '-', tests: '-', check: '-', ok: false };
  // 模板的自检与构建需要 devDependencies：借用仓库已装好的依赖，跑完由清理步骤移除。
  await run('ln', ['-sfn', path.join(repoRoot, 'node_modules'), path.join(projectDir, 'node_modules')]);
  const build = await step(projectDir, ['build.ts']);
  const tests = await step(projectDir, ['--test', ...(await run('sh', ['-c', 'ls tests/*.ts'], { cwd: projectDir })).stdout.split('\n').filter(Boolean)]);
  await rm(path.join(projectDir, 'node_modules'), { force: true });
  const check = await step(projectDir, ['check.ts']);
  return {
    template,
    files: lastLine(create.output),
    build: build.code === 0 ? buildLine(build.output) : `构建失败：${buildLine(build.output)}`,
    tests: testCounts(tests.output),
    check: check.code === 0 ? '通过' : `失败：${lastLine(check.output)}`,
    ok: build.code === 0 && tests.code === 0 && check.code === 0,
  };
}

const results: Result[] = [];
for (const template of TEMPLATES) {
  const projectDir = path.join(os.tmpdir(), `kw-e2e-${template}-${process.pid}`);
  await rm(projectDir, { recursive: true, force: true });
  const result = await verify(template, projectDir);
  results.push(result);
  console.log(`${result.ok ? '✔' : '✘'} ${result.template}｜构建 ${result.build}｜测试 ${result.tests}｜自检 ${result.check}`);
  if (!keep) await rm(projectDir, { recursive: true, force: true });
  else console.log(`  现场保留：${projectDir}`);
}

const failed = results.filter((result) => !result.ok);
console.log(`\n合计 ${results.length} 个模板，${results.length - failed.length} 通过，${failed.length} 失败。`);
process.exit(failed.length === 0 ? 0 : 1);
