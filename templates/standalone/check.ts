/** 项目级轻量门禁：走本地 assets/project-gate/，整目录拷离主仓后可独立执行。 */
import { readFileSync, readdirSync } from 'node:fs';
import type { Dirent } from 'node:fs';
import { readdir as readdirAsync } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkProjectDir, gateProfile } from './assets/project-gate/src/admission.ts';

const root = dirname(fileURLToPath(import.meta.url));
const admission = gateProfile();
const structural = checkProjectDir(root);
const FORBIDDEN = ['#' + 'platform/', 'platform.' + 'lock.json', '..' + '/..', '启动' + '.mjs'];
const SCAN_DIRS = ['frontend', 'backend', 'contracts', 'tests'];
const SCAN_ROOT_FILES = ['server.ts', 'build.ts', 'package.json'];
const EXT = new Set(['.ts', '.mjs', '.js', '.html', '.json', '.css']);

interface CheckResult {
  ok: boolean;
  problems: string[];
  note: string;
}

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries: Dirent[];
  try {
    entries = await readdirAsync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'dist') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

const files = [
  ...(await Promise.all(SCAN_DIRS.map((dir) => walk(join(root, dir))))).flat(),
  ...SCAN_ROOT_FILES.map((name) => join(root, name)),
].filter((file) => EXT.has(file.slice(file.lastIndexOf('.'))));

function checkBoundary(): CheckResult {
  const problems: string[] = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const pattern of FORBIDDEN) if (text.includes(pattern)) problems.push(`${relative(root, file)} 命中禁止引用：${pattern}`);
  }
  return { ok: problems.length === 0, problems, note: `扫描 ${files.length} 个源码文件，0 处越界引用` };
}

function checkContracts(): CheckResult {
  const problems: string[] = [];
  for (const name of ['constants.json', 'types.d.ts']) {
    try {
      readFileSync(join(root, 'contracts', name), 'utf8');
    } catch {
      problems.push(`缺少 contracts/${name}`);
    }
  }
  try {
    JSON.parse(readFileSync(join(root, 'contracts', 'constants.json'), 'utf8'));
  } catch {
    problems.push('contracts/constants.json 解析失败');
  }
  return { ok: problems.length === 0, problems, note: '声明集齐备且 JSON 可解析' };
}

interface ProjectConfigShape {
  schema?: unknown;
  id?: unknown;
  name?: unknown;
  kind?: unknown;
  runtime?: { target?: unknown; module?: unknown; minimumVersion?: unknown } | undefined;
  source?: { language?: unknown; typecheck?: unknown } | undefined;
  capabilities?: unknown;
  deploymentProfiles?: unknown;
}

function checkProjectConfig(): CheckResult {
  const problems: string[] = [];
  let config: ProjectConfigShape;
  try {
    config = JSON.parse(readFileSync(join(root, 'project.config.json'), 'utf8')) as ProjectConfigShape;
  } catch {
    return { ok: false, problems: ['project.config.json 缺失或 JSON 无效'], note: '' };
  }
  if (config.schema !== 'kaiwu.product/1') problems.push('project.config.json schema 必须为 kaiwu.product/1');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(config.id ?? ''))) problems.push('产品 id 必须是 kebab-case');
  if (typeof config.name !== 'string' || !config.name.trim()) problems.push('产品 name 必须非空');
  if (config.kind !== 'node-service') problems.push('当前模板 kind 必须为 node-service');
  if (config.runtime?.target !== 'node' || config.runtime?.module !== 'esm' || config.runtime?.minimumVersion !== '26') {
    problems.push('运行时必须声明 Node 26+ ESM');
  }
  if (config.source?.language !== 'typescript' || config.source?.typecheck !== 'npm run typecheck') {
    problems.push('源码必须声明 TypeScript 与 tsc 类型检查');
  }
  if (!Array.isArray(config.capabilities) || !Array.isArray(config.deploymentProfiles)) {
    problems.push('capabilities 与 deploymentProfiles 必须为数组');
  }
  return { ok: problems.length === 0, problems, note: '独立产品清单契约校验' };
}

function checkStructural(): CheckResult {
  const problems = structural.errors.filter((e) => !e.startsWith('assets/'));
  return { ok: problems.length === 0, problems, note: `顶层 ${admission.requiredDirs.length}/${admission.allowedDirs.length} 类；≤${admission.depthMaxDir} 级 · ≤${admission.limits.maxSourceLines} 行` };
}

function checkAssets(): CheckResult {
  const problems = structural.errors.filter((e) => e.startsWith('assets/'));
  return { ok: problems.length === 0, problems, note: structural.assets.length ? `${structural.assets.length} 个能力包按准入定义校验` : 'assets/ 为空' };
}

function checkTypeScript(): CheckResult {
  const tsc = join(root, 'node_modules/typescript/bin/tsc');
  const problems: string[] = [];
  for (const config of ['frontend/tsconfig.json', 'backend/tsconfig.json']) {
    const result = spawnSync(process.execPath, [tsc, '--noEmit', '-p', join(root, config)], { cwd: root, encoding: 'utf8', timeout: 60000 });
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
    if (result.status !== 0) problems.push(`${config} 类型检查失败（退出码 ${result.status ?? 'unknown'}）`, ...output.trim().split(/\r?\n/).slice(-20));
  }
  return { ok: problems.length === 0, problems, note: problems.length === 0 ? 'frontend/backend tsc --noEmit 均通过' : 'TypeScript 类型检查未通过' };
}

function checkUnitTests(): CheckResult {
  const testFile = join(root, 'tests', 'contract.test.ts');
  try {
    readFileSync(testFile);
  } catch {
    return { ok: false, problems: ['缺少自带单测 tests/contract.test.ts'], note: '' };
  }
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--test', 'tests/contract.test.ts'], {
    cwd: root, encoding: 'utf8', timeout: 30000,
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const pass = /(?:#|ℹ)\s+pass\s+(\d+)/.exec(output)?.[1] ?? '?';
  const fail = /(?:#|ℹ)\s+fail\s+(\d+)/.exec(output)?.[1] ?? '?';
  const problems: string[] = result.status === 0 ? [] : [`单测失败（退出码 ${result.status}）`, ...output.trim().split('\n').slice(-15)];
  return { ok: result.status === 0, problems, note: `node --test：${pass} pass / ${fail} fail` };
}

const checks: Array<[string, CheckResult]> = [
  ['TypeScript 类型检查', checkTypeScript()],
  ['顶层准入', checkStructural()],
  ['源码边界', checkBoundary()],
  ['产品清单契约', checkProjectConfig()],
  ['契约声明', checkContracts()],
  ['assets 出处凭证', checkAssets()],
  ['自带单测', checkUnitTests()],
];
console.log(`=== 项目级门禁 · ${(JSON.parse(readFileSync(join(root, 'contracts', 'constants.json'), 'utf8')) as { SERVICE_NAME: string }).SERVICE_NAME} ===`);
for (const [index, [name, result]] of checks.entries()) {
  console.log(`[${index + 1}/7] ${name.padEnd(12, ' ')} ${result.ok ? 'PASS' : 'FAIL'}  ${result.note}`);
  for (const problem of result.problems) console.log(`       - ${problem}`);
}
const failed = checks.filter(([, result]) => !result.ok).length;
console.log(failed === 0 ? '通过 7/7 · 退出码 0' : `失败 ${failed}/7 · 退出码 1`);
process.exit(failed === 0 ? 0 : 1);