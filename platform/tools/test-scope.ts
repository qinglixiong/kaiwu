#!/usr/bin/env node
/**
 * 变更影响面选测（test selection）。
 *
 * 全量测试在这台机器上会把流程拖死：一个"顺手跑全量"的命令比按影响面选测慢一两个数量级，
 * 而且绝大多数改动根本碰不到全仓。本工具按「改动了哪些文件 → 哪些测试的依赖闭包含它们」选测试：
 *
 * - 变更来源：未提交/未跟踪改动（`git status --porcelain -z`）加上相对基线的已提交分支差异
 *   （`git diff --name-only -z --diff-filter=ACMR <base>...HEAD`）。
 * - 基线规则：显式 `--base <ref>` 时使用该 ref；未传 `--base` 时，若当前分支不是 `main`（也不是 detached `HEAD`）
 *   且存在 `origin/main`，自动以 `origin/main` 为基线（覆盖分支已提交 diff + 未提交改动）；否则只看未提交改动。
 *   基线取自本地 `origin/main` 引用：分支跨过几轮 main 前进时应先 `git fetch origin main`，否则基线偏旧会漏选新增测试。
 * - 候选测试：合并 `TEST_ROOTS` 目录遍历与 `git ls-files --cached --others --exclude-standard` 发现的全部 `*.test.ts`
 *   （排除 `platform/method/pstack`、`node_modules`、`dist`、`generated`），保证 `TEST_ROOTS` 外的新测试不漏测。
 * - 依赖闭包：通过共享词法扫描（`import-specifiers.ts`）跟随相对 import 与 `package.json` `imports`（如 `#kaiwu/*`）。
 * - 纯文档改动（全部 `.md`/`.mdx`）无选中测试或完全没有改动返回 0；非纯文档改动命中 0 个测试返回 3（未测 ≠ 通过）。
 *
 * 用法：
 *   node platform/tools/test-scope.ts                只列出选中的测试文件（非 main 分支自动带 origin/main 基线）
 *   node platform/tools/test-scope.ts --run          选中后直接跑（node --test <files>）
 *   node platform/tools/test-scope.ts --base <ref>   显式指定基线 ref（覆盖自动分支基线）
 *   node platform/tools/test-scope.ts --json         stdout 只输出 JSON（{ schema, ok, base, changed, selected, reason }）
 *   node platform/tools/test-scope.ts --help         打印帮助
 *
 * 退出码：
 *   0  正常列出选中测试；或 `--run` 全部通过；或无改动；或纯文档改动无选中测试
 *   1  `--run` 时有测试失败（或运行器异常退出）
 *   2  参数错误或显式 `--base` 不存在
 *   3  非纯文档改动但没有任何测试覆盖（这是未测，不是通过）
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listImportRefs, readPackageImports, resolveImportTarget } from './import-specifiers.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** 兼容保留的固定测试根；实际发现会同时合并全仓 git `*.test.ts` 结果。 */
export const TEST_ROOTS: readonly string[] = [
  'platform/app',
  'platform/frontend',
  'platform/backend',
  'platform/public',
  'platform/tools/tests',
  'tooling',
  'templates',
];

const SKIP_DIR_NAMES = new Set(['node_modules', 'generated', 'dist', '.git']);

function toPosix(rel: string): string {
  return rel.split(path.sep).join('/');
}

function isExcludedTest(rel: string): boolean {
  return (
    rel === 'platform/method/pstack' ||
    rel.startsWith('platform/method/pstack/') ||
    rel.split('/').some((part) => part === 'node_modules' || part === 'dist' || part === 'generated')
  );
}

function isDocFile(rel: string): boolean {
  return rel.endsWith('.md') || rel.endsWith('.mdx');
}

function git(args: readonly string[], repoRoot: string): string {
  const result = spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) return '';
  return result.stdout;
}

function baseRef(explicit: string | undefined, repoRoot: string): string | undefined {
  if (explicit === undefined) return undefined;
  if (git(['rev-parse', '--verify', '--quiet', explicit], repoRoot).trim() === '') return undefined;
  return explicit;
}

/** 未传 --base 时的默认基线：非 main 分支且存在 origin/main 时取 origin/main，否则只看未提交改动。 */
function defaultBase(repoRoot: string): string | undefined {
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], repoRoot).trim();
  if (branch === '' || branch === 'main' || branch === 'HEAD') return undefined;
  if (git(['rev-parse', '--verify', '--quiet', 'origin/main'], repoRoot).trim() === '') return undefined;
  return 'origin/main';
}

