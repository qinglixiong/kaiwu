/**
 * 能力资产目录生成器（轻量、零第三方依赖）。
 * 真源 = platform/governance/standards/资产版本清单.json + 各能力包 .capability.json / manifest.json / version.json。
 * 不建 Registry、不做自动解析；复制资产仍由 copy-asset 显式同步。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAssetManifest } from './copy-asset.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../..');
export const CATALOG_REL = 'platform/governance/standards/能力资产目录.json';

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const toPosix = (p) => String(p).split(path.sep).join('/');

function readIfExists(file) {
  if (!fs.existsSync(file)) return null;
  try {
    return readJson(file);
  } catch {
    return null;
  }
}

function summarize(manifest, readme) {
  if (Array.isArray(manifest?.publicSurface) && manifest.publicSurface.length) return manifest.publicSurface[0];
  if (typeof readme === 'string') {
    const match = readme.match(/## 职责\s*\n+([^\n]+)/);
    if (match) return match[1].trim();
  }
  return '';
}

function scanInstallations(repoRoot) {
  const projectsDir = path.join(repoRoot, 'projects');
  const map = new Map();
  if (!fs.existsSync(projectsDir)) return map;
  for (const project of fs.readdirSync(projectsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const assetsDir = path.join(projectsDir, project.name, 'assets');
    if (!fs.existsSync(assetsDir)) continue;
    for (const asset of fs.readdirSync(assetsDir, { withFileTypes: true }).filter((e) => e.isDirectory())) {
      const prov = readIfExists(path.join(assetsDir, asset.name, '.provenance.json'));
      if (!prov) continue;
      const key = `${prov.asset ?? asset.name}@${prov.source}`;
      const list = map.get(key) ?? [];
      list.push({ project: project.name, version: prov.version ?? 'unknown', date: prov.date ?? null });
      map.set(key, list);
    }
  }
  return map;
}

export function buildAssetCatalog({ repoRoot = REPO_ROOT } = {}) {
  const manifest = loadAssetManifest(path.join(repoRoot, 'platform/governance/standards/资产版本清单.json'));
  const installations = scanInstallations(repoRoot);
  const entries = [...manifest.entries]
    .map((entry) => {
      const sourceAbs = path.join(repoRoot, entry.source);
      const sourceExists = fs.existsSync(sourceAbs);
      const desc = readIfExists(path.join(sourceAbs, '.capability.json')) ?? {};
      const pkgManifest = readIfExists(path.join(sourceAbs, 'manifest.json')) ?? {};
      const version = readIfExists(path.join(sourceAbs, 'version.json')) ?? {};
      const readmePath = path.join(sourceAbs, 'README.md');
      const readme = fs.existsSync(readmePath) ? fs.readFileSync(readmePath, 'utf8') : '';
      const key = `${entry.asset}@${entry.source}`;
      const segments = toPosix(entry.source).split('/');
      return {
        asset: entry.asset,
        version: entry.semver ?? entry.version,
        source: entry.source,
        sourceExists,
        legacySource: entry.legacySource === true,
        bucket: segments[1] ?? desc.bucket ?? null,
        kind: segments[2] ?? pkgManifest.kind ?? null,
        side: entry.side,
        contractSurface: entry.contractSurface === true,
        removable: entry.removable === true,
        contract: entry.contractSurface ? toPosix(path.join(entry.source, 'contract.d.ts')) : null,
        summary: summarize(pkgManifest, readme),
        dependencies: pkgManifest.dependencies ?? [],
        publicSurface: pkgManifest.publicSurface ?? [],
        install: `node platform/tools/copy-asset.mjs ${entry.source} --project projects/<project>`,
        diff: `node platform/tools/copy-asset.mjs --diff projects/<project> ${entry.asset}`,
        upgrade: `node platform/tools/copy-asset.mjs --upgrade projects/<project> ${entry.asset}`,
        uninstall: `删除 projects/<project>/assets/${entry.asset}/ 并重跑项目 check.mjs`,
        dataOwnership: '安装后归项目所有；平台只保留来源、版本与 sha256 凭证',
        installedIn: installations.get(key) ?? [],
        sourceConsistent: Boolean(sourceExists && version &&
          (version.version === entry.semver || version.version === entry.version) &&
          (!desc.version || desc.version === (entry.semver ?? entry.version))),
        legacyAnchor: entry.legacySource === true && !sourceExists,
      };
    })
    .sort((a, b) => `${a.side}/${a.kind}/${a.asset}`.localeCompare(`${b.side}/${b.kind}/${b.asset}`));

  const summary = {
    total: entries.length,
    bySide: Object.fromEntries(['frontend', 'backend', 'public'].map((side) => [side, entries.filter((e) => e.side === side).length])),
    byKind: entries.reduce((acc, entry) => {
      acc[entry.kind] = (acc[entry.kind] ?? 0) + 1;
      return acc;
    }, {}),
    installedCopies: entries.reduce((sum, entry) => sum + entry.installedIn.length, 0),
    issues: entries.filter((entry) => !entry.legacyAnchor && (!entry.sourceExists || !entry.sourceConsistent)).map((entry) => ({
      asset: entry.asset,
      source: entry.source,
      reason: !entry.sourceExists ? '源目录不存在' : '源版本声明与清单不一致',
    })),
  };

  return {
    schema: 'kaiwu.capability-catalog/1',
    note: '由 platform/tools/asset-catalog.mjs 从资产版本清单与能力包元数据生成；不要手工维护第二份。',
    summary,
    entries,
  };
}

export function renderCatalog(catalog) {
  return `${JSON.stringify(catalog, null, 2)}\n`;
}

export function checkCatalog({ repoRoot = REPO_ROOT } = {}) {
  const catalog = buildAssetCatalog({ repoRoot });
  const file = path.join(repoRoot, CATALOG_REL);
  const expected = renderCatalog(catalog);
  const actual = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  return { ok: actual === expected, file: CATALOG_REL, catalog };
}

export function writeCatalog({ repoRoot = REPO_ROOT } = {}) {
  const catalog = buildAssetCatalog({ repoRoot });
  const file = path.join(repoRoot, CATALOG_REL);
  fs.writeFileSync(file, renderCatalog(catalog));
  return { file: CATALOG_REL, catalog };
}

function main(argv = process.argv.slice(2)) {
  const args = new Set(argv);
  if (args.has('--check')) {
    const result = checkCatalog();
    if (!result.ok) {
      console.error(`[asset-catalog] 目录已漂移：请运行 node platform/tools/asset-catalog.mjs 重新生成 ${CATALOG_REL}`);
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