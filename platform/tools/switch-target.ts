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
 * - 只删旧受控清单登记且首行仍带受控标记的废弃受控文件；业务源码与未登记文件永不写入或删除。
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

  const manifestFiles: ModelControlledManifestFile[] = plan.files
    .map((f) => ({ path: f.path, sha256: sha256Text(f.content) }))
    .sort((a, b) => a.path.localeCompare(b.path));
  const manifest = createControlledManifest(plan.targetConfig, manifestFiles);

  // —— 预检通过后才开始文件系统差异计算与落盘 ——
  const writtenPaths: string[] = [];
  const unchangedPaths: string[] = [];
  for (const f of plan.files) {
    const abs = path.join(projectDir, f.path);
    if (fs.existsSync(abs) && fs.readFileSync(abs, 'utf8') === f.content) {
      unchangedPaths.push(f.path);
    } else {
      writtenPaths.push(f.path);
    }
  }

  const deletedPaths: string[] = [];
  const skippedDeletes: string[] = [];
  for (const rel of plan.deletePaths) {
    const abs = path.join(projectDir, rel);
    if (!fs.existsSync(abs)) {
      deletedPaths.push(rel);
      continue;
    }
    // 二次保护：旧受控文件若已被外部替换成非受控标记文件，绝不删除。
    const current = fs.readFileSync(abs, 'utf8');
    if (!current.startsWith(`${CONTROLLED_FILE_MARKER}\n`)) {
      skippedDeletes.push(rel);
      continue;
    }
    deletedPaths.push(rel);
  }

  if (!dryRun) {
    for (const f of plan.files) {
      if (unchangedPaths.includes(f.path)) continue;
      const abs = path.join(projectDir, f.path);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, f.content, 'utf8');
    }
    for (const rel of deletedPaths) {
      const abs = path.join(projectDir, rel);
      if (fs.existsSync(abs)) {
        fs.unlinkSync(abs);
        removeEmptyDirsUpTo(path.dirname(abs), path.join(projectDir, CONTROLLED_DIR));
      }
    }
    const manifestAbs = path.join(projectDir, CONTROLLED_MANIFEST_REL_PATH);
    fs.mkdirSync(path.dirname(manifestAbs), { recursive: true });
    const tmpManifest = `${manifestAbs}.${process.pid}.tmp`;
    fs.writeFileSync(tmpManifest, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    fs.renameSync(tmpManifest, manifestAbs);
  }

  return {
    ok: true,
    dryRun,
    projectDir,
    manifestPath: CONTROLLED_MANIFEST_REL_PATH,
    targetConfig: plan.targetConfig,
    writtenPaths: writtenPaths.sort(),
    unchangedPaths: unchangedPaths.sort(),
    deletedPaths,
    skippedDeletes,
    manifest,
  };
}

export { CONTROLLED_MANIFEST_REL_PATH, CONTROLLED_DIR, MODEL_CONTROLLED_MANIFEST_SCHEMA };
export type { ModelControlledManifest };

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