/**
 * 变更文件（相对仓库根的 POSIX 路径）：`<base>...HEAD` 已提交差异（ACMR，排除已删除）加上工作区/暂存区/未跟踪改动。
 * 使用 `-z` 输出，文件名含空格或特殊字符也不会解析错位。
 */
export function changedFiles(base: string | undefined, repoRoot: string = REPO_ROOT): string[] {
  const files = new Set<string>();
  if (base !== undefined) {
    for (const entry of git(['diff', '--name-only', '-z', '--diff-filter=ACMR', `${base}...HEAD`], repoRoot).split('\0')) {
      if (entry !== '') files.add(entry);
    }
  }
  // -uall 展开未跟踪目录到具体文件，避免 `?? docs/` 目录项被 isFile() 过滤而漏掉未跟踪改动。
  const status = git(['status', '--porcelain', '-z', '-uall'], repoRoot).split('\0');
  for (let index = 0; index < status.length; index += 1) {
    const item = status[index];
    if (item === undefined || item.length < 4) continue;
    const xy = item.slice(0, 2);
    files.add(item.slice(3));
    // porcelain v1 -z 重命名/复制格式为 `XY 新路径\0旧路径\0`，跳过紧随的旧路径。
    if (xy.includes('R') || xy.includes('C')) index += 1;
  }
  return [...files]
    .map(toPosix)
    .filter((file) => {
      try {
        return fs.statSync(path.join(repoRoot, file)).isFile();
      } catch {
        return false;
      }
    })
    .sort();
}

