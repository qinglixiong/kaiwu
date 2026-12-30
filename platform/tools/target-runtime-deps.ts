/**
 * TargetConfig 受控骨架的运行时平台依赖打包与安装（Node 工具层）。
 *
 * 与全量 `buildRuntimeBundle`（三千余文件，含全量图标资产）不同，这里只打包骨架实际消费的模块传递闭包：
 * - 固定公开面：`./renderers`、`./render-modes`、`./shell`、`./storage-port`；
 * - 按当前 catalog 中 `available` 且源码入口真实存在的实现，为 storage/client/host/buildPreset/deployTarget
 *   各槽位生成统一并集锚点（与本次选哪个实现无关 → 切换/回滚后 `deps/` 内容确定不变）。
 * 落盘交给标准 `installDependency({ kind: 'app-runtime' })`，自动产生版本无关镜像
 * `deps/app-runtime/entry/<key>.ts` 与 `kaiwu.deps.lock.json`，用 `verifyDependencies` 核验。
 * 包内自带 `package.json`（`exports` + `#kaiwu/*` `imports`），外部项目无需修改自己的 `package.json`。
 */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import type { ModelRealizationEntry } from '../public/contracts/model-system/src/index.ts';
import { installDependency, verifyDependencies, readLock, LOCK_FILE, LOCK_SCHEMA } from './platform-deps.ts';

export const APP_RUNTIME_DEP_NAME = 'app-runtime';
export const APP_RUNTIME_DEP_VERSION_PREFIX = 'deps/app-runtime/';

const SLOT_EXPORT_PREFIX: Readonly<Record<string, string>> = {
  storage: 'storage',
  client: 'client',
  host: 'host',
  buildPreset: 'build',
  deployTarget: 'deploy',
};

const FIXED_EXPORTS: Readonly<Record<string, string>> = {
  './renderers': './platform/app/renderers/index.ts',
  './render-modes': './platform/app/render-modes/index.ts',
  './shell': './platform/app/shell-adapters/index.ts',
  './storage-port': './platform/public/contracts/storage-port/src/index.ts',
};

