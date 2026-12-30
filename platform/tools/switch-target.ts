#!/usr/bin/env node
/**
 * TargetConfig 受控骨架切换 Node 执行器与 CLI。
 *
 * CLI:
 *   node platform/tools/switch-target.ts --project <dir> --config <target-config.json> [--dry-run] [--catalog <catalog.json>]
 *
 * 安全与原子预检保证：
 * - 先读取旧 manifest 并在纯内存完成 schema 校验、resolveTargetConfig、组合表校验与全部骨架渲染；
 * - 预检失败（REALIZATION_RESERVED / REALIZATION_UNKNOWN / TARGET_CONFIG_INVALID 等）在碰磁盘前直接抛出，0 文件改动；
 * - 只写 `<project>/.kaiwu/generated/` 内计划文件与 `<project>/.kaiwu/model-controlled-manifest.json`；
 * - 文件所有权由上一份 manifest 的 SHA-256 决定（首行标记只是必要条件之一）：哈希不一致拒绝覆盖、删除跳过；
 * - 非 dry-run 全程持有项目级排他锁（.kaiwu/switch.lock，死进程残留锁自动接管），落盘先全量 staging 再提交、manifest 最后原子替换；
 * - 提交中途任何异常自动按字节备份回滚（含旧 manifest），不把半套配置留在项目里。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { APP_SHAPES } from '../app/app-shapes/index.ts';
import type { ModelRealizationEntry, TargetConfig } from '../public/contracts/model-system/src/index.ts';
import { collectRealizationCatalog } from './discover-model-realizations.ts';
import {
  CONTROLLED_DIR,
  CONTROLLED_FILE_MARKER,
  CONTROLLED_MANIFEST_REL_PATH,
  MODEL_CONTROLLED_MANIFEST_SCHEMA,
  TargetSwitchError,
  assertSafeControlledPath,
  createAppShapeCombinationChecker,
  createControlledManifest,
  planTargetSwitch,
} from '../model/registry/switch.ts';
import type {
  ModelControlledManifest,
  ModelControlledManifestFile,
  SkeletonModuleSpecifiers,
} from '../model/registry/switch.ts';

const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export interface ApplyTargetSwitchOptions {
  readonly projectDir: string;
  readonly targetConfig: unknown;
  readonly repoRoot?: string;
  readonly catalog?: readonly ModelRealizationEntry[];
  readonly protectedPaths?: readonly string[];
  readonly dryRun?: boolean;
  readonly checkCombination?: Parameters<typeof planTargetSwitch>[0]['checkCombination'];
  readonly moduleSpecifiers?: Partial<SkeletonModuleSpecifiers>;
  /** 仅测试故障注入用：提交阶段完成第 N 个文件替换后抛错，验证回滚还原（正常调用不传）。 */
  readonly testOnlyFailAfterCommitStep?: number;
}

export interface ApplyTargetSwitchResult {
  readonly ok: true;
  readonly dryRun: boolean;
  readonly projectDir: string;
  readonly manifestPath: string;
  readonly targetConfig: TargetConfig;
  readonly writtenPaths: readonly string[];
  readonly unchangedPaths: readonly string[];
  readonly deletedPaths: readonly string[];
  readonly skippedDeletes: readonly string[];
  readonly manifest: ModelControlledManifest;
}