export function listTests(repoRoot: string = REPO_ROOT): string[] {
  const out = new Set<string>();
  const walk = (relative: string): void => {
    const absolute = path.join(repoRoot, relative);
    if (!fs.existsSync(absolute)) return;
    for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
      if (SKIP_DIR_NAMES.has(entry.name)) continue;
      const child = toPosix(path.join(relative, entry.name));
      if (isExcludedTest(child)) continue;
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile() && child.endsWith('.test.ts')) out.add(child);
    }
  };
  for (const root of TEST_ROOTS) walk(root);

  const listed = git(['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '*.test.ts'], repoRoot);
  for (const entry of listed.split('\0')) {
    if (entry === '') continue;
    const rel = toPosix(entry);
    if (!rel.endsWith('.test.ts') || isExcludedTest(rel)) continue;
    const absolute = path.join(repoRoot, rel);
    if (fs.existsSync(absolute) && fs.statSync(absolute).isFile()) out.add(rel);
  }
  return [...out].sort();
}

interface FileStat {
  readonly mtimeMs: number;
  readonly size: number;
}

interface CacheEntry {
  readonly stat: FileStat;
  readonly deps: readonly string[];
}

/** 跨调用共享的解析结果缓存；每次命中前都用 statSync 校验 mtimeMs+size，文件一改立即失效。 */
const sharedDepsCache = new Map<string, CacheEntry>();

function statFile(abs: string): FileStat | undefined {
  try {
    const st = fs.statSync(abs);
    return st.isFile() ? { mtimeMs: st.mtimeMs, size: st.size } : undefined;
  } catch {
    return undefined;
  }
}

function sameStat(a: FileStat, b: FileStat | undefined): boolean {
  return b !== undefined && a.mtimeMs === b.mtimeMs && a.size === b.size;
}

const PREFETCH_SCRIPT = `
const fs = require('node:fs');
const path = require('node:path');
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { input += chunk; });
process.stdin.on('end', async () => {
  const payload = JSON.parse(input);
  const pairs = await Promise.all(payload.files.map(async (rel) => {
    try {
      return [rel, await fs.promises.readFile(path.join(payload.root, rel), 'utf8')];
    } catch {
      return [rel, null];
    }
  }));
  process.stdout.write(JSON.stringify(pairs));
});
`;

/** 并行预取文件内容（并发子进程把单文件 I/O 延迟重叠掉）；小批量或子进程失败时回退直接读取。 */
function readSources(repoRoot: string, files: readonly string[]): Map<string, string | null> {
  const out = new Map<string, string | null>();
  if (files.length === 0) return out;
  if (files.length <= 4) {
    for (const file of files) {
      try {
        out.set(file, fs.readFileSync(path.join(repoRoot, file), 'utf8'));
      } catch {
        out.set(file, null);
      }
    }
    return out;
  }
  try {
    const child = spawnSync(process.execPath, ['-e', PREFETCH_SCRIPT], {
      input: JSON.stringify({ root: repoRoot, files }),
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    });
    if (child.status === 0 && child.stdout !== '') {
      for (const [rel, content] of JSON.parse(child.stdout) as Array<[string, string | null]>) out.set(rel, content);
    }
  } catch {
    // 回退到直接读取
  }
  for (const file of files) {
    if (out.has(file)) continue;
    try {
      out.set(file, fs.readFileSync(path.join(repoRoot, file), 'utf8'));
    } catch {
      out.set(file, null);
    }
  }
  return out;
}

/**
 * 单次调用内的依赖图索引：共享 `imports` 映射与「文件 → 解析后 .ts 依赖」缓存，
 * 每个源文件在一次调用内最多读取和词法解析一次。
 */
function createIndex(repoRoot: string): {
  loadReachable(seeds: readonly string[]): Map<string, readonly string[]>;
} {
  let imports: Record<string, string> = {};
  try {
    imports = readPackageImports(repoRoot);
  } catch {
    imports = {};
  }
  const local = new Map<string, readonly string[]>();

  const parseInto = (file: string, source: string | null, stat: FileStat | undefined): void => {
    const deps: string[] = [];
    if (source !== null) {
      for (const ref of listImportRefs(source)) {
        const target = resolveImportTarget(file, ref.specifier, imports, repoRoot);
        if (target !== undefined && target.endsWith('.ts')) deps.push(target);
      }
    }
    local.set(file, deps);
    if (stat !== undefined) sharedDepsCache.set(`${repoRoot}\0${file}`, { stat, deps });
  };

  const loadMany = (files: readonly string[]): void => {
    const toRead: string[] = [];
    for (const file of new Set(files)) {
      if (local.has(file)) continue;
      const abs = path.join(repoRoot, file);
      const st = statFile(abs);
      if (st === undefined) {
        local.set(file, []);
        continue;
      }
      const cached = sharedDepsCache.get(`${repoRoot}\0${file}`);
      if (cached !== undefined && sameStat(cached.stat, st)) {
        local.set(file, cached.deps);
        continue;
      }
      toRead.push(file);
    }
    const sources = readSources(repoRoot, toRead);
    for (const file of toRead) parseInto(file, sources.get(file) ?? null, statFile(path.join(repoRoot, file)));
  };

  /** 按前沿分层并行加载，直到所有可达依赖的边都已就绪，返回纯内存 BFS 用的邻接表。 */
  const loadReachable = (seeds: readonly string[]): Map<string, readonly string[]> => {
    const seen = new Set(seeds);
    let frontier: string[] = [...seen];
    while (frontier.length > 0) {
      loadMany(frontier);
      const next = new Set<string>();
      for (const file of frontier) {
        for (const dep of local.get(file) ?? []) {
          if (!seen.has(dep)) {
            seen.add(dep);
            next.add(dep);
          }
        }
      }
      frontier = [...next];
    }
    return local;
  };

  return { loadReachable };
}

function closureFrom(start: string, edges: ReadonlyMap<string, readonly string[]>): Set<string> {
  const seen = new Set<string>([start]);
  const queue = [start];
  while (queue.length > 0) {
    const current = queue.pop() as string;
    if (!current.endsWith('.ts')) continue;
    for (const dep of edges.get(current) ?? []) {
      if (!seen.has(dep)) {
        seen.add(dep);
        queue.push(dep);
      }
    }
  }
  return seen;
}

/** 依赖闭包（相对路径 + `#kaiwu/*` 等 imports 别名），包含起点文件本身。 */
export function dependencyClosure(testFile: string, repoRoot: string = REPO_ROOT): Set<string> {
  const { loadReachable } = createIndex(repoRoot);
  return closureFrom(testFile, loadReachable([testFile]));
}

interface Options {
  run: boolean;
  json: boolean;
  help: boolean;
  base?: string;
}

function parseArgs(argv: readonly string[]): Options | undefined {
  const options: Options = { run: false, json: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--run') { options.run = true; continue; }
    if (arg === '--json') { options.json = true; continue; }
    if (arg === '--help' || arg === '-h') { options.help = true; continue; }
    if (arg === '--base') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) return undefined;
      options.base = value;
      index += 1;
      continue;
    }
    if (arg !== undefined && arg.startsWith('--base=')) {
      const value = arg.slice('--base='.length);
      if (value === '') return undefined;
      options.base = value;
      continue;
    }
    return undefined;
  }
  return options;
}