const IMPORT_SPECIFIER_RE = /\b(?:import|export)\b[^'"]*?from\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\bimport\s*['"]([^'"]+)['"]/g;

export function repoVersion(repoRoot: string): string {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as { version?: string };
  if (typeof pkg.version !== 'string' || !pkg.version) throw new Error('repoRoot package.json is missing a version');
  return pkg.version;
}

function isSafeRepoRelPath(rel: string): boolean {
  if (!rel || rel.startsWith('/') || rel.includes('\\') || rel.includes('\0')) return false;
  return !rel.split('/').some((seg) => seg === '' || seg === '.' || seg === '..');
}

/** 计算给定导出表对应的 staging 目录内容（不落盘到项目，只写到 `out` 临时目录）。 */
export function buildTargetRuntimeStaging(out: string, repoRoot: string, catalog: readonly ModelRealizationEntry[]): { fileCount: number; exports: Record<string, string> } {
  const rootAbs = path.resolve(repoRoot);
  const exportsMap: Record<string, string> = { ...FIXED_EXPORTS };
  for (const entry of catalog) {
    if (entry.status !== 'available') continue;
    const prefix = SLOT_EXPORT_PREFIX[entry.slot];
    if (!prefix || !entry.id) continue;
    const targetRel = entry.entrypoint.replace(/^\.\//, '');
    if (!isSafeRepoRelPath(targetRel) || !targetRel.endsWith('.ts')) continue;
    if (!fs.existsSync(path.join(rootAbs, targetRel)) || !fs.statSync(path.join(rootAbs, targetRel)).isFile()) continue;
    exportsMap[`./${prefix}/${entry.id}`] = `./${targetRel}`;
  }
  // 排序保证 lock 与文件确定性
  const sortedExports = Object.fromEntries(Object.entries(exportsMap).sort(([a], [b]) => a.localeCompare(b)));

  const rootPkg = JSON.parse(fs.readFileSync(path.join(rootAbs, 'package.json'), 'utf8')) as { imports?: Record<string, unknown> };
  const rootImports = rootPkg.imports ?? {};
  const stagingImports: Record<string, string> = {};

  const resolveHashImport = (spec: string): { target: string; rel: string } => {
    const exact = rootImports[spec];
    if (typeof exact === 'string') return { target: exact, rel: exact.replace(/^\.\//, '') };
    for (const [key, value] of Object.entries(rootImports)) {
      if (!key.endsWith('*') || typeof value !== 'string') continue;
      const pre = key.slice(0, -1);
      if (!spec.startsWith(pre)) continue;
      const mapped = value.replace('*', spec.slice(pre.length));
      return { target: mapped, rel: mapped.replace(/^\.\//, '') };
    }
    throw new Error(`Cannot resolve #kaiwu import "${spec}" via repoRoot package.json imports`);
  };

  const resolveRelImport = (fromRel: string, spec: string): string => {
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
    const candidates = [
      base,
      base.replace(/\.js$/, '.ts'),
      base + '.ts',
      base + '/index.ts',
      base.replace(/\.js$/, '.ts') + '/index.ts',
    ];
    for (const c of candidates) {
      const abs = path.join(rootAbs, c);
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return c;
    }
    throw new Error(`Cannot resolve relative import "${spec}" from "${fromRel}" in runtime dependency closure`);
  };

  const collected = new Set<string>();
  const queue: string[] = Object.values(sortedExports).map((p) => p.slice(2));
  while (queue.length > 0) {
    const rel = queue.shift()!;
    if (collected.has(rel)) continue;
    if (!isSafeRepoRelPath(rel)) throw new Error(`Unsafe path in runtime closure: ${rel}`);
    const abs = path.join(rootAbs, rel);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new Error(`Missing file in runtime closure: ${rel}`);
    }
    collected.add(rel);
    if (!rel.endsWith('.ts')) continue;
    const text = fs.readFileSync(abs, 'utf8');
    for (const m of text.matchAll(IMPORT_SPECIFIER_RE)) {
      const spec = m[1] ?? m[2] ?? m[3];
      if (!spec || spec.startsWith('node:')) continue;
      if (spec.startsWith('#kaiwu/')) {
        const resolved = resolveHashImport(spec);
        stagingImports[spec] = resolved.target;
        queue.push(resolved.rel);
      } else if (spec.startsWith('.')) {
        queue.push(resolveRelImport(rel, spec));
      }
      // 其余为第三方 npm 包（react / vue / esbuild 等），由消费方项目自身 node_modules 提供
    }
  }

  const sortedImports = Object.fromEntries(Object.entries(stagingImports).sort(([a], [b]) => a.localeCompare(b)));
  fs.mkdirSync(out, { recursive: true });
  for (const rel of [...collected].sort()) {
    const dest = path.join(out, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(rootAbs, rel), dest);
  }
  const pkg = {
    name: '@kaiwu/app-runtime',
    version: repoVersion(rootAbs),
    private: true,
    type: 'module',
    exports: sortedExports,
    imports: sortedImports,
  };
  fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  return { fileCount: collected.size, exports: sortedExports };
}

function appRuntimeMatchesLock(projectDir: string, dirAbs: string): boolean {
  const lock = readLock(projectDir);
  const dep = lock.dependencies.find((d) => d.kind === 'app-runtime' && d.name === APP_RUNTIME_DEP_NAME);
  if (!dep || dep.files.length === 0) return false;
  // dep.path 形如 deps/app-runtime/<version>，dep.files 的 file.path 相对该版本目录；prev 目录内部布局与之相同
  const versionSub = dep.path.startsWith(APP_RUNTIME_DEP_VERSION_PREFIX) ? dep.path.slice(APP_RUNTIME_DEP_VERSION_PREFIX.length) : dep.version;
  for (const f of dep.files) {
    const fp = path.join(dirAbs, versionSub, f.path);
    if (!fs.existsSync(fp) || createHash('sha256').update(fs.readFileSync(fp)).digest('hex') !== f.sha256) return false;
  }
  return true;
}

/**
 * 恢复 deps/app-runtime 替换中途被 SIGKILL 打断遗留的 .app-runtime.prev-* 目录：
 * - Window A（live 已被移走、新 live 未落位）：把 prev 恢复回 live；
 * - Window B（新 live 已落位、锁文件未更新）：live 不匹配锁而 prev 匹配 → 用 prev 恢复 live；
 * - live 已匹配锁（仅清理 prev 时被中断）→ 安全删除 prev。
 */
export function recoverInterruptedRuntimeInstall(projectDir: string): readonly string[] {
  const depsDir = path.join(path.resolve(projectDir), 'deps');
  if (!fs.existsSync(depsDir)) return [];
  const liveDir = path.join(depsDir, 'app-runtime');
  const handled: string[] = [];
  const orphans = fs.readdirSync(depsDir)
    .filter((n) => n.startsWith('.app-runtime.prev-'))
    .filter((n) => fs.lstatSync(path.join(depsDir, n)).isDirectory() && !fs.lstatSync(path.join(depsDir, n)).isSymbolicLink())
    .sort();
  for (const name of orphans) {
    const prevDir = path.join(depsDir, name);
    if (!fs.existsSync(liveDir)) {
      fs.renameSync(prevDir, liveDir);
      handled.push(name);
      continue;
    }
    if (appRuntimeMatchesLock(projectDir, liveDir)) {
      fs.rmSync(prevDir, { recursive: true, force: true });
      handled.push(name);
      continue;
    }
    if (appRuntimeMatchesLock(projectDir, prevDir)) {
      fs.rmSync(liveDir, { recursive: true, force: true });
      fs.renameSync(prevDir, liveDir);
      handled.push(name);
      continue;
    }
    throw new Error(`Orphan runtime dependency backup ${name} and current deps/app-runtime both mismatch lock; refusing to guess.`);
  }
  return handled;
}

export function installTargetRuntimeDependency(input: {
  readonly projectDir: string;
  readonly repoRoot: string;
  readonly catalog: readonly ModelRealizationEntry[];
  readonly testOnlyBeforeLockWrite?: () => void;
}): { version: string; path: string; fileCount: number } {
  const projectDir = path.resolve(input.projectDir);
  const depsDir = path.join(projectDir, 'deps');
  fs.mkdirSync(depsDir, { recursive: true });
  recoverInterruptedRuntimeInstall(projectDir);

  const token = `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const stageRoot = path.join(depsDir, `.runtime-stage-${token}`);
  const prevDir = path.join(depsDir, `.app-runtime.prev-${token}`);
  const liveDir = path.join(depsDir, 'app-runtime');
  const lockPath = path.join(projectDir, LOCK_FILE);
  const prevLockBytes = fs.existsSync(lockPath) ? fs.readFileSync(lockPath) : null;
  let movedPrev = false;
  let committed = false;
  try {
    const version = repoVersion(input.repoRoot);
    fs.mkdirSync(stageRoot, { recursive: true });
    buildTargetRuntimeStaging(path.join(stageRoot, 'staging-source'), input.repoRoot, input.catalog);
    const installRoot = path.join(stageRoot, 'install-root');
    fs.mkdirSync(installRoot, { recursive: true });
    const installed = installDependency({
      projectDir: installRoot,
      name: APP_RUNTIME_DEP_NAME,
      kind: 'app-runtime',
      version,
      sourceDir: path.join(stageRoot, 'staging-source'),
    });
    const check = verifyDependencies(installRoot);
    if (!check.ok) throw new Error(`Staged app-runtime failed verifyDependencies: ${check.problems.join('; ')}`);

    const stagedAppDir = path.join(installRoot, 'deps', 'app-runtime');
    try {
      if (fs.existsSync(liveDir)) {
        fs.renameSync(liveDir, prevDir);
        movedPrev = true;
      }
      fs.renameSync(stagedAppDir, liveDir);

      input.testOnlyBeforeLockWrite?.();
      // 合并写锁文件（同版本同包替换，其余既有依赖保持不变），原子 rename
      const stagedLock = readLock(installRoot);
      const curLock = readLock(projectDir);
      const kept = curLock.dependencies.filter((d) => !(d.kind === 'app-runtime' && d.name === APP_RUNTIME_DEP_NAME));
      const nextLock = { schema: LOCK_SCHEMA, root: curLock.root, dependencies: [...kept, ...stagedLock.dependencies] };
      const lockTmp = path.join(projectDir, `${LOCK_FILE}.${token}.tmp`);
      fs.writeFileSync(lockTmp, JSON.stringify(nextLock, null, 2) + '\n', 'utf8');
      fs.renameSync(lockTmp, lockPath);
    } catch (commitErr) {
      // 普通异常回滚：恢复旧 liveDir 与旧锁文件；prevDir 在成功恢复前不删，绝不让 finally 误删唯一副本
      if (fs.existsSync(liveDir)) fs.rmSync(liveDir, { recursive: true, force: true });
      if (movedPrev && fs.existsSync(prevDir)) fs.renameSync(prevDir, liveDir);
      movedPrev = false;
      if (prevLockBytes !== null) {
        const rbTmp = path.join(projectDir, `${LOCK_FILE}.${token}.rollback.tmp`);
        fs.writeFileSync(rbTmp, prevLockBytes);
        fs.renameSync(rbTmp, lockPath);
      } else if (fs.existsSync(lockPath)) {
        fs.unlinkSync(lockPath);
      }
      throw commitErr;
    }

    committed = true;
    if (movedPrev && fs.existsSync(prevDir)) fs.rmSync(prevDir, { recursive: true, force: true });
    return { version: installed.version, path: installed.path, fileCount: installed.files.length };
  } finally {
    fs.rmSync(stageRoot, { recursive: true, force: true });
    if (committed && fs.existsSync(prevDir)) fs.rmSync(prevDir, { recursive: true, force: true });
  }
}
