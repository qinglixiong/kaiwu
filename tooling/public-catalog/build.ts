#!/usr/bin/env node
// 阶段 1.1 / 1.1.3 静态公共发现面构建器（零依赖）：只消费显式注入的独立登记/核验输入，fail closed。
// 发布采用版本化目录 + 单一 current.json 指针：消费者只会看到完整旧版本或完整新版本。
// 生产构建入口不得默认扫描或自动信任 fixture 目录；--preview-test-adapter 仅供受控测试与静态预览。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadSchema, validateSchemaDefinition, validate } from '../shared/validate-schemas.ts';
import { parseYamlSubset } from './yaml-subset.ts';
import { evaluatePublication, projectPublicProjection, loadCatalogAdmissionPolicy, loadPlatformLicense } from './publication-policy.ts';
import { loadTestTrustInputs, TEST_FIXTURES_DIR } from './test-adapter.ts';
import type {
  AssetLock,
  AssetManifest,
  CatalogAdmissionPolicy,
  CatalogAssetEntry,
  ProjectDeclaration,
  ProjectRegistration,
  ProvenanceRecord,
  PublicCatalog,
  PublicCatalogPointer,
  PublicProjection,
  PublicationDecision,
  ReleaseManifest,
  ReleaseManifestFile,
  RepositoryVerification,
} from '../shared/contract-types.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
export const DEFAULT_FIXTURES = path.join(REPO, 'tooling/shared/fixtures/developer-platform');
export const DEFAULT_OUT = path.join(HERE, 'dist');
const POINTER = 'current.json';
const sha256 = (text: string | Buffer): string => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const SECRET_PATTERNS: Array<[string, RegExp]> = [
  ['github-pat', /ghp_[A-Za-z0-9]{10,}/],
  ['github-fine-pat', /github_pat_[A-Za-z0-9_]{10,}/],
  ['aws-access-key', /AKIA[0-9A-Za-z]{10,}/],
  ['aliyun-access-key', /LTAI[0-9A-Za-z]{10,}/],
  ['rth-api-key', /RTH_API_KEY\s*=\s*[A-Za-z0-9_-]{6,}/],
  ['private-key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['private-canary', /CANARY_PRIVATE_ONLY_DO_NOT_PUBLISH|CANARY_ENV_SECRET/],
];

export function scanSecrets(text: unknown): string[] {
  const s = String(text);
  return SECRET_PATTERNS.filter(([, re]) => re.test(s)).map(([name]) => name);
}

function requireValid(instance: unknown, schemaName: string, label: string): void {
  const schema = loadSchema(schemaName);
  const defs = validateSchemaDefinition(schema);
  if (defs.length) throw new Error(`${schemaName}.schema.json 自身非法：${defs.join('；')}`);
  const errors = validate(instance, schema, label);
  if (errors.length) throw new Error(`${label} 不符合 ${schemaName}.schema.json：\n- ${errors.join('\n- ')}`);
}

const readJson = <T = unknown>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8')) as T;
function listFiles(dir: string, ext: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(ext)).sort().map((f) => path.join(dir, f));
}

function assetPublicEntry(asset: AssetManifest): CatalogAssetEntry {
  // Public discovery is an explicit allowlist. Never project internal source paths,
  // verification commands, upgrade commands, or uninstall/data-impact instructions.
  return {
    assetId: asset.assetId,
    name: asset.name,
    type: asset.type,
    version: asset.version,
    status: asset.status,
    summary: asset.summary,
    license: { spdx: asset.license.spdx },
    contractVersion: asset.contractVersion,
    delivery: { mode: asset.delivery.mode },
  };
}

function renderHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Kaiwu 公共发现目录 · 静态预览</title>
<style>
  body{font:14px/1.6 system-ui,sans-serif;margin:0;background:#f7f8fa;color:#1b2230}
  main{max-width:960px;margin:32px auto;padding:0 20px}
  h1{font-size:22px;margin:0 0 4px}
  .sub{color:#64748b;margin-bottom:20px}
  input{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #d7dde6;border-radius:8px;margin-bottom:20px}
  h2{font-size:16px;margin:24px 0 10px}
  ul{list-style:none;padding:0;margin:0;display:grid;gap:8px}
  li{background:#fff;border:1px solid #e5e9f0;border-radius:8px;padding:10px 14px}
  .meta{color:#64748b;font-size:12px}
  a{color:#1456c8;text-decoration:none}
</style>
</head>
<body>
<main>
  <h1>Kaiwu 公共发现目录</h1>
  <p class="sub">静态构建产物预览 · 仅含服务端发布决策为 eligible 的项目与显式许可的能力资产</p>
  <input id="q" type="search" placeholder="按名称 / ID / 类型 / 许可证筛选…" />
  <h2>能力资产</h2><ul id="assets"></ul>
  <h2>公开项目</h2><ul id="projects"></ul>
</main>
<script>
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const fill=(id,items,make,empty)=>{
  const box=document.getElementById(id);box.replaceChildren();
  if(!items.length){box.append(el('li',empty,'meta'));return;}
  for(const item of items)box.append(make(item));
};
fetch('./catalog.json').then(r=>r.json()).then(data=>{
  const q=document.getElementById('q');
  const render=()=>{
    const k=q.value.trim().toLowerCase();
    const match=x=>!k||[x.name,x.assetId,x.type,x.projectId,x.license].filter(Boolean).join(' ').toLowerCase().includes(k);
    fill('assets',(data.assets||[]).filter(match),a=>{
      const li=el('li');
      li.append(el('strong',a.name),' ',el('span',[a.assetId,a.type,'v'+a.version,a.license.spdx].join(' · '),'meta'));
      li.append(el('div',a.summary));
      return li;
    },'无匹配资产');
    fill('projects',(data.projects||[]).filter(match),p=>{
      const li=el('li');
      li.append(el('strong',p.name),' ',el('span',[p.projectId,p.license,p.licenseEvidenceStatus,p.lastVerifiedAt].join(' · '),'meta'));
      const link=el('a',p.repositoryUrl);link.href=p.repositoryUrl;
      li.append(el('div')).append(link);
      return li;
    },'无匹配项目');
  };
  q.addEventListener('input',render);render();
});
</script>
</body>
</html>
`;
}

export interface OrphanDiagnostics {
  registrations: string[];
  verifications: string[];
}

export interface UniqueInputsResult {
  regByProjectId: Map<string, ProjectRegistration>;
  verByRepositoryId: Map<number, RepositoryVerification>;
  orphanDiagnostics: OrphanDiagnostics;
}

/** 集合级身份唯一性约束：重复/冲突输入一律拒绝整次构建，不按数组顺序取第一条 */
export function assertUniqueInputs({ declarations, registrations, verifications }: {
  declarations: ProjectDeclaration[];
  registrations: ProjectRegistration[];
  verifications: RepositoryVerification[];
}): UniqueInputsResult {
  const seenProjects = new Set<string>();
  for (const d of declarations) {
    if (seenProjects.has(d.projectId)) throw new Error(`重复 ProjectDeclaration projectId：${d.projectId}（拒绝整次构建）`);
    seenProjects.add(d.projectId);
  }
  const regByProjectId = new Map<string, ProjectRegistration>();
  const repoToProjects = new Map<number, string>();
  for (const r of registrations) {
    if (regByProjectId.has(r.projectId)) throw new Error(`重复 ProjectRegistration projectId：${r.projectId}（拒绝整次构建）`);
    regByProjectId.set(r.projectId, r);
    const bound = repoToProjects.get(r.repositoryId);
    if (bound && bound !== r.projectId) {
      throw new Error(`仓库身份 ${r.repositoryId} 同时绑定多个 projectId：${bound} 与 ${r.projectId}（拒绝整次构建）`);
    }
    repoToProjects.set(r.repositoryId, r.projectId);
  }
  const verByRepositoryId = new Map<number, RepositoryVerification>();
  for (const v of verifications) {
    const key = v.repositoryId;
    if (verByRepositoryId.has(key)) {
      throw new Error(`重复 RepositoryVerification identity（repositoryId=${key}，revision ${verByRepositoryId.get(key)?.verificationRevision} / ${v.verificationRevision}，拒绝整次构建）`);
    }
    verByRepositoryId.set(key, v);
  }
  return {
    regByProjectId, verByRepositoryId,
    orphanDiagnostics: {
      registrations: registrations.filter((r) => !seenProjects.has(r.projectId)).map((r) => r.projectId),
      verifications: verifications.filter((v) => !repoToProjects.has(v.repositoryId)).map((v) => `${v.repositoryId}`),
    },
  };
}

/** 消费者入口：先读 current.json 指针，再只读同一 release 目录，保证多文件一致版本 */
function verifyReleaseDirectory(releaseDir: string, expectedBuildId: string): { manifest: ReleaseManifest; manifestText: string; catalog: PublicCatalog } {
  const releaseStat = fs.lstatSync(releaseDir);
  if (!releaseStat.isDirectory() || releaseStat.isSymbolicLink()) throw new Error('unsafe release directory');
  const manifestPath = path.join(releaseDir, 'manifest.json');
  const manifestStat = fs.lstatSync(manifestPath);
  if (!manifestStat.isFile() || manifestStat.isSymbolicLink()) throw new Error('unsafe release manifest file');
  const manifestText = fs.readFileSync(manifestPath, 'utf8');
  const manifestRaw: unknown = JSON.parse(manifestText);
  if (!manifestRaw || typeof manifestRaw !== 'object' || Array.isArray(manifestRaw)) {
    throw new Error('release manifest schema/buildId mismatch');
  }
  const manifestRecord = manifestRaw as Record<string, unknown>;
  if (manifestRecord.schemaVersion !== 'kaiwu.public-catalog-release/1' || manifestRecord.buildId !== expectedBuildId) {
    throw new Error('release manifest schema/buildId mismatch');
  }
  const filesRaw = manifestRecord.files;
  if (!Array.isArray(filesRaw)) throw new Error('release manifest files must be an array');
  const rows: Array<Record<string, unknown>> = filesRaw.map((row: unknown) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('release manifest row must be an object');
    return row as Record<string, unknown>;
  });
  const expectedNames = ['catalog.json', 'index.html', 'search-index.json'];
  const names = rows.map((row) => row.name);
  if (names.length !== expectedNames.length || new Set(names).size !== names.length
    || expectedNames.some((name) => !names.includes(name))) {
    throw new Error('release manifest must contain the exact public file set');
  }
  const manifestFiles: ReleaseManifestFile[] = [];
  for (const row of rows) {
    if (typeof row.name !== 'string' || path.basename(row.name) !== row.name || row.name.includes('..')) {
      throw new Error('unsafe release manifest filename');
    }
    const name = row.name;
    if (typeof row.bytes !== 'number' || typeof row.sha256 !== 'string') {
      throw new Error('release manifest file metadata invalid');
    }
    const filePath = path.join(releaseDir, name);
    const fileStat = fs.lstatSync(filePath);
    if (!fileStat.isFile() || fileStat.isSymbolicLink()) throw new Error('unsafe release file: ' + name);
    const content = fs.readFileSync(filePath);
    if (Buffer.byteLength(content) !== row.bytes || sha256(content) !== row.sha256) {
      throw new Error('release file integrity mismatch: ' + name);
    }
    manifestFiles.push({ name, bytes: row.bytes, sha256: row.sha256 });
  }
  const manifest: ReleaseManifest = {
    schemaVersion: 'kaiwu.public-catalog-release/1',
    buildId: expectedBuildId,
    files: manifestFiles,
  };
  const catalogRaw: unknown = readJson(path.join(releaseDir, 'catalog.json'));
  if (!catalogRaw || typeof catalogRaw !== 'object' || Array.isArray(catalogRaw)) {
    throw new Error('published catalog shape is invalid');
  }
  const catalogRecord = catalogRaw as Record<string, unknown>;
  if (catalogRecord.schemaVersion !== 'kaiwu.public-catalog/1'
    || !Array.isArray(catalogRecord.projects) || !Array.isArray(catalogRecord.assets)) {
    throw new Error('published catalog shape is invalid');
  }
  return { manifest, manifestText, catalog: catalogRaw as PublicCatalog };
}

export interface CurrentRelease {
  pointer: PublicCatalogPointer;
  manifest: ReleaseManifest;
  releaseDir: string;
  catalog: PublicCatalog;
}

/** 消费者入口：校验指针、manifest、固定文件集和每个文件摘要后才返回 */
export function readCurrentRelease(outDir = DEFAULT_OUT): CurrentRelease | null {
  const pointerFile = path.join(outDir, POINTER);
  if (!fs.existsSync(pointerFile)) return null;
  const pointerStat = fs.lstatSync(pointerFile);
  if (!pointerStat.isFile() || pointerStat.isSymbolicLink()) throw new Error('unsafe current.json pointer file');
  const pointerRaw: unknown = readJson(pointerFile);
  if (!pointerRaw || typeof pointerRaw !== 'object' || Array.isArray(pointerRaw)) {
    throw new Error('current.json 指针格式非法（fail closed）');
  }
  const pointerRecord = pointerRaw as Record<string, unknown>;
  if (pointerRecord.schemaVersion !== 'kaiwu.public-catalog-pointer/1'
    || typeof pointerRecord.buildId !== 'string' || !/^[0-9a-f]{64}$/.test(pointerRecord.buildId)
    || typeof pointerRecord.manifestSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(pointerRecord.manifestSha256)
    || pointerRecord.catalogSchemaVersion !== 'kaiwu.public-catalog/1') {
    throw new Error('current.json 指针格式非法（fail closed）');
  }
  const pointer: PublicCatalogPointer = {
    schemaVersion: 'kaiwu.public-catalog-pointer/1',
    buildId: pointerRecord.buildId,
    manifestSha256: pointerRecord.manifestSha256,
    catalogSchemaVersion: 'kaiwu.public-catalog/1',
  };
  const releaseDir = path.join(outDir, 'releases', pointer.buildId);
  if (!fs.existsSync(releaseDir)) throw new Error('release 目录缺失：' + pointer.buildId);
  const verified = verifyReleaseDirectory(releaseDir, pointer.buildId);
  if (sha256(verified.manifestText) !== pointer.manifestSha256) {
    throw new Error('release manifest digest mismatch: ' + pointer.buildId);
  }
  return { pointer, manifest: verified.manifest, releaseDir, catalog: verified.catalog };
}

export interface PublishReleaseResult {
  buildId: string;
  pointer: PublicCatalogPointer;
  releaseDir: string;
  manifest: ReleaseManifest;
}

/** 版本化目录 + 单一 current.json 指针原子切换；pointer rename 是唯一发布提交点 */
function publishRelease(outDir: string, files: Record<string, string>, { failAt = null }: { failAt?: string | null } = {}): PublishReleaseResult {
  const releasesDir = path.join(outDir, 'releases');
  fs.mkdirSync(releasesDir, { recursive: true });
  const old = readCurrentRelease(outDir);
  const oldBuildId = old?.pointer.buildId ?? null;
  const buildId = sha256(Object.keys(files).sort().map((key) => {
    const content = files[key];
    if (content === undefined) throw new Error('missing release file content');
    return key + '\0' + sha256(content);
  }).join('\n'));
  const releaseDir = path.join(releasesDir, buildId);
  const tempDir = path.join(releasesDir, '.tmp-' + buildId + '-' + process.pid);
  const pointerTemp = path.join(outDir, '.' + POINTER + '.' + process.pid + '.tmp');
  const previousTemp = path.join(outDir, '.previous.' + process.pid + '.tmp');
  let createdRelease = false;
  let pointerSwitched = false;
  const cleanup = (): void => {
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* best effort */ }
    try { fs.rmSync(pointerTemp, { force: true }); } catch { /* best effort */ }
    try { fs.rmSync(previousTemp, { force: true }); } catch { /* best effort */ }
  };
  try {
    cleanup();
    fs.mkdirSync(tempDir, { recursive: true });
    const manifestFiles: ReleaseManifestFile[] = Object.entries(files)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, content]) => {
        if (path.basename(name) !== name || name.includes('..')) throw new Error('unsafe public release filename');
        fs.writeFileSync(path.join(tempDir, name), content, 'utf8');
        if (failAt === 'write') throw new Error('FAULT_INJECTION:write');
        return { name, bytes: Buffer.byteLength(content, 'utf8'), sha256: sha256(content) };
      });
    const manifest: ReleaseManifest = { schemaVersion: 'kaiwu.public-catalog-release/1', buildId, files: manifestFiles };
    const manifestText = JSON.stringify(manifest, null, 2) + '\n';
    fs.writeFileSync(path.join(tempDir, 'manifest.json'), manifestText, 'utf8');
    verifyReleaseDirectory(tempDir, buildId);
    if (failAt === 'verify') throw new Error('FAULT_INJECTION:verify');

    if (fs.existsSync(releaseDir)) {
      // Content-addressed directories are reusable only after re-verifying every file.
      verifyReleaseDirectory(releaseDir, buildId);
      fs.rmSync(tempDir, { recursive: true, force: true });
    } else {
      if (failAt === 'rename') throw new Error('FAULT_INJECTION:rename');
      fs.renameSync(tempDir, releaseDir);
      createdRelease = true;
    }

    // Prepare rollback metadata before the pointer commit point. A failure cannot publish a partial release.
    fs.writeFileSync(previousTemp, JSON.stringify({ buildId: oldBuildId }, null, 2) + '\n', 'utf8');
    if (failAt === 'previous') throw new Error('FAULT_INJECTION:previous');
    fs.renameSync(previousTemp, path.join(outDir, 'previous.json'));

    const pointer: PublicCatalogPointer = {
      schemaVersion: 'kaiwu.public-catalog-pointer/1',
      buildId,
      manifestSha256: sha256(manifestText),
      catalogSchemaVersion: 'kaiwu.public-catalog/1',
    };
    fs.writeFileSync(pointerTemp, JSON.stringify(pointer, null, 2) + '\n', 'utf8');
    if (failAt === 'pointer') throw new Error('FAULT_INJECTION:pointer');
    fs.renameSync(pointerTemp, path.join(outDir, POINTER));
    pointerSwitched = true;

    // The pointer rename is the publication commit point. Cleanup is best-effort only.
    const keep = new Set<string>([buildId, ...(oldBuildId ? [oldBuildId] : [])]);
    try {
      for (const entry of fs.readdirSync(releasesDir, { withFileTypes: true })) {
        if (entry.isDirectory() && (entry.name.startsWith('.tmp-') || !keep.has(entry.name))) {
          try { fs.rmSync(path.join(releasesDir, entry.name), { recursive: true, force: true }); } catch { /* keep rollback release */ }
        }
      }
    } catch { /* publication already committed; cleanup must never turn success into failure */ }
    return { buildId, pointer, releaseDir, manifest };
  } catch (error) {
    cleanup();
    if (!pointerSwitched && createdRelease) {
      try { fs.rmSync(releaseDir, { recursive: true, force: true }); } catch { /* best effort */ }
    }
    throw error;
  }
}

export interface BuildPublicCatalogOptions {
  fixturesDir?: string | undefined;
  registrations?: ProjectRegistration[] | null | undefined;
  verifications?: RepositoryVerification[] | null | undefined;
  now?: string | undefined;
  outDir?: string | undefined;
  write?: boolean | undefined;
  catalogPolicy?: CatalogAdmissionPolicy | null | undefined;
  failAt?: string | null | undefined;
}

export interface BuildPublicCatalogResult {
  assets: number;
  publicProjects: number;
  excludedProjects: string[];
  orphanDiagnostics: OrphanDiagnostics;
  platformLicense: string;
  policyVersion: string;
  buildId: string | null;
  decisions: PublicationDecision[];
  files: string[];
  changed: string[];
  catalog: PublicCatalog;
}

/**
 * 显式输入构建；registrations / verifications 必须由调用方注入（生产适配器或显式测试适配器）。
 * 项目准入由版本化公共目录准入策略决定，平台自身许可证仅作 platformLicense 事实。
 */
export function buildPublicCatalog({
  fixturesDir = DEFAULT_FIXTURES,
  registrations = null,
  verifications = null,
  now = new Date().toISOString(),
  outDir = DEFAULT_OUT,
  write = true,
  catalogPolicy = null,
  failAt = null,
}: BuildPublicCatalogOptions = {}): BuildPublicCatalogResult {
  if (!Array.isArray(registrations) || !Array.isArray(verifications)) {
    throw new Error('缺少独立登记/核验输入：生产构建入口不得默认扫描或自动信任 fixture 目录（fail closed）');
  }
  const registrationList: ProjectRegistration[] = registrations;
  const verificationList: RepositoryVerification[] = verifications;
  const policy = catalogPolicy ?? loadCatalogAdmissionPolicy();
  const platformLicense = loadPlatformLicense();
  const assets = listFiles(path.join(fixturesDir, 'assets'), '.yaml').map((f) => {
    const data: unknown = parseYamlSubset(fs.readFileSync(f, 'utf8'));
    requireValid(data, 'asset', path.basename(f));
    return data as AssetManifest;
  });
  const declarations = listFiles(path.join(fixturesDir, 'projects'), '.json').map((f) => {
    const data: unknown = readJson(f);
    requireValid(data, 'kaiwu-project', path.basename(f));
    return data as ProjectDeclaration;
  });
  const locks = listFiles(path.join(fixturesDir, 'locks'), '.json').map((f) => {
    const data: unknown = readJson(f);
    requireValid(data, 'kaiwu-assets-lock', path.basename(f));
    return data as AssetLock;
  });
  const provenance = listFiles(path.join(fixturesDir, 'provenance'), '.json').map((f) => {
    const data: unknown = readJson(f);
    requireValid(data, 'provenance', path.basename(f));
    return data as ProvenanceRecord;
  });
  const assetById = new Map(assets.map((a) => [a.assetId, a]));
  for (const lock of locks) {
    for (const row of lock.assets) {
      const asset = assetById.get(row.assetId);
      if (!asset) throw new Error(`消费锁引用未知资产：${lock.projectId} → ${row.assetId}`);
      if (row.license !== asset.license.spdx || row.contractVersion !== asset.contractVersion) {
        throw new Error(`消费锁与资产权威许可/契约版本不一致：${row.assetId}`);
      }
    }
  }
  for (const prov of provenance) {
    const asset = assetById.get(prov.asset);
    if (!asset) throw new Error(`副本凭证引用未知资产：${prov.asset}`);
    if (prov.license !== asset.license.spdx || prov.contractVersion !== asset.contractVersion) {
      throw new Error(`副本凭证与资产权威许可/契约版本不一致：${prov.asset}`);
    }
  }
  registrationList.forEach((r, i) => requireValid(r, 'project-registration', `registration[${i}]`));
  verificationList.forEach((v, i) => requireValid(v, 'repository-verification', `verification[${i}]`));

  const { regByProjectId, verByRepositoryId, orphanDiagnostics } = assertUniqueInputs({
    declarations, registrations: registrationList, verifications: verificationList,
  });
  const decisions: PublicationDecision[] = [];
  const projections: PublicProjection[] = [];
  for (const declaration of declarations) {
    const registration = regByProjectId.get(declaration.projectId) || null;
    const verification = registration ? (verByRepositoryId.get(registration.repositoryId) || null) : null;
    const decision = evaluatePublication({ declaration, registration, verification, now, catalogPolicy: policy });
    decisions.push(decision);
    const projection = projectPublicProjection(declaration, verification, decision);
    if (projection) projections.push(projection);
  }

  const catalog: PublicCatalog = {
    schemaVersion: 'kaiwu.public-catalog/1',
    generatedBy: 'tooling/public-catalog/build.ts',
    policyVersion: policy.policyVersion,
    assets: assets.filter((a) => a.status === 'active').map(assetPublicEntry).sort((a, b) => a.assetId.localeCompare(b.assetId)),
    projects: projections.sort((a, b) => a.projectId.localeCompare(b.projectId)),
  };
  requireValid(catalog, 'catalog', 'catalog.json');

  const searchIndex = {
    schemaVersion: 'kaiwu.public-search-index/1',
    assets: catalog.assets.map(({ assetId, name, type, version, summary }) => ({ assetId, name, type, version, summary })),
    projects: catalog.projects.map(({ projectId, name, repositoryUrl, license, licenseEvidenceStatus }) => ({ projectId, name, repositoryUrl, license, licenseEvidenceStatus })),
  };
  const html = renderHtml();
  const files: Record<string, string> = {
    'catalog.json': JSON.stringify(catalog, null, 2) + '\n',
    'search-index.json': JSON.stringify(searchIndex, null, 2) + '\n',
    'index.html': html,
  };
  for (const [name, text] of Object.entries(files)) {
    const hits = scanSecrets(text);
    if (hits.length) throw new Error(`公共产物 ${name} 命中敏感模式：${hits.join('、')}（拒绝发布）`);
  }
  const excluded = declarations.filter((d) => !projections.some((p) => p.projectId === d.projectId));
  const serialized = JSON.stringify(catalog);
  for (const d of excluded) {
    for (const token of [d.projectId, d.name, d.summary].filter(Boolean)) {
      if (typeof token !== 'string') continue;
      if (serialized.includes(token) || html.includes(token)) throw new Error(`非 eligible 项目数据泄漏到公共产物：${d.projectId}`);
    }
  }
  let released: CurrentRelease | null = readCurrentRelease(outDir);
  let changed: string[] = [];
  if (write) {
    const expected = files['catalog.json'];
    if (expected === undefined) throw new Error('missing catalog.json content');
    if (!released || fs.readFileSync(path.join(released.releaseDir, 'catalog.json'), 'utf8') !== expected) {
      const published = publishRelease(outDir, files, { failAt });
      changed = [published.buildId];
      released = { pointer: published.pointer, manifest: published.manifest, releaseDir: published.releaseDir, catalog };
    }
  }
  return {
    assets: catalog.assets.length,
    publicProjects: catalog.projects.length,
    excludedProjects: excluded.map((d) => d.projectId),
    orphanDiagnostics,
    platformLicense,
    policyVersion: policy.policyVersion,
    buildId: released?.pointer.buildId ?? null,
    decisions,
    files: Object.keys(files),
    changed,
    catalog,
  };
}

export function main(argv: string[] = process.argv.slice(2)): number {
  let fixturesDir = DEFAULT_FIXTURES;
  let outDir = DEFAULT_OUT;
  let check = false;
  let testAdapter: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === undefined) continue;
    const next = argv[i + 1];
    if (arg === '--fixtures') {
      if (next === undefined) throw new Error('缺少 --fixtures 参数值');
      fixturesDir = path.resolve(next);
      i += 1;
    } else if (arg === '--out') {
      if (next === undefined) throw new Error('缺少 --out 参数值');
      outDir = path.resolve(next);
      i += 1;
    } else if (arg === '--check') check = true;
    else if (arg === '--preview-test-adapter') {
      if (next && !next.startsWith('--')) { testAdapter = path.resolve(next); i += 1; }
      else testAdapter = TEST_FIXTURES_DIR;
    } else if (arg === '--help' || arg === '-h') {
      console.log('用法：node build.ts [--fixtures <声明目录>] [--out <dir>] [--check] [--preview-test-adapter <测试目录>]');
      return 0;
    } else throw new Error(`未知参数：${arg}`);
  }
  if (!testAdapter) {
    throw new Error('缺少可信登记/核验输入：生产构建入口拒绝自动信任 fixture 目录（fail closed）；预览请显式传 --preview-test-adapter');
  }
  const input = loadTestTrustInputs({ fixturesDir: testAdapter });
  console.log('[fixture-only] 已显式注入测试适配器，仅用于测试/预览，不构成生产信任来源');
  const result = buildPublicCatalog({ fixturesDir, outDir, write: !check, ...input });
  if (check) {
    const current = readCurrentRelease(outDir);
    const expected = JSON.stringify(result.catalog, null, 2) + '\n';
    if (current && fs.readFileSync(path.join(current.releaseDir, 'catalog.json'), 'utf8') !== expected) {
      throw new Error('公共目录产物与权威输入不一致（需重建）');
    }
    console.log(`公共目录校验通过：${result.assets} 条资产 / ${result.publicProjects} 个 eligible 项目；排除 ${result.excludedProjects.length} 个项目；策略 ${result.policyVersion}；产物${current ? '一致' : '未生成（干净检出仅校验投影不变量）'}且敏感模式零命中`);
    return 0;
  }
  console.log(`公共目录构建完成：${result.assets} 条资产 / ${result.publicProjects} 个 eligible 项目；排除 ${result.excludedProjects.join('、') || '无'}；release ${result.buildId}`);
  console.log(`指针：${path.join(outDir, POINTER)} → releases/${result.buildId}/`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { process.exitCode = main(); }
  catch (e) { console.error(`✗ 公共目录构建失败：${e instanceof Error ? e.message : String(e)}`); process.exitCode = 1; }
}
