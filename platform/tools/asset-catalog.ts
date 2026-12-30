/**
 * 能力资产目录生成器（轻量、零第三方依赖）。
 * 真源 = platform/governance/standards/资产版本清单.json + 各能力包 .capability.json / manifest.json / version.json。
 * 不建 Registry、不做自动解析；复制资产仍由 copy-asset 显式同步。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAssetManifest } from './copy-asset/core.ts';
interface ManifestEntry {
  asset: string; version?: string; semver?: string; source: string; side?: string;
  contractSurface?: boolean; removable?: boolean; legacySource?: boolean;
}
interface AssetManifest { entries: ManifestEntry[]; }
interface CapabilityDescriptor {
  version?: string; source?: string; bucket?: string; kind?: string; side?: string;
  contractSurface?: string; removable?: boolean; dependencies?: unknown[];
  publicSurface?: unknown[];
  distribution?: string;
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../..');
export const CATALOG_REL = 'platform/governance/standards/能力资产目录.json';

const readJson = <T = unknown>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8')) as T;
const toPosix = (p: unknown): string => String(p).split(path.sep).join('/');

function readIfExists<T = unknown>(file: string): T | null {
  if (!fs.existsSync(file)) return null;
  try {
    return readJson<T>(file);
  } catch {
    return null;
  }
}

function summarize(manifest: CapabilityDescriptor | null, readme: string): string {
  if (Array.isArray(manifest?.publicSurface) && manifest.publicSurface.length) {
    const first = manifest.publicSurface[0];
    return typeof first === 'string' ? first : String(first ?? '');
  }
  if (typeof readme === 'string') {
    const match = readme.match(/## 职责\s*\n+([^\n]+)/);
    if (match && match[1]) return match[1].trim();
  }
  return '';
}

export interface CatalogEntry {
  asset: string;
  version: string | undefined;
  source: string;
  sourceExists: boolean;
  legacySource: boolean;
  bucket: string | null;
  kind: string | null;
  side: string | undefined;
  contractSurface: boolean;
  removable: boolean;
  contract: string | null;
  summary: string;
  dependencies: unknown[];
  publicSurface: unknown[];
  install: string;
  diff: string;
  upgrade: string;
  uninstall: string;
  dataOwnership: string;
  installedIn: null;
  sourceConsistent: boolean;
  legacyAnchor: boolean;
}

export interface CatalogIssue {
  asset: string;
  source: string;
  reason: string;
}

export interface CatalogSummary {
  total: number;
  bySide: Record<'frontend' | 'backend' | 'public', number>;
  byKind: Record<string, number>;
  installedCopies: null;
  installationTracking: 'not-collected';
  issues: CatalogIssue[];
}

export interface AssetCatalog {
  schema: string;
  note: string;
  summary: CatalogSummary;
  entries: CatalogEntry[];
}

export function buildAssetCatalog({ repoRoot = REPO_ROOT }: { repoRoot?: string } = {}): AssetCatalog {
  const manifest: AssetManifest = loadAssetManifest(path.join(repoRoot, 'platform/governance/standards/资产版本清单.json'));
  const entries: CatalogEntry[] = [...manifest.entries]
    .map((entry: ManifestEntry) => {
      const sourceAbs = path.join(repoRoot, entry.source ?? '');
      const sourceExists = fs.existsSync(sourceAbs);
      const desc = readIfExists<CapabilityDescriptor>(path.join(sourceAbs, '.capability.json')) ?? {};
      const pkgManifest = readIfExists<CapabilityDescriptor>(path.join(sourceAbs, 'manifest.json')) ?? {};
      const dependencyDelivery = pkgManifest.distribution === 'dependency';
      const version = readIfExists<{ version?: string }>(path.join(sourceAbs, 'version.json')) ?? {};
      const readmePath = path.join(sourceAbs, 'README.md');
      const readme = fs.existsSync(readmePath) ? fs.readFileSync(readmePath, 'utf8') : '';
      const key = `${entry.asset}@${entry.source}`;
      const segments = toPosix(entry.source ?? '').split('/');
      return {
        asset: entry.asset,
        version: entry.semver ?? entry.version,
        source: entry.source ?? '',
        sourceExists,
        legacySource: entry.legacySource === true,
        bucket: segments[1] ?? desc.bucket ?? null,
        kind: segments[2] ?? pkgManifest.kind ?? null,
        side: entry.side,
        contractSurface: entry.contractSurface === true,
        removable: entry.removable === true,
        contract: entry.contractSurface ? toPosix(path.join(entry.source ?? '', 'contract.d.ts')) : null,
        summary: summarize(pkgManifest, readme),
        dependencies: pkgManifest.dependencies ?? [],
        publicSurface: pkgManifest.publicSurface ?? [],
        install: dependencyDelivery
          ? 'node kaiwu.ts deps install <项目目录>（按 kaiwu.deps.lock.json 重装）'
          : `node platform/tools/copy-asset.ts ${entry.source} --project <项目目录>`,
        diff: dependencyDelivery
          ? '依赖投放：版本由 kaiwu.deps.lock.json 与平台版本清单比对'
          : `node platform/tools/copy-asset.ts --diff <项目目录> ${entry.asset}`,
        upgrade: dependencyDelivery
          ? '升平台工具版本后 node kaiwu.ts deps install <项目目录> 重装'
          : `node platform/tools/copy-asset.ts --upgrade <项目目录> ${entry.asset}`,
        uninstall: dependencyDelivery
          ? `删除 <项目目录>/deps/tooling/${entry.asset}/ 并重跑项目 check.ts`
          : `删除 <项目目录>/assets/${entry.asset}/ 并重跑项目 check.ts`,
        dataOwnership: dependencyDelivery
          ? '依赖投放：产品不持有副本，数据仍归项目；版本与 sha256 由锁文件记录'
          : '安装后归项目所有；平台只保留来源、版本与 sha256 凭证',
        installedIn: null,
        sourceConsistent: Boolean(sourceExists && version &&
          (version.version === entry.semver || version.version === entry.version) &&
          (!desc.version || desc.version === (entry.semver ?? entry.version))),
        legacyAnchor: entry.legacySource === true && !sourceExists,
      };
    })
    .sort((a, b) => `${a.side}/${a.kind}/${a.asset}`.localeCompare(`${b.side}/${b.kind}/${b.asset}`));

  const summary: CatalogSummary = {
    total: entries.length,
    bySide: {
      frontend: entries.filter((e) => e.side === 'frontend').length,
      backend: entries.filter((e) => e.side === 'backend').length,
      public: entries.filter((e) => e.side === 'public').length,
    },
    byKind: entries.reduce<Record<string, number>>((acc, entry) => {
      const kindKey = String(entry.kind);
      acc[kindKey] = (acc[kindKey] ?? 0) + 1;
      return acc;
    }, {}),
    installedCopies: null,
    installationTracking: 'not-collected',
    issues: entries.filter((entry) => !entry.legacyAnchor && (!entry.sourceExists || !entry.sourceConsistent)).map((entry) => ({
      asset: entry.asset,
      source: entry.source,
      reason: !entry.sourceExists ? '源目录不存在' : '源版本声明与清单不一致',
    })),
  };

  return {
    schema: 'kaiwu.capability-catalog/2',
    note: '由平台资产清单生成。平台不反向扫描独立产品仓库；installedIn=null / installedCopies=null 表示安装清单未采集，不代表没有安装。',
    summary,
    entries,
  };
}

export function renderCatalog(catalog: AssetCatalog): string {
  return `${JSON.stringify(catalog, null, 2)}\n`;
}

export function checkCatalog({ repoRoot = REPO_ROOT }: { repoRoot?: string } = {}): { ok: boolean; file: string; catalog: AssetCatalog } {
  const catalog = buildAssetCatalog({ repoRoot });
  const file = path.join(repoRoot, CATALOG_REL);
  const expected = renderCatalog(catalog);
  const actual = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  let matches = false;
  try {
    const sortKeys = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(sortKeys);
      if (value && typeof value === 'object') {
        return Object.fromEntries(Object.keys(value as Record<string, unknown>).sort()
          .map((key) => [key, sortKeys((value as Record<string, unknown>)[key])]));
      }
      return value;
    };
    matches = JSON.stringify(sortKeys(JSON.parse(actual))) === JSON.stringify(sortKeys(catalog));
  } catch {
    matches = false;
  }
  return { ok: matches, file: CATALOG_REL, catalog };
}

export function writeCatalog({ repoRoot = REPO_ROOT }: { repoRoot?: string } = {}): { file: string; catalog: AssetCatalog } {
  const catalog = buildAssetCatalog({ repoRoot });
  const file = path.join(repoRoot, CATALOG_REL);
  fs.writeFileSync(file, renderCatalog(catalog));
  return { file: CATALOG_REL, catalog };
}

function main(argv: string[] = process.argv.slice(2)): number {
  const args = new Set(argv);
  if (args.has('--check')) {
    const result = checkCatalog();
    if (!result.ok) {
      console.error(`[asset-catalog] 目录已漂移：请运行 node platform/tools/asset-catalog.ts 重新生成 ${CATALOG_REL}`);
      return 1;
    }
    const issues = result.catalog.summary.issues;
    if (issues.length) {
      console.error(`[asset-catalog] 目录一致但发现 ${issues.length} 条源问题：${JSON.stringify(issues)}`);
      return 1;
    }
    console.log(`[asset-catalog] 一致：${result.catalog.summary.total} 条能力资产（frontend ${result.catalog.summary.bySide.frontend} / backend ${result.catalog.summary.bySide.backend} / public ${result.catalog.summary.bySide.public}）`);
    return 0;
  }
  if (args.has('--json')) {
    console.log(renderCatalog(buildAssetCatalog()).trimEnd());
    return 0;
  }
  const { catalog, file } = writeCatalog();
  console.log(`[asset-catalog] 已生成 ${file}：${catalog.summary.total} 条能力资产`);
  for (const issue of catalog.summary.issues) console.log(`  [源问题] ${issue.asset}：${issue.reason}（${issue.source}）`);
  return catalog.summary.issues.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
