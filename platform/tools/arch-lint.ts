#!/usr/bin/env node
/**
 * arch-lint —— Kaiwu 根因架构诊断（按需、本地、只读；不做 CI 自动门禁）。
 *
 * 规则与 Reference（唯一 owner）：
 * - ARCH-002  契约包不得引用具体适配器或消费侧（implementation-rules.md 规则 2）
 * - ARCH-004  纯核心禁止 node:* 与 Node 内置模块（implementation-rules.md 规则 4；复用 check-core-imports 纯函数）
 * - ARCH-013  跨包禁止裸相对路径深链其他包 src/ 私有实现，给出 #kaiwu 公开别名替代
 * - DEP-014   禁止未在根 package.json `imports` 登记的 #kaiwu/* 说明符（package.json `imports`）
 * - DATA-009  禁止保留已过 drop YYYY-MM 期限的 Compatibility / Migration 标记（implementation-rules.md 规则 9）
 * - TEST-ENTRY-001  仓库只认「按影响面选测」与「单文件」两个测试入口，禁止任何全仓入口（implementation-rules.md 规则 12）
 *
 * 性能设计：单次 `git ls-files` 构建全仓文件与包标记索引（避免逐文件 existsSync 探测），
 * 单次 `tar -cf - --null -T -` 子进程批量读取源码（避免逐文件 open 延迟叠加），冷启动全仓 <1s。
 *
 * 用法：node platform/tools/arch-lint.ts [options]
 * 退出码：0 无违规 / 1 有违规 / 2 参数或输入错误。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  findKaiwuAliasForTarget,
  listImportRefs,
  matchImportMap,
  readPackageImports,
  resolveImportTarget,
} from './import-specifiers.ts';
import type { ImportRef } from './import-specifiers.ts';
import { specifierCoveredByImports } from './platform-deps.ts';
import { scanSourceForForbiddenImports } from '../public/contracts/project-model/scripts/check-core-imports.ts';

export const ARCH_LINT_SCHEMA = 'kaiwu.arch-lint/1' as const;
export const DEFAULT_CORE_DIR = 'platform/public/contracts/project-model/src/core';

const CONTRACTS_PREFIX = 'platform/public/contracts/';

export interface LintDiagnostic {
  readonly code: string;
  readonly rule: string;
  readonly file: string;
  readonly line: number;
  readonly problem: string;
  readonly rootCause: string;
  readonly requiredFix: string;
  readonly acceptance: readonly string[];
  readonly reference: string;
}

/**
 * TEST-ENTRY-001：测试入口唯一口径（规则 12）。
 *
 * 全仓跑法不是被谁决定禁止，而是根本不该存在入口：它慢一两个数量级，且会把
 * 环境噪音（发布清单漂移、pstack 自带脚本）混进改动证据里，让人误以为改动弄坏了别处。
 * 这里挡三种能长出来的口子：多一个测试脚本、脚本里跑目录/通配、选测工具开全量开关。
 */

/** 资产模块只许走投影：命中「import 具体资产」「写死外观文件路径」两类硬编码。 */
interface AssetsProjectionViolation {
  readonly line: number;
  readonly kind: 'frontend-import' | 'stylesheet-path';
  readonly detail: string;
}

