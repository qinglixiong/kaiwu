#!/usr/bin/env node
/**
 * 平台发布版本清单（`kaiwu.release/1`）：把资产版本、Profile 版本与模板摘要聚合到一个平台版本下。
 *
 * 用法：
 *   node platform/tools/release-manifest.ts            # 打印当前应得清单（只读）
 *   node platform/tools/release-manifest.ts --check    # 与 platform/releases/manifest.json 比对，不一致退出码 1
 *   node platform/tools/release-manifest.ts --write    # 重算并写入（唯一写入路径，不手改该文件）
 *
 * 资产仍是各自 SemVer；平台版本只做聚合与摘要，不覆盖资产版本。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { digestDirectory } from './copy-asset/core.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../..');
export const MANIFEST_PATH = path.join(REPO_ROOT, 'platform/releases/manifest.json');
export const RELEASE_SCHEMA = 'kaiwu.release/1';

const VERSION_LIST = path.join(REPO_ROOT, 'platform/governance/standards/资产版本清单.json');
const PROFILES_ROOT = path.join(REPO_ROOT, 'platform/scaffold-profiles');
const PROFILE_LOCK = path.join(PROFILES_ROOT, 'profile.lock.json');
const TEMPLATES_ROOT = path.join(REPO_ROOT, 'templates');
const ROOT_PACKAGE = path.join(REPO_ROOT, 'package.json');
const CLI_PACKAGE = path.join(REPO_ROOT, 'tooling/workspace/manager/publish/package.json');

export interface ReleaseAsset {
  asset: string;
  version: string;
  sha256: string;
}

export interface ReleaseProfile {
  id: string;
  version: string;
  templateVersion: string;
  semanticDigest: string | null;
}

export interface ReleaseManifest {
  schema: string;
  version: string;
  cliVersion: string;
  generatedAt: string;
  templatesSha256: string;
  assets: ReleaseAsset[];
  profiles: ReleaseProfile[];
  resourceDigest: string;
}

interface VersionListEntry {
  asset: string;
  version: string;
  source: string;
}

/** 模板摘要只覆盖源文件：忽略 gitignore 的构建产物，保证本地工作区与干净 CI checkout 得到同一摘要。 */
const TEMPLATE_IGNORED_BUILD_OUTPUT = new Set(['dist', 'build', 'out', 'coverage']);
export function digestTemplatesDirectory(root: string): string {
  return digestDirectory(root, {
    ignore: (name) => TEMPLATE_IGNORED_BUILD_OUTPUT.has(name) || name.endsWith('.tsbuildinfo'),
  }).sha256;
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** 纯计算：不写盘，`--check` 与 `--write` 共用同一事实来源。 */
export function buildReleaseManifest(generatedAt = new Date().toISOString()): ReleaseManifest {
  const rootPkg = readJson<{ version?: string }>(ROOT_PACKAGE);
  const cliPkg = readJson<{ version?: string }>(CLI_PACKAGE);
  const version = rootPkg.version ?? '0.0.0';
  const cliVersion = cliPkg.version ?? '0.0.0';

  const list = readJson<{ entries: VersionListEntry[] }>(VERSION_LIST);
  const assets: ReleaseAsset[] = list.entries
    .map((entry) => ({
      asset: entry.asset,
      version: entry.version,
      sha256: digestDirectory(path.join(REPO_ROOT, entry.source)).sha256,
    }))
    .sort((a, b) => (a.asset < b.asset ? -1 : a.asset > b.asset ? 1 : 0));

  const lock = fs.existsSync(PROFILE_LOCK)
    ? readJson<{ profiles?: Record<string, { semanticDigest?: string }> }>(PROFILE_LOCK)
    : { profiles: {} };
  const profiles: ReleaseProfile[] = fs
    .readdirSync(PROFILES_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const profile = readJson<{ id?: string; version?: string; templateVersion?: string }>(
        path.join(PROFILES_ROOT, entry.name, 'profile.json'),
      );
      return {
        id: profile.id ?? entry.name,
        version: profile.version ?? '0.0.0',
        templateVersion: profile.templateVersion ?? '0.0.0',
        semanticDigest: lock.profiles?.[entry.name]?.semanticDigest ?? null,
      };
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const templatesSha256 = digestTemplatesDirectory(TEMPLATES_ROOT);
  const resourceDigest = sha256(
    JSON.stringify({
      version,
      cliVersion,
      templatesSha256,
      assets: assets.map((a) => [a.asset, a.version, a.sha256]),
      profiles: profiles.map((p) => [p.id, p.version, p.templateVersion, p.semanticDigest]),
    }),
  );

  return {
    schema: RELEASE_SCHEMA,
    version,
    cliVersion,
    generatedAt,
    templatesSha256,
    assets,
    profiles,
    resourceDigest,
  };
}

/** 比对忽略 `generatedAt`，并给出可读差异。 */
export function diffReleaseManifests(actual: ReleaseManifest, expected: ReleaseManifest): string[] {
  const problems: string[] = [];
  if (actual.schema !== expected.schema) problems.push(`schema：${String(actual.schema)} ≠ ${expected.schema}`);
  if (actual.version !== expected.version) problems.push(`version：${actual.version} ≠ ${expected.version}`);
  if (actual.cliVersion !== expected.cliVersion) problems.push(`cliVersion：${actual.cliVersion} ≠ ${expected.cliVersion}`);
  if (actual.templatesSha256 !== expected.templatesSha256) problems.push('templatesSha256 不一致（模板内容变了）');
  if (actual.resourceDigest !== expected.resourceDigest) problems.push('resourceDigest 不一致');
  const byAsset = new Map(actual.assets.map((entry) => [entry.asset, entry]));
  for (const entry of expected.assets) {
    const had = byAsset.get(entry.asset);
    if (!had) problems.push(`资产缺失：${entry.asset}`);
    else if (had.version !== entry.version) problems.push(`资产版本：${entry.asset} ${had.version} ≠ ${entry.version}`);
    else if (had.sha256 !== entry.sha256) problems.push(`资产摘要：${entry.asset} 内容变了`);
    byAsset.delete(entry.asset);
  }
  for (const extra of byAsset.keys()) problems.push(`多出未登记资产：${extra}`);
  const profiles = new Map(actual.profiles.map((entry) => [entry.id, entry]));
  for (const entry of expected.profiles) {
    const had = profiles.get(entry.id);
    if (!had) problems.push(`Profile 缺失：${entry.id}`);
    else if (had.version !== entry.version || had.templateVersion !== entry.templateVersion) {
      problems.push(`Profile 版本：${entry.id} ${had.version}/${had.templateVersion} ≠ ${entry.version}/${entry.templateVersion}`);
    } else if (had.semanticDigest !== entry.semanticDigest) problems.push(`Profile 语义摘要：${entry.id} 不一致`);
    profiles.delete(entry.id);
  }
  for (const extra of profiles.keys()) problems.push(`多出未登记 Profile：${extra}`);
  return problems;
}

export function readManifestFile(): ReleaseManifest | null {
  if (!fs.existsSync(MANIFEST_PATH)) return null;
  return readJson<ReleaseManifest>(MANIFEST_PATH);
}

export function writeManifestFile(manifest: ReleaseManifest): void {
  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n');
}

function main(argv: string[]): number {
  const mode = argv.find((arg) => arg.startsWith('--')) ?? '';
  if (mode === '--write') {
    const manifest = buildReleaseManifest();
    writeManifestFile(manifest);
    console.log(`[release] 已写入 platform/releases/manifest.json（版本 ${manifest.version}，资产 ${manifest.assets.length}，Profile ${manifest.profiles.length}）`);
    return 0;
  }
  if (mode === '--check') {
    const actual = readManifestFile();
    if (!actual) {
      console.error('[release] 缺少 platform/releases/manifest.json；先运行 release:manifest');
      return 1;
    }
    const problems = diffReleaseManifests(actual, buildReleaseManifest(actual.generatedAt));
    if (problems.length > 0) {
      console.error('[release] 发布清单与当前仓库不一致：');
      for (const problem of problems) console.error(`  - ${problem}`);
      console.error('  修复：node platform/tools/release-manifest.ts --write');
      return 1;
    }
    console.log(`[release] 发布清单一致（版本 ${actual.version}，资产 ${actual.assets.length}，Profile ${actual.profiles.length}）`);
    return 0;
  }
  if (mode !== '' && mode !== '--print') {
    console.error(`未知参数：${mode}；可用 --print / --check / --write`);
    return 2;
  }
  console.log(JSON.stringify(buildReleaseManifest(), null, 2));
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
