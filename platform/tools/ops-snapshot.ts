/**
 * 本地数据快照与回滚（零第三方依赖）：备份、校验恢复、恢复前自动留回滚点。
 * 生产部署与真实客户数据迁移不在此工具职责内，需单独授权。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const toPosix = (p: unknown): string => String(p).split(path.sep).join('/');

function listFiles(dir: string, base: string = dir): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(abs, base));
    else if (entry.isFile()) out.push(toPosix(path.relative(base, abs)));
  }
  return out;
}

function sha256(file: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function copyTree(source: string, target: string): void {
  if (!fs.existsSync(source)) return;
  fs.mkdirSync(target, { recursive: true });
  for (const rel of listFiles(source)) {
    const dest = path.join(target, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(source, rel), dest);
  }
}

function snapshotDataDir(dataDir: string, destDir: string): void {
  fs.rmSync(destDir, { recursive: true, force: true });
  copyTree(dataDir, path.join(destDir, 'data'));
}

export interface SnapshotFileEntry {
  path: string;
  sha256: string;
  bytes: number;
}

export interface SnapshotMeta {
  kind: string;
  label: string;
  createdAt: string;
  source: string;
}

export interface SnapshotManifest extends SnapshotMeta {
  schema: string;
  files: SnapshotFileEntry[];
}

function manifestFor(snapshotDir: string, meta: SnapshotMeta): SnapshotManifest {
  const dataDir = path.join(snapshotDir, 'data');
  return {
    schema: 'kaiwu.local-snapshot/1',
    ...meta,
    files: listFiles(dataDir).map((rel) => ({ path: rel, sha256: sha256(path.join(dataDir, rel)), bytes: fs.statSync(path.join(dataDir, rel)).size })),
  };
}

export interface BackupOptions {
  dataDir?: string | undefined;
  backupsRoot?: string | undefined;
  label?: string | undefined;
  now?: Date | undefined;
}

export function backupData({ dataDir, backupsRoot, label = 'manual', now = new Date() }: BackupOptions = {}): { snapshotDir: string; manifest: SnapshotManifest } {
  if (!dataDir) throw new Error('缺少 dataDir');
  if (!backupsRoot) throw new Error('缺少 backupsRoot');
  if (!fs.existsSync(dataDir)) throw new Error(`数据目录不存在：${dataDir}`);
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const snapshotDir = path.join(path.resolve(backupsRoot), `${stamp}-${label}`);
  if (fs.existsSync(snapshotDir)) throw new Error(`快照目录已存在：${snapshotDir}`);
  snapshotDataDir(dataDir, snapshotDir);
  const manifest = manifestFor(snapshotDir, { kind: 'backup', label, createdAt: now.toISOString(), source: toPosix(path.resolve(dataDir)) });
  fs.writeFileSync(path.join(snapshotDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return { snapshotDir, manifest };
}

export function verifySnapshot(snapshotDir: string): { ok: boolean; failures: string[]; manifest: SnapshotManifest } {
  const manifestFile = path.join(snapshotDir, 'manifest.json');
  if (!fs.existsSync(manifestFile)) throw new Error(`缺少快照清单：${manifestFile}`);
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as SnapshotManifest;
  const dataDir = path.join(snapshotDir, 'data');
  const failures: string[] = [];
  for (const file of manifest.files ?? []) {
    const abs = path.join(dataDir, file.path);
    if (!fs.existsSync(abs)) failures.push(`缺少文件：${file.path}`);
    else if (sha256(abs) !== file.sha256) failures.push(`摘要不符：${file.path}`);
  }
  return { ok: failures.length === 0, failures, manifest };
}

export interface RestoreOptions {
  dataDir?: string | undefined;
  snapshotDir?: string | undefined;
  now?: Date | undefined;
}

export function restoreData({ dataDir, snapshotDir, now = new Date() }: RestoreOptions = {}): { dataDir: string; restoredFrom: string; rollbackDir: string | null } {
  if (!dataDir) throw new Error('缺少 dataDir');
  if (!snapshotDir) throw new Error('缺少 snapshotDir');
  const verified = verifySnapshot(snapshotDir);
  if (!verified.ok) throw new Error(`快照校验失败：${verified.failures.join('；')}`);
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const backupRoot = path.join(path.dirname(path.resolve(snapshotDir)), 'pre-restore');
  let rollbackDir: string | null = null;
  if (fs.existsSync(dataDir) && listFiles(dataDir).length) {
    rollbackDir = path.join(backupRoot, stamp);
    snapshotDataDir(dataDir, rollbackDir);
    const manifest = manifestFor(rollbackDir, { kind: 'pre-restore', label: 'before-restore', createdAt: now.toISOString(), source: toPosix(path.resolve(dataDir)) });
    fs.writeFileSync(path.join(rollbackDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  }
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(dataDir, { recursive: true });
  copyTree(path.join(snapshotDir, 'data'), dataDir);
  return { dataDir: path.resolve(dataDir), restoredFrom: path.resolve(snapshotDir), rollbackDir };
}

export interface SnapshotListing {
  dir: string;
  name: string;
  kind: string | undefined;
  label: string | undefined;
  createdAt: string | undefined;
  files: number;
}

export function listSnapshots(backupsRoot: string): SnapshotListing[] {
  const root = path.resolve(backupsRoot);
  if (!fs.existsSync(root)) return [];
  const out: SnapshotListing[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(root, entry.name);
    const manifestFile = path.join(dir, 'manifest.json');
    if (!fs.existsSync(manifestFile)) continue;
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as Partial<SnapshotManifest>;
      out.push({ dir, name: entry.name, kind: manifest.kind, label: manifest.label, createdAt: manifest.createdAt, files: manifest.files?.length ?? 0 });
    } catch {
      // 跳过损坏快照
    }
  }
  return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

function main(argv: string[] = process.argv.slice(2)): number {
  const flag = (name: string, fallback?: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
  };
  if (argv.includes('--list')) {
    const root = flag('--list');
    if (!root) throw new Error('--list 缺少备份根');
    for (const s of listSnapshots(root)) console.log(`${s.name}  ${s.kind}  ${s.files} files  ${s.createdAt}`);
    return 0;
  }
  if (argv.includes('--backup')) {
    const dataDir = flag('--backup');
    if (!dataDir) throw new Error('--backup 缺少数据目录');
    const backupsRoot = flag('--to', path.resolve(dataDir, '../../.local/backups'));
    const result = backupData({ dataDir, backupsRoot, label: flag('--label', 'manual') });
    console.log(`[ops-snapshot] 已备份 ${result.snapshotDir}：${result.manifest.files.length} 个文件`);
    return 0;
  }
  if (argv.includes('--restore')) {
    const result = restoreData({ dataDir: flag('--data'), snapshotDir: flag('--restore') });
    console.log(`[ops-snapshot] 已恢复 ${result.restoredFrom} → ${result.dataDir}`);
    if (result.rollbackDir) console.log(`[ops-snapshot] 回滚点：${result.rollbackDir}（node platform/tools/ops-snapshot.ts --restore ${result.rollbackDir} --data ${result.dataDir}）`);
    return 0;
  }
  console.log('用法：');
  console.log('  node platform/tools/ops-snapshot.ts --backup <数据目录> [--to <备份根>] [--label <标签>]');
  console.log('  node platform/tools/ops-snapshot.ts --restore <快照目录> --data <数据目录>');
  console.log('  node platform/tools/ops-snapshot.ts --list <备份根>');
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`[ops-snapshot] 错误：${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