function scanAssetsProjectionOnly(source: string): AssetsProjectionViolation[] {
  const out: AssetsProjectionViolation[] = [];
  for (const match of source.matchAll(/from\s+['"]([^'"]*frontend\/[^'"]*)['"]/g)) {
    out.push({ line: lineNumberAt(source, match.index ?? 0), kind: 'frontend-import', detail: match[1] ?? '' });
  }
  for (const match of source.matchAll(/['"][^'"\n]*\.css['"]/g)) {
    out.push({ line: lineNumberAt(source, match.index ?? 0), kind: 'stylesheet-path', detail: match[0] });
  }
  return out;
}

/**
 * ARCH-030：容器 id 只是主键，不是角色。
 *
 * 容器能用的只有四件事实：数量、序位（首个即顶、末个即底）、走向、几何。
 * id 与显示名都是给人看的，一旦拿它做判断，这套外壳的行为就焊死在那几个名字上，
 * 换一套布局、加一个容器都得回头改这里的代码——正是「容器没有角色」要防的那件事。
 */
const CONTAINER_ID_LITERALS = new Set([
  'header', 'tabstrip', 'rail', 'side', 'panel', 'content', 'dock', 'footer', 'bottom', 'menu', 'toolbar', 'topbar',
]);

function scanContainerIdBranching(source: string): { line: number; literal: string }[] {
  const out: { line: number; literal: string }[] = [];
  for (const match of source.matchAll(/\b(?:region|container|box)\.id\s*(?:===|!==|\.includes\(|\.startsWith\()\s*['"]([a-z][a-z-]*)['"]/g)) {
    const literal = match[1] ?? '';
    if (!CONTAINER_ID_LITERALS.has(literal)) continue;
    out.push({ line: lineNumberAt(source, match.index ?? 0), literal });
  }
  return out;
}

export function lintTestEntrypoints(repoRoot: string): LintDiagnostic[] {
  const diagnostics: LintDiagnostic[] = [];
  const make = (file: string, line: number, problem: string, rootCause: string, requiredFix: string): void => {
    diagnostics.push({
      code: 'TEST-ENTRY-001',
      rule: 'single-test-entry',
      file,
      line,
      problem,
      rootCause,
      requiredFix,
      acceptance: [
        '`npm run test:scope` 能列出本次改动选中的用例',
        '`npm run test:one <文件>` 能单跑该用例',
        '`npm run arch:check` 不再报 TEST-ENTRY-001',
      ],
      reference: 'platform/governance/standards/implementation-rules.md 规则 12',
    });
  };

  const pkgPath = path.join(repoRoot, 'package.json');
  if (fs.existsSync(pkgPath)) {
    let scripts: Record<string, unknown> = {};
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { scripts?: Record<string, unknown> };
      scripts = pkg.scripts ?? {};
    } catch {
      scripts = {};
    }
    const allowed = new Set(['test:scope', 'test:one']);
    for (const [name, raw] of Object.entries(scripts)) {
      if (typeof raw !== 'string') continue;
      if (/^tests?([:._-].*)?$/i.test(name) && !allowed.has(name)) {
        make('package.json', 1,
          `package.json scripts.${name} 是第三个测试入口`,
          '多一个测试入口就一定会被顺手跑起来，全仓跑法的入口就是这么长出来的',
          `删掉 scripts.${name}：只保留 test:scope（按影响面选测）与 test:one（单文件）`);
      }
      if (/\*\.test\.ts/.test(raw)) {
        make('package.json', 1,
          `scripts.${name} 用通配枚举测试文件：${raw}`,
          '通配枚举一次就把全仓用例拉进来，等于全仓入口',
          '删掉通配；单文件用 test:one，按影响面用 test:scope');
      }
      // 对整棵树跑 `--test platform` / `--test ./platform` 就是全仓跑法；单文件路径不受影响。
      if (/--test\b.*\s["']?(?:\.\/)?(?:platform|templates|tooling)(?:\/|["'\s]|$)/.test(raw)) {
        make('package.json', 1,
          `scripts.${name} 对整棵目录树跑 --test：${raw}`,
          '对目录跑就是把全仓用例一次拉起，慢且把无关失败混进改动证据',
          '删掉目录跑法；单文件用 test:one，按影响面用 test:scope');
      }
    }
  }

  const scopePath = path.join(repoRoot, 'platform/tools/test-scope.ts');
  if (fs.existsSync(scopePath)) {
    const source = fs.readFileSync(scopePath, 'utf8');
    const flag = /['"]--(all|full)['"]/.exec(source);
    if (flag !== null) {
      make('platform/tools/test-scope.ts', source.slice(0, flag.index).split('\n').length,
        `选测工具长出全量开关 ${flag[0]}`,
        '给自己留后门等于把全仓入口装回来，只是换了个名字',
        '删掉该开关；要扩大范围就改影响面推导（依赖闭包），不加全量旁路');
    }
  }

  return diagnostics;
}

export interface ArchLintOptions {
  readonly repoRoot: string;
  /** 只扫描这些文件（仓库相对或绝对路径）；不传则扫描全仓第一方 .ts。 */
  readonly files?: readonly string[];
  /** 覆盖默认 ARCH-004 核心目录（仓库相对或绝对路径）。 */
  readonly coreDirs?: readonly string[];
  /** DATA-009 当前月份（YYYY-MM，本机本地时区），默认取当前月份。 */
  readonly at?: string;
}

export interface ArchLintReport {
  readonly schema: typeof ARCH_LINT_SCHEMA;
  readonly ok: boolean;
  readonly scannedFiles: number;
  readonly durationMs: number;
  readonly diagnostics: readonly LintDiagnostic[];
}

function toPosix(value: string): string {
  return value.split(path.sep).join('/');
}

function isExcludedRel(relFile: string): boolean {
  if (relFile.startsWith('../') || relFile === '..' || path.posix.isAbsolute(relFile)) return true;
  if (relFile.startsWith('node_modules/') || relFile.startsWith('platform/method/pstack/')) return true;
  return relFile.split('/').includes('dist');
}

function runGit(repoRoot: string, args: readonly string[]): string | undefined {
  try {
    return execFileSync('git', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return undefined;
  }
}

interface RepoIndex {
  /** 仓库内全部非忽略文件（POSIX 相对路径），用于 O(1) 解析 import 目标与包标记。 */
  readonly allFiles: ReadonlySet<string>;
  /** 含 .capability.json 或 manifest.json 的目录（POSIX 相对路径，根目录为 ''）。 */
  readonly markerDirs: ReadonlySet<string>;
  /** 全仓第一方可扫描 .ts 文件列表。 */
  readonly firstPartyTs: readonly string[];
}

function buildRepoIndex(repoRoot: string): RepoIndex {
  const gitOut = runGit(repoRoot, ['ls-files', '--cached', '--others', '--exclude-standard', '-z']);
  const allFiles = new Set<string>();
  const markerDirs = new Set<string>();
  const firstPartyTs: string[] = [];
  const addFile = (raw: string): void => {
    const norm = path.posix.normalize(toPosix(raw)).replace(/^\.\//, '');
    if (norm === '.' || norm === '' || norm.startsWith('../')) return;
    allFiles.add(norm);
    const base = path.posix.basename(norm);
    if (base === '.capability.json' || base === 'manifest.json') {
      markerDirs.add(path.posix.dirname(norm) === '.' ? '' : path.posix.dirname(norm));
    }
  };
  if (gitOut !== undefined) {
    for (const entry of gitOut.split('\0')) {
      if (entry.length > 0) addFile(entry);
    }
  } else {
    const walk = (absDir: string): void => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(absDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
        const abs = path.join(absDir, entry.name);
        const rel = toPosix(path.relative(repoRoot, abs));
        if (rel.startsWith('platform/method/pstack/')) continue;
        if (entry.isDirectory()) walk(abs);
        else if (entry.isFile()) addFile(rel);
      }
    };
    walk(repoRoot);
  }
  for (const rel of allFiles) {
    if (rel.endsWith('.ts') && !isExcludedRel(rel)) firstPartyTs.push(rel);
  }
  firstPartyTs.sort();
  return { allFiles, markerDirs, firstPartyTs };
}

function makePackageRootResolver(
  repoRoot: string,
  markerDirs: ReadonlySet<string>,
): (relFile: string) => string | undefined {
  const cache = new Map<string, string | undefined>();
  return (relFile: string): string | undefined => {
    let dir = path.posix.dirname(relFile);
    if (dir === '.') dir = '';
    const chain: string[] = [];
    let result: string | undefined;
    while (true) {
      if (cache.has(dir)) {
        result = cache.get(dir);
        break;
      }
      chain.push(dir);
      if (markerDirs.has(dir)) {
        result = dir;
        break;
      }
      if (dir === '') break;
      const parent = path.posix.dirname(dir);
      dir = parent === '.' ? '' : parent;
    }
    if (result === undefined) {
      const parts = relFile.split('/');
      if (
        parts[0] === 'platform' &&
        parts[1] === 'public' &&
        parts[2] === 'contracts' &&
        parts.length > 4 &&
        parts[3] !== undefined
      ) {
        result = `platform/public/contracts/${parts[3]}`;
      }
    }
    // 只缓存包根内部的目录；公共祖先（如 contracts/）不能被某个子包的回退结果污染。
    if (result !== undefined) {
      const prefix = result === '' ? '' : result + '/';
      for (const visited of chain) {
        if (visited === result || visited.startsWith(prefix)) cache.set(visited, result);
      }
    }
    return result;
  };
}

/** 与 resolveImportTarget 候选顺序完全一致的内存解析，避免逐候选 fs.existsSync。 */
function resolveTargetFast(
  fromRel: string,
  specifier: string,
  imports: Record<string, string>,
  repoRoot: string,
  allFiles: ReadonlySet<string>,
): string | undefined {
  let base: string;
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), specifier));
  } else if (specifier.startsWith('#')) {
    const mapped = matchImportMap(specifier, imports);
    if (mapped === undefined) return undefined;
    base = path.posix.normalize(mapped.replace(/\\/g, '/'));
  } else {
    return undefined;
  }
  base = base.replace(/^\.\//, '');
  if (base !== '..' && !base.startsWith('../') && !path.posix.isAbsolute(base)) {
    const candidates = base.endsWith('.ts')
      ? [base]
      : base.endsWith('.js')
        ? [base, base.replace(/\.js$/, '.ts')]
        : [base, `${base}.ts`, `${base}.d.ts`, `${base}/index.ts`];
    for (const candidate of candidates) {
      if (allFiles.has(candidate)) return candidate;
    }
  }
  return resolveImportTarget(fromRel, specifier, imports, repoRoot);
}

/** 批量读取仓库相对路径文件内容：优先单次 tar 流（亚秒级），缺失或 tar 不可用时回退 fs.readFileSync。 */
function readFilesBatch(repoRoot: string, relFiles: readonly string[]): Map<string, string> {
  const result = new Map<string, string>();
  const tarSafe: string[] = [];
  for (const rel of relFiles) {
    if (rel.startsWith('-')) {
      try {
        result.set(rel, fs.readFileSync(path.resolve(repoRoot, rel), 'utf8'));
      } catch {
        // 文件不可读时跳过
      }
    } else {
      tarSafe.push(rel);
    }
  }
  if (tarSafe.length > 0) {
    let tarOk = false;
    try {
      const r = spawnSync('tar', ['-cf', '-', '--null', '-T', '-'], {
        cwd: repoRoot,
        input: tarSafe.join('\0') + '\0',
        maxBuffer: 256 * 1024 * 1024,
        stdio: ['pipe', 'pipe', 'ignore'],
      });
      const buf: Buffer | undefined = r.status === 0 ? r.stdout : undefined;
      if (buf !== undefined) {
        tarOk = true;
        let pos = 0;
        let longName: string | undefined;
        const n = buf.length;
        while (pos + 512 <= n) {
          const header = buf.subarray(pos, pos + 512);
          if (header[0] === 0) break;
          const typeFlag = String.fromCharCode(header[156] as number);
          const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
          const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
          const headerName = prefix.length > 0 ? `${prefix}/${rawName}` : rawName;
          const sizeText = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
          const size = Number.parseInt(sizeText, 8) || 0;
          pos += 512;
          if (pos + size > n) break;
          const data = buf.subarray(pos, pos + size);
          if (typeFlag === 'L') {
            longName = data.toString('utf8').replace(/\0.*$/, '');
          } else if (typeFlag === '0' || typeFlag === '\0') {
            const key = path.posix.normalize(longName ?? headerName).replace(/^\.\//, '');
            result.set(key, data.toString('utf8'));
            longName = undefined;
          } else {
            longName = undefined;
          }
          pos += Math.ceil(size / 512) * 512;
        }
      }
    } catch {
      tarOk = false;
    }
    for (const rel of tarSafe) {
      if (!result.has(rel)) {
        try {
          result.set(rel, fs.readFileSync(path.resolve(repoRoot, rel), 'utf8'));
        } catch {
          if (!tarOk) continue;
        }
      }
    }
  }
  return result;
}

function isContractLintScope(relFile: string): boolean {
  if (!relFile.startsWith(CONTRACTS_PREFIX)) return false;
  const rest = relFile.slice(CONTRACTS_PREFIX.length);
  for (const seg of rest.split('/')) {
    if (seg === 'tests' || seg === 'fixtures' || seg === 'examples' || seg === 'scripts') return false;
  }
  return !relFile.endsWith('.test.ts');
}

/** ARCH-013 只针对随包安装分发的源码；测试在 monorepo 源码树内运行，不独立装进 deps，允许相对引用测试夹具。 */
function isCrossPackageLinkLintScope(relFile: string): boolean {
  if (relFile.endsWith('.test.ts')) return false;
  return !relFile.split('/').includes('tests');
}

function matchesAdapterOrConsumerPath(candidate: string): boolean {
  const c = candidate.replace(/\\/g, '/');
  if (c.includes('/adapters/') || c.startsWith('adapters/') || c.includes('platform/backend/adapters')) return true;
  if (c.includes('/deploy-adapters/') || c.startsWith('deploy-adapters/')) return true;
  for (const bucket of ['platform/frontend/', 'platform/app/', 'platform/modules/']) {
    if (c.startsWith(bucket) || c.includes('/' + bucket)) return true;
  }
  return false;
}

function lineNumberAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (source.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function defaultCurrentMonth(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/** 纯函数入口：跑 5 条规则并返回确定性排序后的诊断，不退出进程。 */
export function runArchLint(options: ArchLintOptions): ArchLintReport {
  const startedAt = Date.now();
  const repoRoot = path.resolve(options.repoRoot);
  let imports: Record<string, string>;
  try {
    imports = readPackageImports(repoRoot);
  } catch {
    imports = {};
  }
  const currentMonth = options.at ?? defaultCurrentMonth();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(currentMonth)) {
    throw new Error(`无效的 --at 月份：${currentMonth}（应为 YYYY-MM）`);
  }

  const index = buildRepoIndex(repoRoot);
  let targetRels: string[];
  if (options.files !== undefined) {
    const set = new Set<string>();
    for (const file of options.files) {
      const abs = path.resolve(repoRoot, file);
      const rel = toPosix(path.relative(repoRoot, abs));
      if (!isExcludedRel(rel) && rel.endsWith('.ts')) set.add(rel);
    }
    targetRels = [...set].sort();
  } else {
    targetRels = [...index.firstPartyTs];
  }
  const targetSet = new Set(targetRels);

  const coreDirs = options.coreDirs ?? [DEFAULT_CORE_DIR];
  const coreFileRelSet = new Set<string>();
  for (const coreDir of coreDirs) {
    const absCore = path.resolve(repoRoot, coreDir);
    const relCore = toPosix(path.relative(repoRoot, absCore)).replace(/\/$/, '');
    if (relCore === '..' || relCore.startsWith('../')) {
      // 仓库外目录（少见，如显式 --core-dir /tmp/...）：退回目录遍历
      if (fs.existsSync(absCore) && fs.statSync(absCore).isDirectory()) {
        const stack = [absCore];
        while (stack.length > 0) {
          const dir = stack.pop() as string;
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const abs = path.join(dir, entry.name);
            if (entry.isDirectory()) stack.push(abs);
            else if (entry.isFile() && entry.name.endsWith('.ts')) {
              const rel = toPosix(path.relative(repoRoot, abs));
              if (options.files === undefined || targetSet.has(rel)) coreFileRelSet.add(rel);
            }
          }
        }
      }
      continue;
    }
    const prefix = relCore === '' ? '' : relCore + '/';
    for (const rel of index.allFiles) {
      if (!rel.startsWith(prefix) || !rel.endsWith('.ts')) continue;
      const after = rel.slice(prefix.length);
      if (after.includes('node_modules/') || after.includes('dist/')) continue;
      if (options.files !== undefined && !targetSet.has(rel)) continue;
      coreFileRelSet.add(rel);
    }
  }

  const allFileRels = [...new Set([...targetRels, ...coreFileRelSet])].sort();
  const contents = readFilesBatch(repoRoot, allFileRels);
  const packageRootOf = makePackageRootResolver(repoRoot, index.markerDirs);
  const diagnostics: LintDiagnostic[] = [...lintTestEntrypoints(repoRoot)];

  for (const relFile of allFileRels) {
    const source = contents.get(relFile);
    if (source === undefined) continue;

    // ARCH-004：纯核心禁 node:* / Node 内置模块（复用 check-core-imports 纯函数）
    if (coreFileRelSet.has(relFile)) {
      for (const violation of scanSourceForForbiddenImports(source, relFile)) {
        diagnostics.push({
          code: 'ARCH-004',
          rule: 'pure-core-runtime-agnostic',
          file: relFile,
          line: violation.line,
          problem: `核心文件通过 ${violation.kind} 导入 Node 内置模块 '${violation.specifier}'。`,
          rootCause:
            '领域/应用核心承诺 runtime-agnostic，混入 Node I/O、摘要或进程能力后无法在浏览器、边缘运行时或纯前端宿主复用（implementation-rules.md 规则 4）。',
          requiredFix:
            '核心保持 runtime-agnostic；把 Node I/O/摘要移到包外 Node 边界（参考 project-model 的 src/node/ 与 src/core/ 分离）或经端口参数注入实现，类型接口留在核心。',
          acceptance: [
            `重新运行 arch-lint 后 ${relFile} 不再出现 ARCH-004`,
            'scanSourceForForbiddenImports 对该文件返回空数组',
          ],
          reference: 'implementation-rules.md 规则 4',
        });
      }
    }

    // ARCH-030：容器 id 只是主键，不许按它的字面量分派
    if (relFile.startsWith('platform/frontend/shells/') && !relFile.includes('/tests/')) {
      for (const violation of scanContainerIdBranching(source)) {
        diagnostics.push({
          code: 'ARCH-030',
          rule: 'container-id-is-a-key-not-a-role',
          file: relFile,
          line: violation.line,
          problem: `按容器 id 的字面量「${violation.literal}」分派行为。`,
          rootCause:
            '容器只有数量、序位（首个即顶、末个即底）、走向与几何四件事实；id 只是查找用的主键。拿 id 当角色做判断，等于把行为焊死在几个容器名上——同一套外壳换一套布局就不再成立，新增布局还得回头改这里。',
          requiredFix:
            '改成按序位与几何判断：钉在哪条边看 sticky，横竖看宽高比，能放多少看尺寸；确实要主键匹配时用变量比对（regions.find(r => r.id === id)），不写字面量。',
          acceptance: [
            `重新运行 arch-lint 后 ${relFile} 不再出现 ARCH-030`,
            'scanContainerIdBranching 对该文件返回空数组',
          ],
          reference: 'forms/README.md「容器的身份」',
        });
      }
    }

    // ARCH-021：资产模块只许走投影——不 import 具体资产、不写死外观文件路径
    if (relFile.startsWith('platform/modules/assets/')) {
      for (const violation of scanAssetsProjectionOnly(source)) {
        diagnostics.push({
          code: 'ARCH-021',
          rule: 'assets-projection-only',
          file: relFile,
          line: violation.line,
          problem: violation.kind === 'frontend-import'
            ? `资产模块直接依赖具体资产：'${violation.detail}'。`
            : `资产模块写死外观文件路径：${violation.detail}。`,
          rootCause:
            '资产模块只负责把投影渲染成界面；一旦 import 具体资产或写死样式文件路径，就等于在平台里维护一份资产清单，新增资产必须改这里的代码，漏改就与真实资产脱节（implementation-rules.md 规则 2：单一事实源）。',
          requiredFix:
            '改成从 ctx.projection / 对应 loader 取资产，样式 URL 由资产 manifest 的 appearance 派生（platform/app/assets.ts），模块里不出现具体资产路径。',
          acceptance: [
            `重新运行 arch-lint 后 ${relFile} 不再出现 ARCH-021`,
            'scanAssetsProjectionOnly 对该文件返回空数组',
          ],
          reference: 'implementation-rules.md 规则 2',
        });
      }
    }

    // DATA-009：扫原始文本（注释正是标记载体，不能先剥离注释），仅判显式 drop YYYY-MM 且早于当前月份
    const markerPattern = /(?:Compatibility|Migration)\s*\(\d{4}-\d{2}\)[^\n]*/g;
    for (const match of source.matchAll(markerPattern)) {
      const text = match[0];
      const dropMatch = /\bdrop\s+<?(\d{4}-(?:0[1-9]|1[0-2]))>?/.exec(text);
      if (!dropMatch || dropMatch[1] === undefined) continue;
      const dropMonth = dropMatch[1];
      if (dropMonth < currentMonth) {
        const markerText = text.trim();
        diagnostics.push({
          code: 'DATA-009',
          rule: 'expired-compatibility-marker',
          file: relFile,
          line: lineNumberAt(source, match.index ?? 0),
          problem: `临时兼容/迁移标记已过期未清理：「${markerText}」（drop ${dropMonth} < 当前 ${currentMonth}）。`,
          rootCause:
            '兼容垫片本应是带明确截止期的临时分支；到期不删会让契约被历史包袱锁死，消费者也无法收敛到新契约（implementation-rules.md 规则 9）。',
          requiredFix:
            '到期临时代码直接删除兼容分支/迁移垫片（规则 9）；若确需延期必须同步更新关联消费者事实与 drop 期限并说明理由（不能默默改期）。',
          acceptance: [
            `文件内不再包含已过期的标记「${markerText}」或对应兼容分支已删除`,
            `重新运行 arch-lint（--at ${currentMonth}）不再出现 DATA-009`,
          ],
          reference: 'implementation-rules.md 规则 9',
        });
      }
    }

    const contractScope = isContractLintScope(relFile);
    const crossPkgScope = isCrossPackageLinkLintScope(relFile);
    if (!contractScope && !crossPkgScope && !relFile.endsWith('.ts')) continue;
    const refs: readonly ImportRef[] = listImportRefs(source);
    const ownPkgRoot = crossPkgScope ? packageRootOf(relFile) : undefined;

    for (const ref of refs) {
      const specifier = ref.specifier;

      // DEP-014：未在根 package.json imports 登记的 #kaiwu/*
      if (specifier.startsWith('#kaiwu/') && !specifierCoveredByImports(specifier, imports)) {
        const parts = specifier.split('/');
        const pkgPrefix = parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
        const relatedKeys = Object.keys(imports)
          .filter((key) => key === pkgPrefix || key.startsWith(pkgPrefix + '/'))
          .sort()
          .slice(0, 3);
        const exampleKeys =
          relatedKeys.length > 0
            ? relatedKeys
            : Object.keys(imports)
                .filter((key) => key.startsWith('#kaiwu/'))
                .sort()
                .slice(0, 3);
        const hint =
          relatedKeys.length > 0
            ? `若目标属于 ${pkgPrefix} 包，改成已登记的子路径（示例：${exampleKeys.map((k) => `'${k}'`).join('、')}）`
            : `可参考已登记键（示例：${exampleKeys.map((k) => `'${k}'`).join('、')}）选择所属包的已登记子路径`;
        diagnostics.push({
          code: 'DEP-014',
          rule: 'kaiwu-specifier-registered',
          file: relFile,
          line: ref.line,
          problem: `说明符 '${specifier}' 未在根 package.json 的 "imports" 中登记映射。`,
          rootCause:
            '#kaiwu/* 是 Node 子路径导入别名，映射唯一真源是根 package.json imports；未登记的键在独立安装与运行时解析时都会报 ERR_PACKAGE_IMPORT_NOT_DEFINED / ERR_MODULE_NOT_FOUND。',
          requiredFix: `${hint}；若现有 imports 下确无对应公开子路径，在根 package.json "imports" 显式登记精确键或通配键后再引用。`,
          acceptance: [
            `specifierCoveredByImports('${specifier}', imports) 返回 true 或源码不再引用该说明符`,
            '重新运行 arch-lint 后该位置 DEP-014 消失',
          ],
          reference: 'package.json imports',
        });
      }

      // ARCH-002：契约包不得引用具体适配器或消费侧
      if (contractScope) {
        const candidates: string[] = [];
        const resolved = resolveTargetFast(relFile, specifier, imports, repoRoot, index.allFiles);
        if (resolved !== undefined) candidates.push(resolved);
        if (specifier.startsWith('#')) {
          const mapped = matchImportMap(specifier, imports);
          if (mapped !== undefined) candidates.push(path.posix.normalize(mapped.replace(/^\.\//, '')));
        } else if (specifier.startsWith('.')) {
          candidates.push(path.posix.normalize(path.posix.join(path.posix.dirname(relFile), specifier)));
        }
        const hit = candidates.find((candidate) => matchesAdapterOrConsumerPath(candidate));
        if (hit !== undefined) {
          diagnostics.push({
            code: 'ARCH-002',
            rule: 'contracts-no-adapter-consumer-deps',
            file: relFile,
            line: ref.line,
            problem: `契约包文件引用了适配器或消费侧 '${specifier}'（解析到 ${hit}）。`,
            rootCause:
              'platform/public/contracts/** 只应依赖同桶契约与标准库；反向依赖适配器或前端/宿主/业务模块会把具体运行时绑进契约，破坏可替换性与独立安装（implementation-rules.md 规则 2）。',
            requiredFix:
              '移除对适配器/消费侧的引用：在契约中只声明端口接口与纯类型；具体实现放到适配器包，由适配器或装配层注入；一致性验证写成测试套件由适配器在自己的 tests 中调用（跨契约类型请用 #kaiwu/<contract>/... 公开别名）。',
            acceptance: [
              '该契约源文件不再 import 适配器目录或 platform/frontend、platform/app、platform/modules',
              '重新运行 arch-lint 后该位置 ARCH-002 消失',
            ],
            reference: 'implementation-rules.md 规则 2',
          });
        }
      }

      // ARCH-013：跨包裸相对路径深链其他包 src/ 非公开入口
      if (crossPkgScope && specifier.startsWith('.') && ownPkgRoot !== undefined) {
        const targetRel = resolveTargetFast(relFile, specifier, imports, repoRoot, index.allFiles);
        if (targetRel !== undefined) {
          const targetPkgRoot = packageRootOf(targetRel);
          if (targetPkgRoot !== undefined && ownPkgRoot !== targetPkgRoot) {
            const relInPkg = targetRel.startsWith(targetPkgRoot + '/')
              ? targetRel.slice(targetPkgRoot.length + 1)
              : targetRel;
            const baseName = path.posix.basename(relInPkg);
            if (relInPkg.split('/').includes('src') && baseName !== 'index.ts' && baseName !== 'contract.d.ts') {
              const alias = findKaiwuAliasForTarget(targetRel, imports);
              const requiredFix =
                alias !== undefined
                  ? `把 '${specifier}' 改为 '${alias}'（即改为 import ... from '${alias}'；这是跨包公开契约入口，独立安装到 deps 后相对路径不会断链）。`
                  : `该目标文件尚无公开 #kaiwu 别名映射；把公共类型/函数放进所属包的公开入口（index.ts/contract.d.ts 或已在根 package.json imports 登记的子路径），从公开入口引用；不要跨包深链 src/ 私有文件（将 '${specifier}' 改为 import ... from '<公开入口>'）。`;
              diagnostics.push({
                code: 'ARCH-013',
                rule: 'cross-package-public-entry',
                file: relFile,
                line: ref.line,
                problem: `跨包使用相对路径 '${specifier}' 深链另一个包 src/ 私有实现（目标 ${targetRel}，包根 ${targetPkgRoot}）。`,
                rootCause:
                  '契约/能力独立安装到 deps/contracts/<name>/<version>/ 后，源包之间的裸相对层级不复存在；深链 src/ 私有文件还绕过公开入口约束，目标文件移动或内部重排即断链。',
                requiredFix,
                acceptance: [
                  alias !== undefined ? `改为 import ... from '${alias}'` : '改为目标包公开入口（index.ts / contract.d.ts 或已登记子路径）',
                  '不再使用跨包相对路径引用对方 src/ 下非 index.ts / contract.d.ts 文件',
                  '重新运行 arch-lint 后该位置 ARCH-013 消失',
                ],
                reference: 'implementation-rules.md 规则 1/7 与根 AGENTS.md 契约硬边界',
              });
            }
          }
        }
      }
    }
  }

  diagnostics.sort(
    (a, b) =>
      (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
      a.line - b.line ||
      (a.code < b.code ? -1 : a.code > b.code ? 1 : 0) ||
      a.problem.localeCompare(b.problem),
  );

  return {
    schema: ARCH_LINT_SCHEMA,
    ok: diagnostics.length === 0,
    scannedFiles: allFileRels.length,
    durationMs: Date.now() - startedAt,
    diagnostics,
  };
}

function collectBaseChangedFiles(repoRoot: string, base: string): string[] {
  const mergeBaseDiff = runGit(repoRoot, ['diff', '--name-only', '--diff-filter=ACMR', '-z', `${base}...HEAD`]);
  if (mergeBaseDiff === undefined) {
    throw new Error(`git diff ${base}...HEAD 失败（ref 不存在或当前不是 git 仓库）`);
  }
  const worktreeDiff = runGit(repoRoot, ['diff', '--name-only', '--diff-filter=ACMR', '-z', 'HEAD']) ?? '';
  const untracked = runGit(repoRoot, ['ls-files', '--others', '--exclude-standard', '-z']) ?? '';
  const rels = new Set<string>();
  for (const chunk of [mergeBaseDiff, worktreeDiff, untracked]) {
    for (const item of chunk.split('\0')) {
      if (!item.endsWith('.ts')) continue;
      const norm = path.posix.normalize(toPosix(item));
      if (isExcludedRel(norm)) continue;
      if (fs.existsSync(path.resolve(repoRoot, norm))) rels.add(norm);
    }
  }
  return [...rels].sort();
}

function usage(): string {
  return [
    'arch-lint —— Kaiwu 根因架构诊断（按需只读，非自动门禁）',
    '',
    '用法：node platform/tools/arch-lint.ts [options]',
    '',
    '  （默认）            扫描全仓第一方 .ts（git ls-files，回退目录遍历），跑全部 6 条规则',
    '  --files <a,b,...>   只扫描指定文件（仓库相对或绝对路径；逗号分隔或重复传 --files）',
    '  --base <ref>        增量模式：只扫 git diff <ref>...HEAD 加未提交/未跟踪改动的 .ts 文件',
    '  --core-dir <dir>    指定/替换 ARCH-004 核心目录（逗号分隔或重复传；默认 ' + DEFAULT_CORE_DIR + '）',
    '  --at <YYYY-MM>      指定 DATA-009 判定的当前月份（默认本机当前月份）',
    '  --json              stdout 只输出 JSON（schema: ' + ARCH_LINT_SCHEMA + '）',
    '  --help, -h          显示本帮助',
    '',
    '规则：ARCH-002（契约不依赖适配器/消费侧，排除测试与示例脚本）、ARCH-004（默认核心目录禁 node:*）、',
    '      ARCH-013（跨包禁裸相对深链 src 私有实现，tests/ 与 *.test.ts 除外，自动给出 #kaiwu 别名）、',
    '      DEP-014（#kaiwu/ 必须在根 package.json imports 登记）、',
    '      DATA-009（Compatibility/Migration 显式 drop YYYY-MM 且早于 --at 月份，无 drop 日期不报）、',
    '      TEST-ENTRY-001（除 test:scope / test:one 外不认第三个测试入口，脚本内跑目录或通配同样报违规）。',
    '',
    '退出码：0 无违规 / 1 存在违规 / 2 参数错误（未知参数、--at 格式错、--files 文件不存在、--base 失败等）。',
  ].join('\n');
}

interface ParsedArgs {
  readonly json: boolean;
  readonly help: boolean;
  readonly files: string[] | undefined;
  readonly base: string | undefined;
  readonly coreDirs: string[] | undefined;
  readonly at: string | undefined;
}

function parseArgs(argv: readonly string[]): { ok: true; value: ParsedArgs } | { ok: false; error: string } {
  const files: string[] = [];
  let filesGiven = false;
  const coreDirs: string[] = [];
  let coreDirsGiven = false;
  let base: string | undefined;
  let at: string | undefined;
  let json = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const raw = argv[i] as string;
    const eq = raw.indexOf('=');
    const name = raw.startsWith('--') && eq !== -1 ? raw.slice(0, eq) : raw;
    const inlineValue = raw.startsWith('--') && eq !== -1 ? raw.slice(eq + 1) : undefined;
    const takeValue = (): string | undefined => {
      if (inlineValue !== undefined) return inlineValue.length > 0 ? inlineValue : undefined;
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) return undefined;
      i += 1;
      return next;
    };

    if (name === '--help' || name === '-h') {
      help = true;
    } else if (name === '--json') {
      json = true;
    } else if (name === '--files') {
      const value = takeValue();
      if (value === undefined) return { ok: false, error: '--files 需要一个非空文件列表' };
      filesGiven = true;
      for (const part of value.split(',')) {
        const trimmed = part.trim();
        if (trimmed.length > 0) files.push(trimmed);
      }
      if (files.length === 0) return { ok: false, error: '--files 列表为空' };
    } else if (name === '--core-dir') {
      const value = takeValue();
      if (value === undefined) return { ok: false, error: '--core-dir 需要目录值' };
      coreDirsGiven = true;
      for (const part of value.split(',')) {
        const trimmed = part.trim();
        if (trimmed.length > 0) coreDirs.push(trimmed);
      }
      if (coreDirs.length === 0) return { ok: false, error: '--core-dir 列表为空' };
    } else if (name === '--base') {
      const value = takeValue();
      if (value === undefined) return { ok: false, error: '--base 需要 ref 值' };
      base = value;
    } else if (name === '--at') {
      const value = takeValue();
      if (value === undefined || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
        return { ok: false, error: `--at 格式必须为 YYYY-MM（收到：${value ?? ''}）` };
      }
      at = value;
    } else {
      return { ok: false, error: `未知参数：${raw}` };
    }
  }

  if (filesGiven && base !== undefined) {
    return { ok: false, error: '--files 与 --base 不能同时使用' };
  }

  return {
    ok: true,
    value: {
      json,
      help,
      files: filesGiven ? files : undefined,
      base,
      coreDirs: coreDirsGiven ? coreDirs : undefined,
      at,
    },
  };
}

function findDefaultRepoRoot(): string {
  let dir = process.cwd();
  while (true) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return process.cwd();
    dir = parent;
  }
}

export function main(argv: readonly string[], repoRoot: string = findDefaultRepoRoot()): number {
  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    console.error(`arch-lint 参数错误：${parsed.error}\n\n${usage()}`);
    return 2;
  }
  const args = parsed.value;
  if (args.help) {
    console.log(usage());
    return 0;
  }

  const root = path.resolve(repoRoot);
  let files: string[] | undefined = args.files;
  if (files !== undefined) {
    const resolvedFiles: string[] = [];
    for (const file of files) {
      const abs = path.resolve(root, file);
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
        console.error(`arch-lint 参数错误：--files 指定的文件不存在：${file}`);
        return 2;
      }
      resolvedFiles.push(abs);
    }
    files = resolvedFiles;
  } else if (args.base !== undefined) {
    try {
      files = collectBaseChangedFiles(root, args.base);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`arch-lint 参数错误：${message}`);
      return 2;
    }
  }

  let report: ArchLintReport;
  try {
    report = runArchLint({
      repoRoot: root,
      ...(files !== undefined ? { files } : {}),
      ...(args.coreDirs !== undefined ? { coreDirs: args.coreDirs } : {}),
      ...(args.at !== undefined ? { at: args.at } : {}),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`arch-lint 运行失败：${message}`);
    return 2;
  }

  if (args.json) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } else if (report.ok) {
    console.log(`✓ arch-lint 通过（${report.scannedFiles} 个文件，${report.durationMs}ms）`);
  } else {
    for (const d of report.diagnostics) {
      console.log(`ERROR: ${d.code}`);
      console.log(`Location: ${d.file}:${d.line}`);
      console.log(`Problem: ${d.problem}`);
      console.log(`Root cause: ${d.rootCause}`);
      console.log(`Required fix: ${d.requiredFix}`);
      console.log(`Acceptance: ${d.acceptance.map((item, index) => `${index + 1}) ${item}`).join(' ')}`);
      console.log(`Reference: ${d.reference}`);
      console.log('');
    }
    console.log(
      `arch-lint 失败：发现 ${report.diagnostics.length} 条违规（扫描 ${report.scannedFiles} 个文件，${report.durationMs}ms），退出码 1。`,
    );
  }
  return report.ok ? 0 : 1;
}

const invokedDirectly =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2), findDefaultRepoRoot());
}