/** 按变更文件选出受影响的测试文件（单次调用内复用同一依赖索引，避免 N 个测试重复 BFS 解析）。 */
export function selectTests(changed: readonly string[], repoRoot: string = REPO_ROOT): string[] {
  const changedSet = new Set(changed);
  const tests = listTests(repoRoot);
  const { loadReachable } = createIndex(repoRoot);
  const edges = loadReachable(tests);
  return tests.filter((test) => {
    for (const file of closureFrom(test, edges)) {
      if (changedSet.has(file)) return true;
    }
    return false;
  });
}

const HELP_TEXT = `用法：node platform/tools/test-scope.ts [--run] [--base <ref>] [--json]

  --run          选中后直接运行测试（node --import ./platform/app/test-setup.ts --test ...）
  --base <ref>   指定基线 ref（默认：非 main 分支且有 origin/main 时用 origin/main，否则只看未提交改动）
  --json         stdout 只输出 JSON：{ schema, ok, base, changed, selected, reason }
  --help         显示本帮助

退出码：0 正常/纯文档无测试/无改动；1 测试失败；2 参数错误；3 非纯文档改动但 0 测试覆盖（未测不是通过）。
`;

function emit(json: boolean, payload: { ok: boolean; base: string | null; changed: readonly string[]; selected: readonly string[]; reason: string }, text: string): void {
  if (json) {
    process.stdout.write(JSON.stringify({ schema: 'kaiwu.test-scope/1', ...payload }) + '\n');
  } else {
    process.stdout.write(text);
  }
}

export function main(argv: readonly string[], repoRoot: string = REPO_ROOT): number {
  const options = parseArgs(argv);
  if (options === undefined) {
    process.stderr.write('[test-scope] 参数错误（用 --help 查看用法）\n');
    return 2;
  }
  if (options.help) {
    process.stdout.write(HELP_TEXT);
    return 0;
  }

  let base: string | undefined;
  if (options.base !== undefined) {
    base = baseRef(options.base, repoRoot);
    if (base === undefined) {
      process.stderr.write('[test-scope] 基线不存在：' + options.base + '\n');
      return 2;
    }
  } else {
    base = defaultBase(repoRoot);
  }

  const changed = changedFiles(base, repoRoot);
  if (changed.length === 0) {
    emit(options.json, { ok: true, base: base ?? null, changed, selected: [], reason: 'no-changes' }, '没有检测到改动；不选测试，也不声称通过。\n');
    return 0;
  }

  const selected = selectTests(changed, repoRoot);
  if (selected.length === 0) {
    if (changed.every(isDocFile)) {
      emit(options.json, { ok: true, base: base ?? null, changed, selected, reason: 'docs-only' }, '纯文档改动，无需选测。\n');
      return 0;
    }
    const tests = listTests(repoRoot);
    const { loadReachable } = createIndex(repoRoot);
    const edges = loadReachable(tests);
    const covered = new Set<string>();
    for (const test of tests) {
      for (const file of closureFrom(test, edges)) covered.add(file);
    }
    const uncovered = changed.filter((file) => !covered.has(file));
    emit(
      options.json,
      { ok: false, base: base ?? null, changed, selected, reason: 'no-coverage' },
      [
        `改动 ${changed.length} 个文件，命中 0 个测试文件。`,
        '以下改动文件未命中任何测试闭包：',
        ...uncovered.map((file) => `  - ${file}`),
        '没有测试覆盖（这是未测，不是通过）。',
        '',
      ].join('\n'),
    );
    return 3;
  }

  const listing = [`改动 ${changed.length} 个文件，命中 ${selected.length} 个测试文件：`, ...selected.map((file) => `  - ${file}`), ''].join('\n');
  if (!options.run) {
    emit(options.json, { ok: true, base: base ?? null, changed, selected, reason: 'selected' }, listing);
    return 0;
  }

  const run = spawnSync('node', ['--import', './platform/app/test-setup.ts', '--test', ...selected], {
    cwd: repoRoot,
    stdio: options.json ? 'pipe' : 'inherit',
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const status = run.status ?? 1;
  if (options.json) {
    // stdout 只留 JSON；TAP 输出转 stderr 供排查失败，且不吞掉
    if (run.stdout) process.stderr.write(run.stdout);
    if (run.stderr) process.stderr.write(run.stderr);
    process.stdout.write(JSON.stringify({ schema: 'kaiwu.test-scope/1', ok: status === 0, base: base ?? null, changed, selected, reason: status === 0 ? 'run-passed' : 'run-failed' }) + '\n');
  }
  return status;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write('[test-scope] ' + (error instanceof Error ? error.message : String(error)) + '\n');
    process.exit(1);
  }
}