export function sha256Text(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function sha256Buffer(content: Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

const SWITCH_LOCK_REL_PATH = '.kaiwu/switch.lock';

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** 获取项目级排他锁；死进程遗留锁安全接管，活进程或状态不明的锁明确拒绝并发切换。返回释放函数。 */
function acquireSwitchLock(projectDir: string, token: string): () => void {
  const lockAbs = path.join(projectDir, SWITCH_LOCK_REL_PATH);
  fs.mkdirSync(path.dirname(lockAbs), { recursive: true });
  const payload = JSON.stringify({ pid: process.pid, token, startedAt: new Date().toISOString() });
  const tryAcquire = (): boolean => {
    try {
      const fd = fs.openSync(lockAbs, 'wx');
      try {
        fs.writeFileSync(fd, payload, 'utf8');
      } finally {
        fs.closeSync(fd);
      }
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EEXIST') return false;
      throw err;
    }
  };
  if (!tryAcquire()) {
    let holderPid = 0;
    let holderAlive = true;
    try {
      const raw = JSON.parse(fs.readFileSync(lockAbs, 'utf8')) as { pid?: unknown };
      holderPid = typeof raw.pid === 'number' ? raw.pid : 0;
      holderAlive = holderPid > 0 ? isPidAlive(holderPid) : true;
    } catch {
      holderAlive = true; // 锁内容暂不可读时保守视为有进程持有
    }
    if (holderAlive) {
      throw new TargetSwitchError('CONCURRENT_SWITCH_IN_PROGRESS', [{
        code: 'CONCURRENT_SWITCH_IN_PROGRESS',
        message: `Another target switch is running on this project (pid=${holderPid || 'unknown'}). Refusing concurrent writes; 0 files changed.`,
      }]);
    }
    try { fs.unlinkSync(lockAbs); } catch { /* ignore race with another cleaner */ }
    if (!tryAcquire()) {
      throw new TargetSwitchError('CONCURRENT_SWITCH_IN_PROGRESS', [{
        code: 'CONCURRENT_SWITCH_IN_PROGRESS',
        message: 'Lock was re-acquired by another process while reclaiming a stale lock; 0 files changed.',
      }]);
    }
  }
  return () => {
    try {
      const cur = JSON.parse(fs.readFileSync(lockAbs, 'utf8')) as { token?: string };
      if (cur.token === token) fs.unlinkSync(lockAbs);
    } catch { /* already removed */ }
  };
}

export function loadCatalogEntries(repoRoot: string): ModelRealizationEntry[] {
  return collectRealizationCatalog(repoRoot).items.map((item) => item.realization);
}

function readManifestFromDisk(projectDir: string): unknown {
  const manifestAbs = path.join(projectDir, CONTROLLED_MANIFEST_REL_PATH);
  if (!fs.existsSync(manifestAbs)) return undefined;
  let text: string;
  try {
    text = fs.readFileSync(manifestAbs, 'utf8');
  } catch (err) {
    throw new TargetSwitchError('MANIFEST_INVALID', [{ code: 'MANIFEST_INVALID', message: `Cannot read existing manifest: ${String(err)}` }]);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (err) {
    throw new TargetSwitchError('MANIFEST_INVALID', [{ code: 'MANIFEST_INVALID', message: `Manifest is not valid JSON: ${String(err)}` }]);
  }
}

function removeEmptyDirsUpTo(startDir: string, stopDir: string): void {
  let current = startDir;
  const stop = path.resolve(stopDir);
  while (path.resolve(current) !== stop && path.resolve(current).startsWith(stop + path.sep)) {
    try {
      fs.rmdirSync(current);
    } catch {
      return;
    }
    current = path.dirname(current);
  }
}

function toPosix(p: string): string {
  return p.replace(/\\/g, '/');
}

/**
 * 检查受控目录链路上是否有符号链接（含悬空符号链接），以及计划写入的文件是否已被人为替换成「无受控标记」的普通文件。
 * 任一命中即抛 CONTROLLED_PATH_FORBIDDEN，绝不顺着符号链接写进业务目录或覆盖人工文件。
 */
export function assertControlledTreeSafe(projectDir: string, writeRelPaths: readonly string[]): void {
  const fail = (rel: string, reason: string): never => {
    throw new TargetSwitchError('CONTROLLED_PATH_FORBIDDEN', [{ code: 'CONTROLLED_PATH_FORBIDDEN', message: `Unsafe controlled target "${rel}": ${reason}` }]);
  };
  const lstatOrNull = (abs: string): fs.Stats | null => {
    try {
      return fs.lstatSync(abs);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  };
  const checkPath = (rel: string): void => {
    const parts = rel.split('/').filter(Boolean);
    let current = projectDir;
    for (let i = 0; i < parts.length; i++) {
      current = path.join(current, parts[i]!);
      const st = lstatOrNull(current);
      if (!st) continue;
      if (st.isSymbolicLink()) fail(rel, `symbolic link segment is forbidden: ${parts.slice(0, i + 1).join('/')}`);
      if (i < parts.length - 1 && !st.isDirectory()) fail(rel, `path segment is not a directory: ${parts.slice(0, i + 1).join('/')}`);
      if (i === parts.length - 1 && !st.isFile()) fail(rel, 'existing target is not a regular file');
    }
  };
  checkPath(SWITCH_LOCK_REL_PATH);
  for (const rel of writeRelPaths) checkPath(rel);
}

/** 纯内存预检 + 受控落盘。预检任何失败都发生在第一次写盘之前。 */
export function applyTargetSwitch(options: ApplyTargetSwitchOptions): ApplyTargetSwitchResult {
  const projectDir = path.resolve(options.projectDir);
  if (!fs.existsSync(projectDir) || !fs.statSync(projectDir).isDirectory()) {
    throw new Error(`Project directory does not exist or is not a directory: ${projectDir}`);
  }
  const repoRoot = path.resolve(options.repoRoot ?? DEFAULT_REPO_ROOT);
  const repoRootPosix = toPosix(repoRoot);
  const defaultSpecifiers: SkeletonModuleSpecifiers = {
    renderers: `${repoRootPosix}/platform/app/renderers/index.ts`,
    renderModes: `${repoRootPosix}/platform/app/render-modes/index.ts`,
    repoRoot: repoRootPosix,
  };
  const moduleSpecifiers: SkeletonModuleSpecifiers = { ...defaultSpecifiers, ...options.moduleSpecifiers };
  const protectedPaths = options.protectedPaths ?? ['src/domain', 'src/business'];
  const dryRun = options.dryRun ?? false;

  const token = `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const releaseLock = dryRun ? null : acquireSwitchLock(projectDir, token);
  try {
    // 锁内重新读取 manifest 与计算规划：若等待锁期间别的切换已提交，这里拿到的是最新状态
    const previousManifestRaw = readManifestFromDisk(projectDir);
    const catalog = options.catalog ?? loadCatalogEntries(repoRoot);
    const checkCombination = options.checkCombination ?? createAppShapeCombinationChecker(Object.values(APP_SHAPES));

    // —— 以下为纯内存预检，任何失败直接抛 TargetSwitchError，绝不写盘 ——
    const plan = planTargetSwitch({
      targetConfig: options.targetConfig,
      catalog,
      previousManifest: previousManifestRaw,
      protectedPaths,
      checkCombination,
      moduleSpecifiers,
    });
    for (const f of plan.files) assertSafeControlledPath(f.path, protectedPaths);
    for (const p of plan.deletePaths) assertSafeControlledPath(p, protectedPaths);

    // —— 文件系统路径形状安全预检（同样在任何写盘之前完成，失败零写入）——
    assertControlledTreeSafe(projectDir, [
      ...plan.files.map((f) => f.path),
      ...plan.deletePaths,
      CONTROLLED_MANIFEST_REL_PATH,
    ]);

    const manifestFiles: ModelControlledManifestFile[] = plan.files
      .map((f) => ({ path: f.path, sha256: sha256Text(f.content) }))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const manifest = createControlledManifest(plan.targetConfig, manifestFiles);

    // —— 所有权核验（以旧 manifest 登记的 SHA-256 为准，首行标记只是必要条件）——
    const manifestSha = new Map((plan.previousManifest?.files ?? []).map((f) => [f.path, f.sha256]));
    const writtenPaths: string[] = [];
    const unchangedPaths: string[] = [];
    for (const f of plan.files) {
      const abs = path.join(projectDir, f.path);
      if (!fs.existsSync(abs)) {
        writtenPaths.push(f.path);
        continue;
      }
      const buf = fs.readFileSync(abs);
      const text = buf.toString('utf8');
      if (text === f.content) {
        unchangedPaths.push(f.path);
        continue;
      }
      const expectedSha = manifestSha.get(f.path);
      if (expectedSha === undefined || !text.startsWith(`${CONTROLLED_FILE_MARKER}\n`)) {
        throw new TargetSwitchError('CONTROLLED_PATH_FORBIDDEN', [{
          code: 'CONTROLLED_PATH_FORBIDDEN',
          message: `Refusing to overwrite unregistered file not owned by manifest: ${f.path} (0 files changed).`,
        }]);
      }
      if (expectedSha !== sha256Buffer(buf)) {
        throw new TargetSwitchError('CONTROLLED_FILE_MODIFIED', [{
          code: 'CONTROLLED_FILE_MODIFIED',
          message: `Controlled file ${f.path} was modified after the last switch (sha256 mismatch); refusing to overwrite your edits (0 files changed).`,
        }]);
      }
      writtenPaths.push(f.path);
    }

    const deletedPaths: string[] = [];
    const skippedDeletes: string[] = [];
    for (const rel of plan.deletePaths) {
      const abs = path.join(projectDir, rel);
      if (!fs.existsSync(abs)) {
        deletedPaths.push(rel);
        continue;
      }
      const buf = fs.readFileSync(abs);
      // 哈希或首行标记对不上（含人工修改过但仍保留标记）一律保留不删
      if (!buf.toString('utf8').startsWith(`${CONTROLLED_FILE_MARKER}\n`) || manifestSha.get(rel) !== sha256Buffer(buf)) {
        skippedDeletes.push(rel);
        continue;
      }
      deletedPaths.push(rel);
    }

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        projectDir,
        manifestPath: CONTROLLED_MANIFEST_REL_PATH,
        targetConfig: plan.targetConfig,
        writtenPaths: [...writtenPaths].sort(),
        unchangedPaths: [...unchangedPaths].sort(),
        deletedPaths: [...deletedPaths],
        skippedDeletes: [...skippedDeletes],
        manifest,
      };
    }

    // —— 事务式提交：先备份原字节 + 全量 staging，再替换；任一失败自动回滚 ——
    const touchedRelPaths = [...new Set([...writtenPaths, ...deletedPaths, CONTROLLED_MANIFEST_REL_PATH])];
    const backup = new Map<string, Buffer | null>();
    for (const rel of touchedRelPaths) {
      const abs = path.join(projectDir, rel);
      backup.set(rel, fs.existsSync(abs) ? fs.readFileSync(abs) : null);
    }
    const stagedTmpPaths: { tmpAbs: string; abs: string }[] = [];
    let committedSteps = 0;
    const tick = (): void => {
      committedSteps += 1;
      if (options.testOnlyFailAfterCommitStep !== undefined && committedSteps === options.testOnlyFailAfterCommitStep) {
        throw new Error(`Simulated target switch commit failure after step ${committedSteps} (injected by test)`);
      }
    };
    try {
      for (const f of plan.files) {
        if (unchangedPaths.includes(f.path)) continue;
        const abs = path.join(projectDir, f.path);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        const tmpAbs = `${abs}.stage-${token}.tmp`;
        fs.writeFileSync(tmpAbs, f.content, 'utf8');
        stagedTmpPaths.push({ tmpAbs, abs });
      }
      for (const { tmpAbs, abs } of stagedTmpPaths) {
        fs.renameSync(tmpAbs, abs);
        tick();
      }
      for (const rel of deletedPaths) {
        const abs = path.join(projectDir, rel);
        if (fs.existsSync(abs)) {
          fs.unlinkSync(abs);
          removeEmptyDirsUpTo(path.dirname(abs), path.join(projectDir, CONTROLLED_DIR));
        }
        tick();
      }
      const manifestAbs = path.join(projectDir, CONTROLLED_MANIFEST_REL_PATH);
      fs.mkdirSync(path.dirname(manifestAbs), { recursive: true });
      const tmpManifest = `${manifestAbs}.stage-${token}.tmp`;
      fs.writeFileSync(tmpManifest, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
      fs.renameSync(tmpManifest, manifestAbs);
      tick();
    } catch (commitErr) {
      // 回滚：恢复原文件原字节与旧 manifest；删除本次新建的文件；清掉临时文件
      for (const [rel, orig] of backup) {
        const abs = path.join(projectDir, rel);
        try {
          if (orig === null) {
            if (fs.existsSync(abs)) fs.rmSync(abs, { force: true });
          } else {
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            const rtmp = `${abs}.rollback-${token}.tmp`;
            fs.writeFileSync(rtmp, orig);
            fs.renameSync(rtmp, abs);
          }
        } catch { /* 尽力回滚其余文件 */ }
      }
      for (const { tmpAbs } of stagedTmpPaths) {
        if (fs.existsSync(tmpAbs)) {
          try { fs.rmSync(tmpAbs, { force: true }); } catch { /* ignore */ }
        }
      }
      throw commitErr;
    }

    return {
      ok: true,
      dryRun,
      projectDir,
      manifestPath: CONTROLLED_MANIFEST_REL_PATH,
      targetConfig: plan.targetConfig,
      writtenPaths: [...writtenPaths].sort(),
      unchangedPaths: [...unchangedPaths].sort(),
      deletedPaths: [...deletedPaths],
      skippedDeletes: [...skippedDeletes],
      manifest,
    };
  } finally {
    if (releaseLock) releaseLock();
  }
}
function flagValue(args: readonly string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx < 0) return undefined;
  const value = args[idx + 1];
  if (!value || value.startsWith('--')) throw new Error(`${flag} requires a value`);
  return value;
}

function main(): void {
  const args = process.argv.slice(2);
  try {
    const projectDir = flagValue(args, '--project');
    const configPath = flagValue(args, '--config');
    if (!projectDir || !configPath) {
      throw new Error('Usage: node platform/tools/switch-target.ts --project <dir> --config <json> [--dry-run] [--catalog <catalog.json>]');
    }
    const dryRun = args.includes('--dry-run');
    const catalogPath = flagValue(args, '--catalog');
    let catalog: readonly ModelRealizationEntry[] | undefined;
    if (catalogPath) {
      const parsed = JSON.parse(fs.readFileSync(path.resolve(catalogPath), 'utf8')) as { items?: { realization: ModelRealizationEntry }[] };
      if (!Array.isArray(parsed.items)) throw new Error(`Invalid catalog file: ${catalogPath}`);
      catalog = parsed.items.map((item) => item.realization);
    }
    const targetConfig = JSON.parse(fs.readFileSync(path.resolve(configPath), 'utf8')) as unknown;
    const result = applyTargetSwitch({
      projectDir,
      targetConfig,
      dryRun,
      ...(catalog ? { catalog } : {}),
    });
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } catch (err) {
    const payload = err instanceof TargetSwitchError
      ? { ok: false, code: err.code, issues: err.issues }
      : { ok: false, code: 'SWITCH_TARGET_FAILED', message: err instanceof Error ? err.message : String(err) };
    process.stderr.write(JSON.stringify(payload, null, 2) + '\n');
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
