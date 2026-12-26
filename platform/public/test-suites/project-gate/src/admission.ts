/**
 * Adaptive product admission. This package is self-contained in each product checkout.
 * Product layout is descriptive, not prescribed; only declared contracts, runtimes,
 * commands, capability copies and security invariants are validated.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, '../data');
const POLICY_PATH = path.join(DATA, 'admission.json');
const ASSET_MANIFEST_PATH = path.join(DATA, 'asset-manifest.json');

type Json = Record<string, unknown>;
type Capability = { id?: unknown; version?: unknown; deliveryMode?: unknown; contractVersion?: unknown };
type ProductManifest = {
  schema?: unknown; id?: unknown; name?: unknown; kind?: unknown;
  runtimeTargets?: Array<{ runtime?: unknown; version?: unknown; entrypoint?: unknown }>;
  sourcePolicy?: { language?: unknown; moduleSystem?: unknown; allowedNonTypeScript?: Array<{ path?: unknown; reason?: unknown }> };
  commands?: Record<string, unknown>;
  contracts?: Array<{ type?: unknown; path?: unknown; version?: unknown; consumers?: unknown }>;
  capabilities?: Capability[];
  paths?: { sourceRoots?: string[]; generated?: string[]; runtimeData?: string[] };
  consumerSide?: string; maturity?: string; role?: string;
};
type Policy = {
  schema: string; projectManifestFile: string; productManifestSchema: string; assetManifestFile: string;
  sourcePolicy: { language: string; moduleSystem: string; nonTypeScriptExtensions: string[]; generatedDirectories: string[]; ignoredDirectories: string[] };
  security: { secretFilePatterns: string[]; privateKeyMarkers: string[] };
  capability: { provenanceFile: string; provenanceFormat: string; requiredProvenanceFields: string[]; semverPattern: string; sha256Pattern: string; datePattern: string; contractSurfacePatterns: string[] };
};
type AssetManifestEntry = { asset: string; version?: string; semver?: string; source?: string; side?: string; contractSurface?: boolean; removable?: boolean };
type AssetManifest = { entries?: AssetManifestEntry[] };
export interface GateAssetResult { asset: string; version: string | null; conditions: { versioned: boolean; contractSurface: boolean; removable: boolean }; errors: string[]; note: string; }
export interface GateProjectResult { ok: boolean; dir: string; projectSide: string | null; assets: GateAssetResult[]; notes: string[]; errors: string[]; }
export interface GateProfile { manifestSchema: string; sourceLanguage: string; moduleSystem: string; generatedDirectories: string[]; ignoredDirectories: string[]; provenanceFields: string[]; }
export type GateDefinition = Policy;
export type GateManifest = AssetManifest;
export type CheckProjectDirOptions = { policy?: Policy; manifest?: AssetManifest };
export type Provenance = Json;

const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8')) as T;
const toPosix = (value: string): string => value.split(path.sep).join('/');
const existsDir = (value: string): boolean => { try { return fs.statSync(value).isDirectory(); } catch { return false; } };
const existsFile = (value: string): boolean => { try { return fs.statSync(value).isFile(); } catch { return false; } };
const within = (root: string, target: string): boolean => {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
};
const safeRelative = (value: string): boolean =>
  typeof value === 'string' && value.length > 0 && !path.isAbsolute(value) &&
  !value.includes('\\') && !value.split('/').some((part) => part === '..' || part === '');

export function loadGateDefinition(): GateDefinition { return readJson<Policy>(POLICY_PATH); }
export function loadGateManifest(): GateManifest { return readJson<AssetManifest>(ASSET_MANIFEST_PATH); }
export function gateProfile(): GateProfile {
  const p = loadGateDefinition();
  return {
    manifestSchema: 'kaiwu.product/2',
    sourceLanguage: p.sourcePolicy.language,
    moduleSystem: p.sourcePolicy.moduleSystem,
    generatedDirectories: [...p.sourcePolicy.generatedDirectories],
    ignoredDirectories: [...p.sourcePolicy.ignoredDirectories],
    provenanceFields: [...p.capability.requiredProvenanceFields],
  };
}

export function listRelFiles(root: string, ignore = new Set<string>()): string[] {
  if (!existsDir(root)) return [];
  const out: string[] = [];
  const walk = (dir: string, rel: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (ignore.has(entry.name) || entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.DS_Store') continue;
      const abs = path.join(dir, entry.name);
      const child = rel ? rel + '/' + entry.name : entry.name;
      if (entry.isDirectory()) walk(abs, child);
      else if (entry.isFile()) out.push(child);
    }
  };
  walk(root, '');
  return out;
}

function walkProject(root: string, policy: Policy, errors: string[]): string[] {
  const files: string[] = [];
  const generated = new Set([...policy.sourcePolicy.generatedDirectories, ...policy.sourcePolicy.ignoredDirectories]);
  const walk = (dir: string, rel: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(dir, entry.name);
      const child = rel ? rel + '/' + entry.name : entry.name;
      if (entry.isSymbolicLink()) {
        try {
          const real = fs.realpathSync(abs);
          if (!within(root, real)) errors.push('符号链接逃逸项目根目录：' + child);
        } catch {
          errors.push('无效或断开的符号链接：' + child);
        }
        continue;
      }
      if (entry.isDirectory()) {
        if (generated.has(entry.name)) continue;
        walk(abs, child);
      } else if (entry.isFile()) {
        files.push(child);
      }
    }
  };
  walk(root, '');
  return files;
}

function secretName(name: string, patterns: string[]): boolean {
  return patterns.some((pattern) => {
    if (pattern === '.env.*') return name.toLowerCase().startsWith('.env.');
    if (pattern.startsWith('*.')) return name.toLowerCase().endsWith(pattern.slice(1).toLowerCase());
    return name.toLowerCase() === pattern.toLowerCase();
  });
}

function validateManifest(root: string, manifest: ProductManifest, policy: Policy, errors: string[], notes: string[]): void {
  if (manifest.schema !== 'kaiwu.product/2') errors.push('project.config.json schema 必须为 kaiwu.product/2');
  if (typeof manifest.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(manifest.id)) errors.push('产品 id 必须为 kebab-case');
  if (typeof manifest.name !== 'string' || !manifest.name.trim()) errors.push('产品 name 必须非空');
  if (typeof manifest.kind !== 'string' || !['node-service','static-site','cli','worker','web-app','library','custom'].includes(manifest.kind)) errors.push('产品 kind 不受支持');
  if (!Array.isArray(manifest.runtimeTargets) || manifest.runtimeTargets.length === 0) errors.push('runtimeTargets 必须声明至少一个运行目标');
  else for (const target of manifest.runtimeTargets) {
    if (!['node','cloudflare-workers','browser','deno','bun','static'].includes(String(target.runtime))) errors.push('不支持的 runtime：' + String(target.runtime));
    if (typeof target.version !== 'string' || !target.version.trim()) errors.push('runtime target 缺少 version');
    if (target.entrypoint !== undefined) {
      if (typeof target.entrypoint !== 'string' || !safeRelative(target.entrypoint)) errors.push('运行时入口路径不安全：' + String(target.entrypoint));
      else if (!existsFile(path.resolve(root, target.entrypoint))) errors.push('运行时入口不存在：' + target.entrypoint);
    }
  }
  if (manifest.sourcePolicy?.language !== policy.sourcePolicy.language || manifest.sourcePolicy?.moduleSystem !== policy.sourcePolicy.moduleSystem) errors.push('sourcePolicy 必须声明 TypeScript + ESM');
  const commands = manifest.commands;
  if (!commands || typeof commands !== 'object' || Array.isArray(commands) || Object.keys(commands).length === 0) errors.push('commands 必须声明至少一条 argv 命令');
  else for (const [name, argv] of Object.entries(commands)) {
    if (!['typecheck','build','test','check','start'].includes(name) || !Array.isArray(argv) || argv.length === 0 || argv.some((v) => typeof v !== 'string' || !v.trim())) errors.push('命令 ' + name + ' 必须是非空 argv 字符串数组');
  }
  if (!Array.isArray(manifest.contracts)) errors.push('contracts 必须是数组（无边界时使用空数组）');
  else for (const contract of manifest.contracts) {
    if (typeof contract.path !== 'string' || !safeRelative(contract.path)) { errors.push('契约路径不安全：' + String(contract.path)); continue; }
    const file = path.resolve(root, contract.path);
    if (!within(root, file) || !existsFile(file)) { errors.push('声明契约不存在或越界：' + contract.path); continue; }
    if (contract.type === 'json-schema' || contract.path.endsWith('.json')) {
      try { readJson(file); } catch { errors.push('契约 JSON 无法解析：' + contract.path); }
    }
    if (typeof contract.version !== 'string' || !contract.version.trim()) errors.push('契约缺少版本：' + contract.path);
    if (!Array.isArray(contract.consumers)) errors.push('契约缺少 consumers 数组：' + contract.path);
  }
  if (!Array.isArray(manifest.capabilities)) errors.push('capabilities 必须是数组');
  else {
    const ids = new Set<string>();
    for (const capability of manifest.capabilities) {
      if (typeof capability.id !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/.test(capability.id)) errors.push('capability id 必须是安全的单段标识符');
      else if (ids.has(capability.id)) errors.push('capability id 重复：' + capability.id);
      else ids.add(capability.id);
      if (typeof capability.version !== 'string' || !capability.version.trim()) errors.push('capability ' + String(capability.id) + ' 缺少 version');
      if (!['vendored-copy','remote-adapter'].includes(String(capability.deliveryMode))) errors.push('capability ' + String(capability.id) + ' deliveryMode 无效');
      if (typeof capability.contractVersion !== 'string' || !capability.contractVersion.trim()) errors.push('capability ' + String(capability.id) + ' 缺少 contractVersion');
    }
  }
  for (const field of ['sourceRoots','generated','runtimeData'] as const) {
    const values = manifest.paths?.[field];
    if (values !== undefined) for (const value of values) {
      if (!safeRelative(value)) errors.push('paths.' + field + ' 路径不安全：' + value);
      else if (field === 'sourceRoots' && !existsDir(path.resolve(root, value))) errors.push('source root 不存在：' + value);
    }
  }
  for (const allowed of manifest.sourcePolicy?.allowedNonTypeScript ?? []) {
    if (typeof allowed.path !== 'string' || !safeRelative(allowed.path) || typeof allowed.reason !== 'string' || allowed.reason.trim().length < 8) errors.push('allowedNonTypeScript 必须提供安全 path 与具体 reason');
    else if (!existsFile(path.resolve(root, allowed.path))) errors.push('允许的非 TypeScript 文件不存在：' + allowed.path);
  }
  if (typeof manifest.maturity === 'string' && !['reference','prototype','active','release'].includes(manifest.maturity)) errors.push('maturity 无效：' + manifest.maturity);
  if (typeof manifest.role === 'string') notes.push('项目成熟度=' + String(manifest.maturity ?? 'reference') + '；' + manifest.role);
}

function validateSourceAndSecrets(root: string, manifest: ProductManifest, files: string[], policy: Policy, errors: string[]): void {
  const generated = [...(manifest.paths?.generated ?? []), ...(manifest.paths?.runtimeData ?? []), ...policy.sourcePolicy.generatedDirectories];
  const roots = manifest.paths?.sourceRoots?.length ? manifest.paths.sourceRoots : null;
  const allowed = new Set((manifest.sourcePolicy?.allowedNonTypeScript ?? []).map((x) => String(x.path)));
  const nonTs = new Set(policy.sourcePolicy.nonTypeScriptExtensions);
  for (const rel of files) {
    const base = path.basename(rel);
    if (secretName(base, policy.security.secretFilePatterns) && base !== '.env.example') errors.push('疑似密钥/私有凭证文件不得进入源码仓库：' + rel);
    const abs = path.join(root, rel);
    const ext = path.extname(rel).toLowerCase();
    const isGenerated = generated.some((p) => rel === p || rel.startsWith(p + '/'));
    const inSource = !roots || roots.some((r) => rel === r || rel.startsWith(r + '/'));
    const isVendoredCapability = rel.startsWith('assets/');
    if (!isGenerated && inSource && !isVendoredCapability && nonTs.has(ext) && !allowed.has(rel)) errors.push('第一方源码必须使用 TypeScript；非 TS 文件须在 sourcePolicy.allowedNonTypeScript 逐项说明：' + rel);
    if (['.ts','.tsx','.js','.mjs','.cjs','.json','.yaml','.yml','.toml'].includes(ext)) {
      const content = fs.readFileSync(abs, 'utf8');
      if (policy.security.privateKeyMarkers.some((marker) => content.includes(marker))) errors.push('文件内容疑似包含私钥：' + rel);
    }
  }
}

function removableTest(assetDir: string, assetName: string, ignore: Set<string>): boolean {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-project-gate-'));
  const target = path.join(tmp, 'assets', assetName);
  try {
    const files = listRelFiles(assetDir, ignore);
    if (!files.length) return false;
    for (const rel of files) {
      const dest = path.join(target, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(assetDir, rel), dest);
    }
    const copied = existsDir(target) && fs.readdirSync(target).length > 0;
    fs.rmSync(target, { recursive: true, force: true });
    return copied && !fs.existsSync(target) && fs.readdirSync(path.join(tmp, 'assets')).length === 0;
  } catch { return false; }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

function checkAsset(assetDir: string, capability: Capability, manifest: AssetManifest, policy: Policy, projectSide: string | null): GateAssetResult {
  const asset = String(capability.id);
  const errors: string[] = [];
  const conditions = { versioned: false, contractSurface: false, removable: false };
  const provPath = path.join(assetDir, policy.capability.provenanceFile);
  if (!existsFile(provPath)) return { asset, version: null, conditions, errors: ['缺少 .provenance.json 出处凭证'], note: '' };
  let prov: Provenance;
  try { prov = readJson<Provenance>(provPath); } catch { return { asset, version: null, conditions, errors: ['.provenance.json 无法解析'], note: '' }; }
  for (const field of policy.capability.requiredProvenanceFields) if (typeof prov[field] !== 'string' || !String(prov[field]).trim()) errors.push('凭证缺少字段：' + field);
  if (prov.provenanceFormat !== policy.capability.provenanceFormat) errors.push('凭证格式不符：' + String(prov.provenanceFormat));
  const semver = new RegExp(policy.capability.semverPattern);
  const sha = new RegExp(policy.capability.sha256Pattern);
  const date = new RegExp(policy.capability.datePattern);
  const version = typeof prov.version === 'string' ? prov.version : null;
  if (!version || !semver.test(version)) errors.push('凭证 version 不是合法 SemVer');
  if (typeof prov.sha256 === 'string' && !sha.test(prov.sha256)) errors.push('凭证 sha256 不是 64 位小写十六进制');
  if (typeof prov.date === 'string' && !date.test(prov.date)) errors.push('凭证 date 不是 ISO 日期');
  if (prov.asset !== asset) errors.push('凭证 asset 与目录不一致：' + String(prov.asset));
  if (version !== capability.version) errors.push('能力版本不一致：manifest=' + String(capability.version) + '，copy=' + String(version));
  const entry = (manifest.entries ?? []).find((x) => x.asset === asset && x.source === prov.source);
  if (!entry) errors.push('平台能力清单未登记：' + asset + ' @ ' + String(prov.source));
  else {
    if ((entry.semver ?? entry.version) !== version) errors.push('平台能力清单版本不一致：' + asset);
    if (entry.side !== prov.side) errors.push('平台能力消费侧不一致：' + asset);
  }
  conditions.versioned = Boolean(version && semver.test(version) && entry);
  const files = listRelFiles(assetDir, new Set([policy.capability.provenanceFile]));
  const digest = createHash('sha256');
  for (const rel of [...files].sort()) {
    const bytes = fs.readFileSync(path.join(assetDir, rel));
    const fileHash = createHash('sha256').update(bytes).digest('hex');
    digest.update(toPosix(rel) + '\0' + fileHash + '\n');
  }
  if (typeof prov.sha256 === 'string' && digest.digest('hex') !== prov.sha256) errors.push('能力副本内容与出处凭证 sha256 不一致');
  const pkgManifestPath = path.join(assetDir, 'manifest.json');
  if (existsFile(pkgManifestPath)) {
    try {
      const pkgManifest = readJson<Json>(pkgManifestPath);
      const contractVersion = typeof pkgManifest.contractVersion === 'string' ? pkgManifest.contractVersion : pkgManifest.version;
      if (pkgManifest.capability !== asset || pkgManifest.version !== version || pkgManifest.side !== prov.side) errors.push('能力 manifest 身份、版本或消费侧与出处凭证不一致');
      if (contractVersion !== capability.contractVersion) errors.push('能力公开契约版本与产品声明不一致');
    } catch { errors.push('能力 manifest.json 无法解析'); }
  } else errors.push('能力副本缺少 manifest.json');
  const patterns = policy.capability.contractSurfacePatterns.map((p) => new RegExp(p));
  const hasSurface = files.some((rel) => patterns.some((re) => re.test(rel)));
  conditions.contractSurface = prov.admission?.contractSurface === true && entry?.contractSurface === true && hasSurface;
  if (!conditions.contractSurface) errors.push('能力包缺少契约面证据或声明未通过');
  conditions.removable = prov.admission?.removable === true && entry?.removable === true && removableTest(assetDir, asset, new Set([policy.capability.provenanceFile]));
  if (!conditions.removable) errors.push('能力包未通过可退出/卸载验证');
  if (projectSide === 'frontend' || projectSide === 'backend') {
    if (typeof prov.side === 'string' && ![projectSide, 'public'].includes(prov.side)) errors.push('跨消费侧能力误装：' + projectSide + ' 项目不能安装 ' + prov.side);
  }
  return { asset, version, conditions, errors, note: entry ? '来源 ' + String(prov.source) : '' };
}

export function checkProjectDir(dir: string, options: CheckProjectDirOptions = {}): GateProjectResult {
  const policy = options.policy ?? loadGateDefinition();
  const manifest = options.manifest ?? loadGateManifest();
  const root = path.resolve(dir);
  const errors: string[] = [];
  const notes: string[] = [];
  const assets: GateAssetResult[] = [];
  if (!existsDir(root)) return { ok: false, dir: toPosix(root), projectSide: null, assets, notes, errors: ['项目目录不存在：' + toPosix(root)] };
  let product: ProductManifest;
  try { product = readJson<ProductManifest>(path.join(root, policy.projectManifestFile)); }
  catch { return { ok: false, dir: toPosix(root), projectSide: null, assets, notes, errors: ['项目声明缺失或 JSON 无效：' + policy.projectManifestFile] }; }
  validateManifest(root, product, policy, errors, notes);
  const files = walkProject(root, policy, errors);
  validateSourceAndSecrets(root, product, files, policy, errors);
  const projectSide = typeof product.consumerSide === 'string' ? product.consumerSide : null;
  if (projectSide) notes.push('消费侧=' + projectSide);
  const assetsRoot = path.join(root, 'assets');
  const declared = new Map((product.capabilities ?? []).filter((x) => x.deliveryMode === 'vendored-copy').map((x) => [String(x.id), x]));
  if (existsDir(assetsRoot)) {
    for (const entry of fs.readdirSync(assetsRoot, { withFileTypes: true }).sort((a,b)=>a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.')) continue;
      if (!entry.isDirectory()) { errors.push('assets/ 中存在非能力包文件：' + entry.name); continue; }
      const capability = declared.get(entry.name);
      if (!capability) { errors.push('未声明的本地能力副本：assets/' + entry.name); continue; }
      const result = checkAsset(path.join(assetsRoot, entry.name), capability, manifest, policy, projectSide);
      assets.push(result);
      for (const error of result.errors) errors.push('assets/' + entry.name + '：' + error);
    }
  }
  for (const [id, capability] of declared) {
    if (!existsDir(path.join(assetsRoot, id))) errors.push('声明的 vendored-copy 能力不存在：assets/' + id);
    
  }
  return { ok: errors.length === 0, dir: toPosix(root), projectSide, assets, notes, errors };
}
, 'i').test(name);
  });
}

function validateManifest(root: string, manifest: ProductManifest, policy: Policy, errors: string[], notes: string[]): void {
  if (manifest.schema !== 'kaiwu.product/2') errors.push('project.config.json schema 必须为 kaiwu.product/2');
  if (typeof manifest.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(manifest.id)) errors.push('产品 id 必须为 kebab-case');
  if (typeof manifest.name !== 'string' || !manifest.name.trim()) errors.push('产品 name 必须非空');
  if (typeof manifest.kind !== 'string' || !['node-service','static-site','cli','worker','web-app','library','custom'].includes(manifest.kind)) errors.push('产品 kind 不受支持');
  if (!Array.isArray(manifest.runtimeTargets) || manifest.runtimeTargets.length === 0) errors.push('runtimeTargets 必须声明至少一个运行目标');
  else for (const target of manifest.runtimeTargets) {
    if (!['node','cloudflare-workers','browser','deno','bun','static'].includes(String(target.runtime))) errors.push('不支持的 runtime：' + String(target.runtime));
    if (typeof target.version !== 'string' || !target.version.trim()) errors.push('runtime target 缺少 version');
    if (target.entrypoint !== undefined) {
      if (typeof target.entrypoint !== 'string' || !safeRelative(target.entrypoint)) errors.push('运行时入口路径不安全：' + String(target.entrypoint));
      else if (!existsFile(path.resolve(root, target.entrypoint))) errors.push('运行时入口不存在：' + target.entrypoint);
    }
  }
  if (manifest.sourcePolicy?.language !== policy.sourcePolicy.language || manifest.sourcePolicy?.moduleSystem !== policy.sourcePolicy.moduleSystem) errors.push('sourcePolicy 必须声明 TypeScript + ESM');
  const commands = manifest.commands;
  if (!commands || typeof commands !== 'object' || Array.isArray(commands) || Object.keys(commands).length === 0) errors.push('commands 必须声明至少一条 argv 命令');
  else for (const [name, argv] of Object.entries(commands)) {
    if (!['typecheck','build','test','check','start'].includes(name) || !Array.isArray(argv) || argv.length === 0 || argv.some((v) => typeof v !== 'string' || !v.trim())) errors.push('命令 ' + name + ' 必须是非空 argv 字符串数组');
  }
  if (!Array.isArray(manifest.contracts)) errors.push('contracts 必须是数组（无边界时使用空数组）');
  else for (const contract of manifest.contracts) {
    if (typeof contract.path !== 'string' || !safeRelative(contract.path)) { errors.push('契约路径不安全：' + String(contract.path)); continue; }
    const file = path.resolve(root, contract.path);
    if (!within(root, file) || !existsFile(file)) { errors.push('声明契约不存在或越界：' + contract.path); continue; }
    if (contract.type === 'json-schema' || contract.path.endsWith('.json')) {
      try { readJson(file); } catch { errors.push('契约 JSON 无法解析：' + contract.path); }
    }
    if (typeof contract.version !== 'string' || !contract.version.trim()) errors.push('契约缺少版本：' + contract.path);
    if (!Array.isArray(contract.consumers)) errors.push('契约缺少 consumers 数组：' + contract.path);
  }
  if (!Array.isArray(manifest.capabilities)) errors.push('capabilities 必须是数组');
  else {
    const ids = new Set<string>();
    for (const capability of manifest.capabilities) {
      if (typeof capability.id !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/.test(capability.id)) errors.push('capability id 必须是安全的单段标识符');
      else if (ids.has(capability.id)) errors.push('capability id 重复：' + capability.id);
      else ids.add(capability.id);
      if (typeof capability.version !== 'string' || !capability.version.trim()) errors.push('capability ' + String(capability.id) + ' 缺少 version');
      if (!['vendored-copy','remote-adapter'].includes(String(capability.deliveryMode))) errors.push('capability ' + String(capability.id) + ' deliveryMode 无效');
      if (typeof capability.contractVersion !== 'string' || !capability.contractVersion.trim()) errors.push('capability ' + String(capability.id) + ' 缺少 contractVersion');
    }
  }
  for (const field of ['sourceRoots','generated','runtimeData'] as const) {
    const values = manifest.paths?.[field];
    if (values !== undefined) for (const value of values) {
      if (!safeRelative(value)) errors.push('paths.' + field + ' 路径不安全：' + value);
      else if (field === 'sourceRoots' && !existsDir(path.resolve(root, value))) errors.push('source root 不存在：' + value);
    }
  }
  for (const allowed of manifest.sourcePolicy?.allowedNonTypeScript ?? []) {
    if (typeof allowed.path !== 'string' || !safeRelative(allowed.path) || typeof allowed.reason !== 'string' || allowed.reason.trim().length < 8) errors.push('allowedNonTypeScript 必须提供安全 path 与具体 reason');
    else if (!existsFile(path.resolve(root, allowed.path))) errors.push('允许的非 TypeScript 文件不存在：' + allowed.path);
  }
  if (typeof manifest.maturity === 'string' && !['reference','prototype','active','release'].includes(manifest.maturity)) errors.push('maturity 无效：' + manifest.maturity);
  if (typeof manifest.role === 'string') notes.push('项目成熟度=' + String(manifest.maturity ?? 'reference') + '；' + manifest.role);
}

function validateSourceAndSecrets(root: string, manifest: ProductManifest, files: string[], policy: Policy, errors: string[]): void {
  const generated = [...(manifest.paths?.generated ?? []), ...(manifest.paths?.runtimeData ?? []), ...policy.sourcePolicy.generatedDirectories];
  const roots = manifest.paths?.sourceRoots?.length ? manifest.paths.sourceRoots : null;
  const allowed = new Set((manifest.sourcePolicy?.allowedNonTypeScript ?? []).map((x) => String(x.path)));
  const nonTs = new Set(policy.sourcePolicy.nonTypeScriptExtensions);
  for (const rel of files) {
    const base = path.basename(rel);
    if (secretName(base, policy.security.secretFilePatterns) && base !== '.env.example') errors.push('疑似密钥/私有凭证文件不得进入源码仓库：' + rel);
    const abs = path.join(root, rel);
    const ext = path.extname(rel).toLowerCase();
    const isGenerated = generated.some((p) => rel === p || rel.startsWith(p + '/'));
    const inSource = !roots || roots.some((r) => rel === r || rel.startsWith(r + '/'));
    if (!isGenerated && inSource && nonTs.has(ext) && !allowed.has(rel)) errors.push('第一方源码必须使用 TypeScript；非 TS 文件须在 sourcePolicy.allowedNonTypeScript 逐项说明：' + rel);
    if (['.ts','.tsx','.js','.mjs','.cjs','.json','.yaml','.yml','.toml'].includes(ext)) {
      const content = fs.readFileSync(abs, 'utf8');
      if (policy.security.privateKeyMarkers.some((marker) => content.includes(marker))) errors.push('文件内容疑似包含私钥：' + rel);
    }
  }
}

function removableTest(assetDir: string, assetName: string, ignore: Set<string>): boolean {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-project-gate-'));
  const target = path.join(tmp, 'assets', assetName);
  try {
    const files = listRelFiles(assetDir, ignore);
    if (!files.length) return false;
    for (const rel of files) {
      const dest = path.join(target, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(assetDir, rel), dest);
    }
    const copied = existsDir(target) && fs.readdirSync(target).length > 0;
    fs.rmSync(target, { recursive: true, force: true });
    return copied && !fs.existsSync(target) && fs.readdirSync(path.join(tmp, 'assets')).length === 0;
  } catch { return false; }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

function checkAsset(assetDir: string, capability: Capability, manifest: AssetManifest, policy: Policy, projectSide: string | null): GateAssetResult {
  const asset = String(capability.id);
  const errors: string[] = [];
  const conditions = { versioned: false, contractSurface: false, removable: false };
  const provPath = path.join(assetDir, policy.capability.provenanceFile);
  if (!existsFile(provPath)) return { asset, version: null, conditions, errors: ['缺少 .provenance.json 出处凭证'], note: '' };
  let prov: Provenance;
  try { prov = readJson<Provenance>(provPath); } catch { return { asset, version: null, conditions, errors: ['.provenance.json 无法解析'], note: '' }; }
  for (const field of policy.capability.requiredProvenanceFields) if (typeof prov[field] !== 'string' || !String(prov[field]).trim()) errors.push('凭证缺少字段：' + field);
  if (prov.provenanceFormat !== policy.capability.provenanceFormat) errors.push('凭证格式不符：' + String(prov.provenanceFormat));
  const semver = new RegExp(policy.capability.semverPattern);
  const sha = new RegExp(policy.capability.sha256Pattern);
  const date = new RegExp(policy.capability.datePattern);
  const version = typeof prov.version === 'string' ? prov.version : null;
  if (!version || !semver.test(version)) errors.push('凭证 version 不是合法 SemVer');
  if (typeof prov.sha256 === 'string' && !sha.test(prov.sha256)) errors.push('凭证 sha256 不是 64 位小写十六进制');
  if (typeof prov.date === 'string' && !date.test(prov.date)) errors.push('凭证 date 不是 ISO 日期');
  if (prov.asset !== asset) errors.push('凭证 asset 与目录不一致：' + String(prov.asset));
  if (version !== capability.version) errors.push('能力版本不一致：manifest=' + String(capability.version) + '，copy=' + String(version));
  const entry = (manifest.entries ?? []).find((x) => x.asset === asset && x.source === prov.source);
  if (!entry) errors.push('平台能力清单未登记：' + asset + ' @ ' + String(prov.source));
  else {
    if ((entry.semver ?? entry.version) !== version) errors.push('平台能力清单版本不一致：' + asset);
    if (entry.side !== prov.side) errors.push('平台能力消费侧不一致：' + asset);
  }
  conditions.versioned = Boolean(version && semver.test(version) && entry);
  const files = listRelFiles(assetDir, new Set([policy.capability.provenanceFile]));
  const patterns = policy.capability.contractSurfacePatterns.map((p) => new RegExp(p));
  const hasSurface = files.some((rel) => patterns.some((re) => re.test(rel)));
  conditions.contractSurface = prov.admission?.contractSurface === true && entry?.contractSurface === true && hasSurface;
  if (!conditions.contractSurface) errors.push('能力包缺少契约面证据或声明未通过');
  conditions.removable = prov.admission?.removable === true && entry?.removable === true && removableTest(assetDir, asset, new Set([policy.capability.provenanceFile]));
  if (!conditions.removable) errors.push('能力包未通过可退出/卸载验证');
  if (projectSide === 'frontend' || projectSide === 'backend') {
    if (typeof prov.side === 'string' && ![projectSide, 'public'].includes(prov.side)) errors.push('跨消费侧能力误装：' + projectSide + ' 项目不能安装 ' + prov.side);
  }
  return { asset, version, conditions, errors, note: entry ? '来源 ' + String(prov.source) : '' };
}

export function checkProjectDir(dir: string, options: CheckProjectDirOptions = {}): GateProjectResult {
  const policy = options.policy ?? loadGateDefinition();
  const manifest = options.manifest ?? loadGateManifest();
  const root = path.resolve(dir);
  const errors: string[] = [];
  const notes: string[] = [];
  const assets: GateAssetResult[] = [];
  if (!existsDir(root)) return { ok: false, dir: toPosix(root), projectSide: null, assets, notes, errors: ['项目目录不存在：' + toPosix(root)] };
  let product: ProductManifest;
  try { product = readJson<ProductManifest>(path.join(root, policy.projectManifestFile)); }
  catch { return { ok: false, dir: toPosix(root), projectSide: null, assets, notes, errors: ['项目声明缺失或 JSON 无效：' + policy.projectManifestFile] }; }
  validateManifest(root, product, policy, errors, notes);
  const files = walkProject(root, policy, errors);
  validateSourceAndSecrets(root, product, files, policy, errors);
  const projectSide = typeof product.consumerSide === 'string' ? product.consumerSide : null;
  if (projectSide) notes.push('消费侧=' + projectSide);
  const assetsRoot = path.join(root, 'assets');
  const declared = new Map((product.capabilities ?? []).filter((x) => x.deliveryMode === 'vendored-copy').map((x) => [String(x.id), x]));
  if (existsDir(assetsRoot)) {
    for (const entry of fs.readdirSync(assetsRoot, { withFileTypes: true }).sort((a,b)=>a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.')) continue;
      if (!entry.isDirectory()) { errors.push('assets/ 中存在非能力包文件：' + entry.name); continue; }
      const capability = declared.get(entry.name);
      if (!capability) { errors.push('未声明的本地能力副本：assets/' + entry.name); continue; }
      const result = checkAsset(path.join(assetsRoot, entry.name), capability, manifest, policy, projectSide);
      assets.push(result);
      for (const error of result.errors) errors.push('assets/' + entry.name + '：' + error);
    }
  }
  for (const [id, capability] of declared) {
    if (!existsDir(path.join(assetsRoot, id))) errors.push('声明的 vendored-copy 能力不存在：assets/' + id);
    if (capability.contractVersion !== capability.version) errors.push('能力 ' + id + ' 的 contractVersion 必须与 capability version 对齐');
  }
  return { ok: errors.length === 0, dir: toPosix(root), projectSide, assets, notes, errors };
}
