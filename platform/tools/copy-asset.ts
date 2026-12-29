#!/usr/bin/env node
/**
 * 平台资产拷源码分发器 + 出处凭证（零依赖纯 ESM）
 *
 * 用法：
 *   node platform/tools/copy-asset.ts <资产源路径> --project <项目根> [--as <资产名>]
 *   node platform/tools/copy-asset.ts --check <项目根>
 *   node platform/tools/copy-asset.ts --verify <项目根>
 *   node platform/tools/copy-asset.ts --self-test
 *
 * 口径：平台=带版本源码目录；拷贝留出处凭证；升级走显式同步；契约测试随拷常绿；
 *       平台桶映射项目目录落点；前端禁装后端、后端禁装前端；
 *       version=unknown 时按 asset+source 唯一命中资产版本清单补齐 SemVer（由资产版本清单独立解析，不依赖产品准入定义）。
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
interface ManifestEntry {
  asset: string;
  version?: string;
  semver: string;
  date?: string;
  source: string;
  side?: string;
  contractSurface?: boolean;
  removable?: boolean;
}
interface AssetManifest {
  resolution?: { unknownVersionNote?: string };
  entries: ManifestEntry[];
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MANIFEST = path.resolve(HERE, '../governance/standards/资产版本清单.json');
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const UNKNOWN_VERSION_NOTE = '按清单补齐';
export const UNKNOWN_VERSION = 'unknown';
export const loadAssetManifest = (manifestPath = DEFAULT_MANIFEST): AssetManifest => JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as AssetManifest;
export const PROVENANCE_FILE = '.provenance.json';
export const SIDES = ['frontend', 'backend', 'public'];
export type Side = 'frontend' | 'backend' | 'public';
export const BUCKET_SIDE: Record<string, Side> = {
  frontend: 'frontend',
  backend: 'backend',
  common: 'public',
  public: 'public',
};
export const VERSION_FILES = ['VERSION', 'VERSION.txt', 'version.txt', 'version.json', 'package.json'];
const IGNORED_NAMES = new Set([PROVENANCE_FILE, '.DS_Store', '.git', 'node_modules']);
const CONTRACT_PATTERNS = [
  /(^|\/)(contract|contracts|manifest|schema|schemas)(\/|$)/i,
  /(contract|manifest|schema|index)\.(json|mjs|js|ts|yaml|yml)$/i,
  /\.test\.(mjs|js|ts)$/,
  /README\.md$/i,
];

const toPosix = (p: unknown): string => String(p).split(path.sep).join('/');
const isInside = (target: string, base: string): boolean => {
  const rel = path.relative(base, target);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
};
const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const errorDetail = (err: unknown): string => {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return errorMessage(err);
};

/* ---------- 对外数据结构 ---------- */

export interface FileEntry {
  relPath: string;
  absPath: string;
}

export interface DigestInput {
  relPath: string;
  content: string | Buffer | Uint8Array;
}

export interface DigestResult {
  sha256: string;
  files: number;
  bytes: number;
}

export interface ProvenanceAdmission {
  versioned: boolean;
  contractSurface: boolean;
  removable: boolean;
}

export interface Provenance {
  provenanceFormat: string;
  asset: string;
  version: string;
  date: string;
  source: string;
  sha256: string;
  side: string;
  bucket?: string;
  kind?: string;
  files: number;
  contractTests: string[];
  admission: ProvenanceAdmission;
  upgrade: string;
  platformVersion?: string;
}

export interface AdmissionAssessment {
  versioned: boolean;
  contractSurface: boolean;
  removable: boolean;
  contractTests: string[];
  hints: string[];
}

export interface ManifestEntryHit {
  entry: ManifestEntry | null;
  error: string | null;
}

export interface VersionResolution {
  version: string;
  hit: ManifestEntry | null;
  note: string;
  error: string | null;
  admissionPass: boolean;
}

export type CheckStatus = '一致' | '有更新可同步' | '本地修改' | '本地修改且上游有更新' | '源已不存在';

export interface CheckSummary {
  '一致': number;
  '有更新可同步': number;
  '本地修改': number;
  '本地修改且上游有更新': number;
  '源已不存在': number;
}

export interface Violation {
  path: string;
  reason: string;
}

export interface CheckEntry {
  asset: string;
  status: CheckStatus;
  localModified: boolean;
  sideViolation: string | undefined;
  version: string;
  manifestHit: boolean;
  manifestNote: string;
  date: string;
  source: string;
  sha256: string;
  side: string;
}

export interface CheckReport {
  projectRoot: string;
  entries: CheckEntry[];
  violations: Violation[];
  summary: CheckSummary;
}

export interface DiffResult {
  added: string[];
  removed: string[];
  changed: string[];
  identical: boolean;
}

export interface DiffSuccessReport {
  asset: string;
  source: string;
  version: string | undefined;
  diff: DiffResult;
  error?: never;
}

export interface DiffErrorReport {
  asset: string;
  source?: string;
  version?: string | undefined;
  error: string;
  diff?: never;
}

export type DiffReport = DiffSuccessReport | DiffErrorReport;

export interface CopyAssetOptions {
  project?: string | undefined;
  as?: string | undefined;
  side?: string | undefined;
  projectSide?: string | undefined;
  sourceRoot?: string | undefined;
  manifest?: AssetManifest | undefined;
  /** 平台发布版本（来自 platform/releases/manifest.json）；写入出处凭证，供项目回答「装自哪个平台版本」 */
  platformVersion?: string | undefined;
  version?: string | undefined;
  date?: string | undefined;
  overwrite?: boolean | undefined;
}

export interface CopyAssetResult {
  target: string;
  provenance: Provenance;
  admissionHints: string[];
  manifestResolution: VersionResolution | null;
}

export interface CheckAssetsOptions {
  projectSide?: string | undefined;
  sourceRoot?: string | undefined;
  manifest?: AssetManifest | undefined;
}

export type UpgradeResult =
  | {
    applied: true;
    asset: string;
    source: string;
    diff: DiffResult;
    target: string;
    provenance: Provenance;
    localModified?: undefined;
  }
  | {
    applied: false;
    asset: string;
    source: string;
    diff: DiffResult;
    localModified: boolean;
    target: string;
    provenance?: undefined;
  };

export interface UpgradeOptions {
  apply?: boolean | undefined;
  allowOverwriteLocal?: boolean | undefined;
  sourceRoot?: string | undefined;
  manifest?: AssetManifest | undefined;
  projectSide?: string | undefined;
}

export interface ScanFile {
  file: string;
  sha256: string;
}

export interface SkippedFile {
  file: string;
  reason: string;
}

export interface Reference {
  file: string;
  line: number;
  type: string;
  snippet: string;
}

export interface UnknownItem {
  type: string;
  file: string;
  detail?: string;
  line?: number;
  snippet?: string;
}

export interface AliasEntry {
  config: string;
  key: string;
  target: string;
}

export interface ScanResult {
  projectRoot: string;
  assetId: string;
  installedPath: string;
  scannedFiles: ScanFile[];
  skippedFiles: SkippedFile[];
  references: Reference[];
  unknowns: UnknownItem[];
  aliases: AliasEntry[];
  scanDigest: string;
  decision: 'blocked' | 'removable';
}

export interface UninstallSummary {
  projectRoot: string;
  assetId: string;
  asset: string;
  installedPath: string;
  source: string;
  version: string;
  sha256: string;
  files: number;
  target: string;
  scannedFiles: ScanFile[];
  skippedFiles: SkippedFile[];
  references: Reference[];
  unknowns: UnknownItem[];
  scanDigest: string;
  decision: 'blocked' | 'removable';
}

export interface UninstallResult extends UninstallSummary {
  applied: boolean;
  blocked: boolean;
  reason?: string;
  remainingViolations?: Violation[];
}

export interface UninstallOptions {
  apply?: boolean | undefined;
  expectedScanDigest?: string | undefined;
  sourceRoot?: string | undefined;
}

export interface CopyAssetArgs {
  [key: string]: string | boolean | undefined;
  source?: string;
  asset?: string;
  project?: string;
  as?: string;
  side?: string;
  version?: string;
  manifest?: string;
  check?: string;
  verify?: string;
  diff?: string;
  upgrade?: string;
  uninstall?: string;
  'project-side'?: string;
  'source-root'?: string;
  resolve?: string;
  apply?: boolean;
  force?: boolean;
  sync?: boolean;
  'self-test'?: boolean;
  json?: boolean;
}

/** 纯函数：由「相对路径 → 内容」列表计算确定性 sha256（按路径排序） */
export function computeDigest(entries: DigestInput[]): DigestResult {
  const sorted = [...entries].sort((a, b) => (a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0));
  const hash = createHash('sha256');
  let bytes = 0;
  for (const { relPath, content } of sorted) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(String(content));
    const fileHash = createHash('sha256').update(data).digest('hex');
    hash.update(`${toPosix(relPath)}\0${fileHash}\n`);
    bytes += data.length;
  }
  return { sha256: hash.digest('hex'), files: sorted.length, bytes };
}

/** 纯函数：校验资产名是安全的单一路径段 */
export function assertSafeAssetName(name: unknown): string {
  if (typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes('..')) {
    throw new Error(`非法资产名：${String(name)}（仅允许字母/数字开头的安全单段名）`);
  }
  return name;
}

const isSide = (value: string): value is Side => SIDES.includes(value);

/** 纯函数：从源路径或显式参数判定消费侧 */
export function inferSide(sourceInput: unknown, explicitSide?: string): Side {
  if (explicitSide !== undefined) {
    if (!isSide(explicitSide)) throw new Error(`非法消费侧：${explicitSide}（允许 ${SIDES.join('/')}）`);
    return explicitSide;
  }
  const segments = String(sourceInput).split(/[\\/]/);
  for (let i = 0; i < segments.length; i++) {
    const bucket = segments[i];
    const prev = segments[i - 1];
    const side = bucket ? BUCKET_SIDE[bucket] : undefined;
    if ((prev === 'platform' || i === 0) && side) return side;
  }
  throw new Error(`无法从源路径判定消费侧：${sourceInput}（请显式传 --side frontend|backend|public）`);
}

/** 纯函数：从版本文件内容解析版本号，无则 unknown */
export function parseVersion(content: unknown, fileName: string): string {
  if (content == null) return UNKNOWN_VERSION;
  const text = typeof content === 'string' ? content.trim() : '';
  if (!text) return UNKNOWN_VERSION;
  if (fileName === 'version.json' || fileName === 'package.json') {
    try {
      const parsed = JSON.parse(text) as { version?: unknown; v?: unknown } | null;
      const v = parsed?.version ?? parsed?.v;
      return typeof v === 'string' && v.trim() ? v.trim() : UNKNOWN_VERSION;
    } catch {
      return UNKNOWN_VERSION;
    }
  }
  return text.split(/\r?\n/)[0]?.trim().replace(/^v(?=\d)/, '') || UNKNOWN_VERSION;
}

/** 按 asset+source 在资产版本清单中唯一查找登记项（口径对齐 检查准入定义.ts） */
export function resolveManifestEntry(asset: string, source: string, manifest: AssetManifest = loadAssetManifest()): ManifestEntryHit {
  const src = toPosix(String(source ?? '')).replace(/\/+$/, '');
  const hits = (manifest?.entries ?? []).filter((e) => e.asset === asset
    && toPosix(String(e.source ?? '')).replace(/\/+$/, '') === src);
  if (hits.length > 1) return { entry: null, error: `资产版本清单重复命中：${asset} + ${src}` };
  return { entry: hits[0] ?? null, error: null };
}

/** 凭证 version=unknown 时按 asset+source 唯一解析 SemVer；未命中保持 unknown 并明确提示准入①未过 */
export function resolveVersionFromManifest(asset: string, source: string, manifest: AssetManifest = loadAssetManifest()): VersionResolution {
  const { entry, error } = resolveManifestEntry(asset, source, manifest);
  if (error) return { version: UNKNOWN_VERSION, hit: null, note: '', error, admissionPass: false };
  if (!entry) {
    return {
      version: UNKNOWN_VERSION,
      hit: null,
      note: '',
      error: `准入①版本化存在未通过：version=${UNKNOWN_VERSION} 且资产版本清单未命中（asset=${asset}, source=${String(source ?? '')}）`,
      admissionPass: false,
    };
  }
  const semver = String(entry.semver ?? entry.version ?? '');
  if (!SEMVER_RE.test(semver)) {
    return { version: UNKNOWN_VERSION, hit: entry, note: '', error: `清单 semver 非合法 SemVer：${semver}`, admissionPass: false };
  }
  const noteFormat = manifest?.resolution?.unknownVersionNote ?? UNKNOWN_VERSION_NOTE;
  return {
    version: semver,
    hit: entry,
    note: `${noteFormat} ${semver}`,
    error: null,
    admissionPass: true,
  };
}

/** 纯函数：准入三条件中的「版本化存在 / 契约面」判定（可退出由实际卸载测试给出） */
export function assessAdmission(fileList: Array<string | { relPath: string }>, version: string): AdmissionAssessment {
  const relPaths = fileList.map((f) => toPosix(typeof f === 'string' ? f : f.relPath));
  const versioned = version !== UNKNOWN_VERSION && SEMVER_RE.test(String(version));
  const contractSurface = relPaths.some((p) => CONTRACT_PATTERNS.some((re) => re.test(p)));
  const contractTests = relPaths.filter((p) => /\.test\.(mjs|js|ts)$/.test(p));
  const hints: string[] = [];
  if (!versioned) hints.push(`准入①版本化存在：源目录无 VERSION/version.json/package.json 版本且资产版本清单未命中（当前记 ${UNKNOWN_VERSION}）`);
  if (!contractSurface) hints.push('准入②只暴露契约面：未发现 contract/manifest/schema/index/README 或契约测试，请确认公开面受控');
  hints.push('准入③可退出：已通过临时目录拷贝-卸载测试，项目侧删除 assets/<资产名>/ 即可退出');
  return { versioned, contractSurface, removable: true, contractTests, hints };
}

/** 纯函数：拒绝跨消费侧误装（前端禁装后端、后端禁装前端；public 两侧均可） */
export function assertSideAllowed(assetSide: string, projectSide?: string): boolean {
  if (!projectSide) return true;
  if (!isSide(projectSide)) throw new Error(`非法项目消费侧：${projectSide}`);
  if (assetSide !== 'public' && assetSide !== projectSide) {
    throw new Error(`跨消费侧误装：${projectSide} 项目禁止安装 ${assetSide} 资产（public 公共资产两侧通用）`);
  }
  return true;
}

/** 纯函数：生成出处凭证对象；version=unknown 时按 asset+source 唯一命中资产版本清单补齐 SemVer */
export function buildProvenance({
  asset,
  version,
  date,
  source,
  sha256,
  side,
  bucket,
  kind,
  files,
  admission,
  manifest,
  platformVersion,
}: {
  asset: string;
  version: string;
  date: string;
  source: string;
  sha256: string;
  side: string;
  bucket?: string | undefined;
  kind?: string | undefined;
  files: number;
  admission: Pick<AdmissionAssessment, 'versioned' | 'contractSurface' | 'removable' | 'contractTests'>;
  manifest?: AssetManifest | undefined;
  platformVersion?: string | undefined;
}): Provenance {
  let finalVersion = version;
  if (finalVersion === UNKNOWN_VERSION) {
    const resolved = resolveVersionFromManifest(asset, source, manifest);
    if (resolved.admissionPass) finalVersion = resolved.version;
  }
  return {
    provenanceFormat: 'kaiwu-copy-asset/1',
    asset,
    version: finalVersion,
    date,
    source,
    sha256,
    side,
    ...(bucket ? { bucket } : {}),
    ...(kind ? { kind } : {}),
    files,
    contractTests: admission.contractTests,
    admission: {
      versioned: admission.versioned || finalVersion !== UNKNOWN_VERSION,
      contractSurface: admission.contractSurface,
      removable: admission.removable,
    },
    upgrade: 'explicit-sync',
    ...(platformVersion ? { platformVersion } : {}),
  };
}

/** 纯函数：格式化 --check 清单 */
export function formatCheckReport(report: CheckReport): string {
  const lines = [`[copy-asset --check] ${toPosix(report.projectRoot)}`];
  for (const e of report.entries) {
    const status = e.status;
    const note = e.localModified ? '（本地拷贝已改动，与凭证摘要不符）' : '';
    const sideNote = e.sideViolation ? `（跨消费侧误装：${e.sideViolation}）` : '';
    const manifestNote = e.manifestNote
      ? `（${e.manifestNote}，清单命中）`
      : e.version === UNKNOWN_VERSION ? '（准入①未过：清单未命中）' : '';
    lines.push(`  [${status}] ${e.asset}  version=${e.version}${manifestNote}  side=${e.side}  sha256=${e.sha256.slice(0, 12)}…  source=${e.source}${note}${sideNote}`);
  }
  for (const v of report.violations) lines.push(`  [无凭证/违规] ${v.path}  ${v.reason}`);
  const s = report.summary;
  lines.push(`  汇总：一致 ${s['一致']} / 有更新可同步 ${s['有更新可同步']} / 本地修改 ${s['本地修改']} / 本地修改且上游有更新 ${s['本地修改且上游有更新']} / 源已不存在 ${s['源已不存在']} / 违规 ${report.violations.length}`);
  return lines.join('\n');
}

/* ---------- 文件系统层 ---------- */

export interface ListFilesOptions {
  /** 额外忽略规则（只对本次遍历生效，不改变资产拷贝的既有忽略集合）。 */
  ignore?: (name: string) => boolean;
}

export function listFiles(dir: string, options: ListFilesOptions = {}): FileEntry[] {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [];
  const out: FileEntry[] = [];
  const walk = (current: string, relBase: string): void => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (IGNORED_NAMES.has(entry.name) || options.ignore?.(entry.name) === true) continue;
      const abs = path.join(current, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(abs, rel);
      else if (entry.isFile()) out.push({ relPath: rel, absPath: abs });
    }
  };
  walk(dir, '');
  return out;
}

export function digestDirectory(dir: string, options: ListFilesOptions = {}): DigestResult {
  const files = listFiles(dir, options);
  return computeDigest(files.map((f) => ({ relPath: f.relPath, content: fs.readFileSync(f.absPath) })));
}

export function readVersion(sourceDir: string): string {
  for (const name of VERSION_FILES) {
    const file = path.join(sourceDir, name);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      const v = parseVersion(fs.readFileSync(file, 'utf8'), name);
      if (v !== UNKNOWN_VERSION) return v;
    }
  }
  return UNKNOWN_VERSION;
}

/** 把源绝对路径记成相对路径（相对项目根与源的最深公共祖先，通常为仓根） */
export function toSourceRelative(sourceAbs: string, projectRoot: string, sourceRoot?: string): string {
  const src = path.resolve(sourceAbs);
  const proj = path.resolve(projectRoot);
  if (sourceRoot) {
    const root = path.resolve(sourceRoot);
    if (!isInside(src, root)) throw new Error(`源路径不在 --source-root 内：${src} ∉ ${root}`);
    return toPosix(path.relative(root, src)) || '.';
  }
  // 优先以“源所属仓库根”归一化，避免产品仓库在平台仓库之外时把出处分录成跨仓相对路径（如 kaiwu/platform/...）。
  // 仓库根只认 .git：目录级 AGENTS.md 只是模块边界不是仓根，用它会把来源记成 components/button 这类
  // 与资产版本清单（platform/frontend/components/button）不一致的路径，导致产品门禁“平台能力清单未登记”。
  const findAncestor = (matcher: (dir: string) => boolean): string | null => {
    for (let a = path.dirname(src); ; a = path.dirname(a)) {
      if (matcher(a)) return a;
      if (path.dirname(a) === a) return null;
    }
  };
  let ownRoot: string | null = findAncestor((dir) => fs.existsSync(path.join(dir, '.git')))
    ?? findAncestor((dir) => fs.existsSync(path.join(dir, 'AGENTS.md')));
  if (ownRoot && isInside(src, ownRoot)) return toPosix(path.relative(ownRoot, src)) || '.';
  let best: string | null = null;
  for (let a = proj; ; a = path.dirname(a)) {
    if (isInside(src, a)) {
      if (!best) best = a;
      if (fs.existsSync(path.join(a, '.git')) || fs.existsSync(path.join(a, 'AGENTS.md'))) {
        best = a;
        break;
      }
    }
    if (path.dirname(a) === a) break;
  }
  return best ? toPosix(path.relative(best, src)) || '.' : toPosix(src);
}

export function resolveSourcePath(source: unknown, projectRoot: string, sourceRoot?: string): string | null {
  if (typeof source !== 'string' || !source) return null;
  if (path.isAbsolute(source)) return fs.existsSync(source) ? source : null;
  if (sourceRoot) {
    const root = path.resolve(sourceRoot);
    const candidate = path.resolve(root, source);
    if (isInside(candidate, root) && fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) return candidate;
    // 兼容历史出处：旧版拷贝可能把仓目录名前缀写进 source（如 kaiwu/platform/...），仅允许解析回同一 sourceRoot 内。
    const legacy = path.resolve(path.dirname(root), source);
    return isInside(legacy, root) && fs.existsSync(legacy) && fs.statSync(legacy).isDirectory() ? legacy : null;
  }
  for (let a = path.resolve(projectRoot); ; a = path.dirname(a)) {
    const candidate = path.resolve(a, source);
    if (fs.existsSync(candidate)) return candidate;
    if (path.dirname(a) === a) break;
  }
  const cwdCandidate = path.resolve(process.cwd(), source);
  return fs.existsSync(cwdCandidate) ? cwdCandidate : null;
}

/** 读项目声明的消费侧：project.json / project.config.json 的 assetSide / side / consumerSide / assets.side / assets.allowedSides */
export function getProjectSide(projectRoot: string, explicitSide?: string): string | undefined {
  if (explicitSide !== undefined) return inferSide('', explicitSide);
  for (const name of ['project.json', 'project.config.json']) {
    const file = path.join(projectRoot, name);
    if (!fs.existsSync(file)) continue;
    let json: unknown;
    try {
      json = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      continue;
    }
    const record = json && typeof json === 'object' ? json as Record<string, unknown> : {};
    const assets = record.assets && typeof record.assets === 'object' ? record.assets as Record<string, unknown> : undefined;
    const candidate = record.assetSide ?? record.consumerSide ?? record.side ?? assets?.side ?? assets?.consumerSide;
    if (typeof candidate === 'string' && isSide(candidate)) return candidate;
    if (Array.isArray(assets?.allowedSides)) {
      const sides = assets.allowedSides.filter((s): s is string => typeof s === 'string' && isSide(s));
      if (sides.length === 1 && sides[0] !== undefined) return sides[0];
    }
  }
  return undefined;
}

/** 实际卸载测试：临时目录拷贝后删除，确认可干净退出 */
export function verifyRemovable(sourceAbs: string, assetName: string, files: FileEntry[]): boolean {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-copy-asset-'));
  const target = path.join(tmp, 'assets', assetName);
  try {
    fs.mkdirSync(target, { recursive: true });
    for (const f of files) {
      const dest = path.join(target, f.relPath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(f.absPath, dest);
    }
    const copied = fs.existsSync(target) && fs.readdirSync(target).length > 0;
    fs.rmSync(target, { recursive: true, force: true });
    return copied && !fs.existsSync(target) && fs.readdirSync(path.join(tmp, 'assets')).length === 0;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function bucketAndKind(sourceAbs: string): { bucket: string | undefined; kind: string | undefined } {
  const parts = toPosix(path.resolve(sourceAbs)).split('/');
  const idx = parts.lastIndexOf('platform');
  const bucket = idx >= 0 ? parts[idx + 1] : undefined;
  if (bucket && BUCKET_SIDE[bucket]) {
    return { bucket, kind: parts[idx + 2] };
  }
  return { bucket: undefined, kind: undefined };
}

/** 主操作：拷源码 + 生成 .provenance.json */
export function copyAsset(sourceInput: string, options: CopyAssetOptions = {}): CopyAssetResult {
  const sourceAbs = path.resolve(sourceInput);
  if (!fs.existsSync(sourceAbs) || !fs.statSync(sourceAbs).isDirectory()) {
    throw new Error(`资产源目录不存在：${sourceAbs}`);
  }
  if (!options.project) throw new Error('缺少 --project <项目根>');
  const projectRoot = path.resolve(options.project);
  const asset = assertSafeAssetName(options.as ?? path.basename(sourceAbs));
  const side = inferSide(sourceAbs, options.side);
  const projectSide = getProjectSide(projectRoot, options.projectSide);
  assertSideAllowed(side, projectSide);

  const files = listFiles(sourceAbs);
  if (!files.length) throw new Error(`资产源目录为空：${sourceAbs}`);
  const sourceRel = toSourceRelative(sourceAbs, projectRoot, options.sourceRoot);
  const manifest = options.manifest ?? loadAssetManifest();
  let version = options.version ?? readVersion(sourceAbs);
  let manifestResolution: VersionResolution | null = null;
  if (version === UNKNOWN_VERSION) {
    manifestResolution = resolveVersionFromManifest(asset, sourceRel, manifest);
    if (manifestResolution.admissionPass) version = manifestResolution.version;
  }
  const digest = computeDigest(files.map((f) => ({ relPath: f.relPath, content: fs.readFileSync(f.absPath) })));
  const admission = assessAdmission(files, version);
  if (manifestResolution?.admissionPass) admission.hints.unshift(manifestResolution.note);
  admission.removable = verifyRemovable(sourceAbs, asset, files);
  if (!admission.removable) throw new Error(`准入③可退出校验失败：${asset}`);

  const target = path.join(projectRoot, 'assets', asset);
  if (fs.existsSync(target) && !options.overwrite) {
    throw new Error(`目标已存在：${toPosix(target)}（升级请走显式同步 --force/--sync，不自动覆盖）`);
  }

  // 显式覆盖/升级必须得到与源目录完全一致的副本：先移除旧副本，避免源已删除的文件残留导致 sha256 来源漂移。
  if (options.overwrite && fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(target, { recursive: true });
  for (const f of files) {
    const dest = path.join(target, f.relPath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(f.absPath, dest);
  }
  const { bucket, kind } = bucketAndKind(sourceAbs);
  const provenance = buildProvenance({
    asset,
    version,
    date: options.date ?? new Date().toISOString().slice(0, 10),
    source: sourceRel,
    sha256: digest.sha256,
    side,
    bucket,
    kind,
    files: digest.files,
    admission,
    manifest,
    platformVersion: options.platformVersion,
  });
  fs.writeFileSync(path.join(target, PROVENANCE_FILE), JSON.stringify(provenance, null, 2) + '\n');
  return { target, provenance, admissionHints: admission.hints, manifestResolution };
}

/** 项目门禁：assets/ 下每个资产包必须有合法 .provenance.json */
export function findProvenanceViolations(projectRoot: string): Violation[] {
  const assetsDir = path.join(projectRoot, 'assets');
  if (!fs.existsSync(assetsDir) || !fs.statSync(assetsDir).isDirectory()) return [];
  const violations: Violation[] = [];
  for (const entry of fs.readdirSync(assetsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const rel = `assets/${entry.name}`;
    const file = path.join(assetsDir, entry.name, PROVENANCE_FILE);
    if (!fs.existsSync(file)) {
      violations.push({ path: rel, reason: '缺少 .provenance.json 出处凭证' });
      continue;
    }
    try {
      const p = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
      for (const key of ['asset', 'version', 'date', 'source', 'sha256', 'side']) {
        if (p[key] === undefined || p[key] === null || p[key] === '') {
          violations.push({ path: rel, reason: `凭证缺少字段 ${key}` });
          break;
        }
      }
    } catch {
      violations.push({ path: rel, reason: '.provenance.json 解析失败' });
    }
  }
  return violations;
}

export function assertProvenance(projectRoot: string): true {
  const violations = findProvenanceViolations(projectRoot);
  if (violations.length) {
    throw new Error(`资产门禁拒绝：${violations.map((v) => `${v.path}(${v.reason})`).join('；')}`);
  }
  return true;
}

/** --check：只比对，不覆盖；输出「一致 / 有更新可同步 / 源已不存在」 */
export function checkAssets(projectRoot: string, options: CheckAssetsOptions = {}): CheckReport {
  const root = path.resolve(projectRoot);
  const assetsDir = path.join(root, 'assets');
  const violations = findProvenanceViolations(root);
  const projectSide = getProjectSide(root, options.projectSide);
  const manifest = options.manifest ?? loadAssetManifest();
  const entries: CheckEntry[] = [];
  const summary: CheckSummary = { '一致': 0, '有更新可同步': 0, '本地修改': 0, '本地修改且上游有更新': 0, '源已不存在': 0 };

  if (fs.existsSync(assetsDir) && fs.statSync(assetsDir).isDirectory()) {
    for (const dir of fs.readdirSync(assetsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!dir.isDirectory() || dir.name.startsWith('.')) continue;
      const assetDir = path.join(assetsDir, dir.name);
      const provFile = path.join(assetDir, PROVENANCE_FILE);
      if (!fs.existsSync(provFile)) continue;
      let prov: Provenance;
      try {
        prov = JSON.parse(fs.readFileSync(provFile, 'utf8')) as Provenance;
      } catch {
        continue;
      }
      const sourceAbs = resolveSourcePath(prov.source, root, options.sourceRoot);
      let status: CheckStatus;
      let localModified = false;
      if (!sourceAbs) {
        status = '源已不存在';
      } else {
        const sourceHash = digestDirectory(sourceAbs).sha256;
        const localHash = digestDirectory(assetDir).sha256;
        localModified = localHash !== prov.sha256;
        const upstreamChanged = sourceHash !== prov.sha256;
        if (localModified && upstreamChanged) status = '本地修改且上游有更新';
        else if (localModified) status = '本地修改';
        else if (upstreamChanged) status = '有更新可同步';
        else status = '一致';
        if (localModified) violations.push({ path: `assets/${dir.name}`, reason: '本地拷贝与凭证 sha256 不符' });
      }
      let sideViolation: string | undefined;
      try {
        assertSideAllowed(prov.side, projectSide);
      } catch (err) {
        sideViolation = errorMessage(err);
        violations.push({ path: `assets/${dir.name}`, reason: sideViolation });
      }
      let version = prov.version ?? UNKNOWN_VERSION;
      let manifestHit = false;
      let manifestNote = '';
      if (version === UNKNOWN_VERSION) {
        const resolved = resolveVersionFromManifest(prov.asset ?? dir.name, prov.source, manifest);
        manifestHit = resolved.admissionPass;
        if (manifestHit) {
          version = resolved.version;
          manifestNote = resolved.note;
        } else {
          violations.push({ path: `assets/${dir.name}`, reason: resolved.error ?? '' });
        }
      }
      summary[status]++;
      entries.push({
        asset: dir.name,
        status,
        localModified,
        sideViolation,
        version,
        manifestHit,
        manifestNote,
        date: prov.date,
        source: prov.source,
        sha256: prov.sha256,
        side: prov.side ?? 'unknown',
      });
    }
  }
  return { projectRoot: root, entries, violations, summary };
}

/** --diff：列出源能力包与项目拷贝的逐文件差异；只读，不覆盖目标 */
export function diffAsset(sourceDir: string, targetDir: string): DiffResult {
  const sourceFiles = new Map<string, Buffer>(listFiles(sourceDir).map((f) => [f.relPath, fs.readFileSync(f.absPath)]));
  const targetFiles = new Map<string, Buffer>(listFiles(targetDir).map((f) => [f.relPath, fs.readFileSync(f.absPath)]));
  const added: string[] = [];
  const removed: string[] = [];
  const changed: string[] = [];
  for (const [rel, buf] of sourceFiles) {
    if (!targetFiles.has(rel)) added.push(rel);
    else {
      const existing = targetFiles.get(rel);
      if (!existing || !buf.equals(existing)) changed.push(rel);
    }
  }
  for (const rel of targetFiles.keys()) if (!sourceFiles.has(rel)) removed.push(rel);
  const sort = (list: string[]): string[] => list.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  sort(added); sort(removed); sort(changed);
  return { added, removed, changed, identical: added.length + removed.length + changed.length === 0 };
}

export function diffProjectAssets(projectRoot: string, assetName?: string, options: { sourceRoot?: string | undefined } = {}): DiffReport[] {
  const root = path.resolve(projectRoot);
  const assetsDir = path.join(root, 'assets');
  const reports: DiffReport[] = [];
  if (!fs.existsSync(assetsDir)) return reports;
  const names = fs.readdirSync(assetsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .filter((name) => !assetName || name === assetName)
    .sort();
  for (const name of names) {
    const targetDir = path.join(assetsDir, name);
    const provFile = path.join(targetDir, PROVENANCE_FILE);
    if (!fs.existsSync(provFile)) continue;
    let prov: Provenance;
    try {
      prov = JSON.parse(fs.readFileSync(provFile, 'utf8')) as Provenance;
    } catch {
      reports.push({ asset: name, error: '.provenance.json 解析失败' });
      continue;
    }
    const sourceAbs = resolveSourcePath(prov.source, root, options.sourceRoot);
    if (!sourceAbs) {
      reports.push({ asset: name, source: prov.source, error: '源已不存在' });
      continue;
    }
    reports.push({ asset: name, source: prov.source, version: readVersion(sourceAbs), diff: diffAsset(sourceAbs, targetDir) });
  }
  return reports;
}

export function formatDiffReport(reports: DiffReport[]): string {
  const lines = ['[copy-asset --diff]'];
  for (const report of reports) {
    if (report.error !== undefined) {
      lines.push(`  [不可比对] ${report.asset}：${report.error}`);
      continue;
    }
    const { added, removed, changed, identical } = report.diff;
    lines.push(`  [${identical ? '一致' : '有差异'}] ${report.asset}  version=${report.version}  source=${report.source}`);
    for (const f of added) lines.push(`    + ${f}`);
    for (const f of removed) lines.push(`    - ${f}`);
    for (const f of changed) lines.push(`    ~ ${f}`);
  }
  return lines.join('\n');
}

/** 显式升级：默认只做差异审查；传 apply:true 才覆盖目标并刷新凭证 */
export function upgradeAsset(projectRoot: string, assetName: string, options: UpgradeOptions = {}): UpgradeResult {
  const root = path.resolve(projectRoot);
  const targetDir = path.join(root, 'assets', assetName);
  const provFile = path.join(targetDir, PROVENANCE_FILE);
  if (!fs.existsSync(provFile)) throw new Error(`资产不存在或缺少 ${PROVENANCE_FILE}：assets/${assetName}`);
  const prov = JSON.parse(fs.readFileSync(provFile, 'utf8')) as Provenance;
  const sourceAbs = resolveSourcePath(prov.source, root, options.sourceRoot);
  if (!sourceAbs) throw new Error(`源已不存在：${prov.source}`);
  const diff = diffAsset(sourceAbs, targetDir);
  const localModified = digestDirectory(targetDir).sha256 !== prov.sha256;
  if (!options.apply) return { applied: false, asset: assetName, source: prov.source, diff, localModified, target: targetDir };
  if (localModified && (diff.changed.length || diff.removed.length) && options.allowOverwriteLocal !== true) {
    throw new Error(`升级拒绝静默覆盖本地修改：assets/${assetName} 与凭证 sha256 不符且与上游有差异；请先备份/合并，确认覆盖请追加 --resolve=overwrite`);
  }
  const result = copyAsset(sourceAbs, {
    project: root,
    as: assetName,
    side: prov.side,
    overwrite: true,
    sourceRoot: options.sourceRoot,
    manifest: options.manifest,
    projectSide: options.projectSide,
  });
  return { applied: true, asset: assetName, source: prov.source, diff, target: result.target, provenance: result.provenance };
}

/** 显式卸载：默认只读预览；--apply 才删除本地副本，拒绝删除仍被源码引用的资产，不动平台源 */
/** 阶段 1.1.3：项目级 fail-closed 引用扫描（全项目根、扩展名与语法覆盖、unknown 阻断） */
const SCAN_EXT = new Set(['.mjs', '.cjs', '.js', '.ts', '.jsx', '.tsx', '.vue', '.svelte', '.astro',
  '.html', '.css', '.scss', '.sass', '.less', '.json', '.jsonc', '.yaml', '.yml', '.toml', '.md', '.mdx']);
const SCAN_SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', '.local', '.next', '.cache']);
const MAX_SCAN_BYTES = 2 * 1024 * 1024;
const sha256Text = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

function parseAliases(root: string, assetName: string): AliasEntry[] {
  const aliases: AliasEntry[] = [];
  for (const file of ['tsconfig.json', 'jsconfig.json', 'package.json']) {
    const abs = path.join(root, file);
    if (!fs.existsSync(abs)) continue;
    const data = JSON.parse(fs.readFileSync(abs, 'utf8')) as {
      compilerOptions?: { paths?: Record<string, unknown> };
      imports?: Record<string, unknown>;
    } | null;
    const paths = data?.compilerOptions?.paths ?? data?.imports ?? {};
    for (const [key, val] of Object.entries(paths)) {
      const vals = Array.isArray(val) ? val : [val];
      for (const target of vals) {
        if (typeof target !== 'string') continue;
        if (target.includes(`assets/${assetName}`) || target.includes('assets/*')) {
          aliases.push({ config: file, key: key.replace(/\*$/, ''), target });
        }
      }
    }
  }
  return aliases;
}

export function scanAssetReferences(projectRoot: string, assetName: string): ScanResult {
  const root = path.resolve(projectRoot);
  const name = assertSafeAssetName(assetName);
  const installedPath = `assets/${name}`;
  const targetDir = path.join(root, 'assets', name);
  const scannedFiles: ScanFile[] = [];
  const skippedFiles: SkippedFile[] = [];
  const references: Reference[] = [];
  const unknowns: UnknownItem[] = [];
  let aliases: AliasEntry[] = [];
  try { aliases = parseAliases(root, name); }
  catch (e) { unknowns.push({ type: 'alias_config_error', file: 'tsconfig/json', detail: errorMessage(e) }); }

  const matchers: Array<{ type: string; re: RegExp }> = [
    { type: 'esm-import', re: /\b(?:import|export)\b[^;\n]*?from\s*['"`]([^'"`]+)['"`]/g },
    { type: 'side-effect-import', re: /\bimport\s*['"`]([^'"`]+)['"`]/g },
    { type: 'dynamic-import', re: /\bimport\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g },
    { type: 'commonjs-require', re: /\brequire\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g },
    { type: 'css-url-import', re: /(?:@import|url\()\s*['"`]?([^'"`)\s]+)['"`]?/g },
    { type: 'html-attr', re: /\b(?:src|href)\s*=\s*['"`]([^'"`]+)['"`]/g },
    { type: 'static-path', re: /['"`]([^'"`\s]*assets\/[^'"`\s]*)['"`]/g },
  ];

  const walk = (dir: string): void => {
    let ents: fs.Dirent[];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); }
    catch (e) { unknowns.push({ type: 'io_error', file: toPosix(path.relative(root, dir)), detail: errorDetail(e) }); return; }
    for (const ent of ents) {
      const p = path.join(dir, ent.name);
      const rel = toPosix(path.relative(root, p));
      if (ent.isSymbolicLink()) {
        let real: string;
        try { real = fs.realpathSync(p); }
        catch (e) { unknowns.push({ type: 'symlink_escape', file: rel, detail: errorDetail(e) }); continue; }
        if (!real.startsWith(root + path.sep)) { unknowns.push({ type: 'symlink_escape', file: rel, detail: real }); continue; }
        skippedFiles.push({ file: rel, reason: 'symlink' });
        continue;
      }
      if (ent.isDirectory()) {
        if (SCAN_SKIP_DIRS.has(ent.name)) { skippedFiles.push({ file: rel + '/', reason: 'excluded_dir' }); continue; }
        if (rel === 'assets') { walk(p); continue; }
        if (rel.startsWith('assets/')) { skippedFiles.push({ file: rel + '/', reason: 'installed_asset_package' }); continue; }
        walk(p);
        continue;
      }
      if (!ent.isFile()) { skippedFiles.push({ file: rel, reason: 'non_file' }); continue; }
      if (!SCAN_EXT.has(path.extname(ent.name))) { skippedFiles.push({ file: rel, reason: 'unsupported_ext' }); continue; }
      let stat: fs.Stats;
      try { stat = fs.statSync(p); }
      catch (e) { unknowns.push({ type: 'io_error', file: rel, detail: errorDetail(e) }); continue; }
      if (stat.size > MAX_SCAN_BYTES) { unknowns.push({ type: 'oversized_file', file: rel, detail: String(stat.size) }); continue; }
      let text: string;
      try {
        const buf = fs.readFileSync(p);
        text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      } catch (e) { unknowns.push({ type: 'invalid_encoding_or_unreadable', file: rel, detail: errorDetail(e) }); continue; }
      scannedFiles.push({ file: rel, sha256: sha256Text(text) });
      const dynamicPattern = new RegExp(`assets[/\\\\][^\\s'"\`]*\\$\\{|\\$\\{[^}]*\\}\\s*[/\\\\]?assets[/\\\\]${name}|assets\\s*\\+\\s*['"\`]${name}`, 'i');
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line === undefined) continue;
        if (line.includes('assets/') && line.includes('${') && (line.includes(name) || /\b(import|require|fetch|src|href|url)\b|=\s*`/.test(line))) {
          const hasConcreteOtherAsset = /assets\/[a-z][a-z0-9-]+\//.test(line) && !line.includes(`assets/${name}`);
          if (!hasConcreteOtherAsset) {
            unknowns.push({ type: 'unknown_dynamic_reference', file: rel, line: i + 1, snippet: line.trim().slice(0, 120) });
          }
        }
        for (const m of matchers) {
          m.re.lastIndex = 0;
          let hit: RegExpExecArray | null;
          while ((hit = m.re.exec(line)) !== null) {
            const spec = hit[1] ?? '';
            const normalized = spec.replace(/\\/g, '/');
            const aliasHit = aliases.some((a) => normalized.startsWith(a.key) && normalized.includes(name));
            const direct = normalized.includes(`${installedPath}/`) || normalized === installedPath
              || normalized.includes(`../${installedPath}`) || normalized.includes(`./${installedPath}`);
            if (direct || aliasHit) {
              references.push({ file: rel, line: i + 1, type: m.type, snippet: line.trim().slice(0, 120) });
            }
            if (normalized.includes('assets/') && normalized.includes('${') && (normalized.includes(name) || /\$\{[^}]*asset/i.test(normalized))) {
              unknowns.push({ type: 'unknown_dynamic_reference', file: rel, line: i + 1, snippet: line.trim().slice(0, 120) });
            }
          }
        }
        if (line.includes(`${installedPath}/`) || line.includes(`../${installedPath}`)) {
          if (!references.some((r) => r.file === rel && r.line === i + 1)) {
            references.push({ file: rel, line: i + 1, type: 'static-path', snippet: line.trim().slice(0, 120) });
          }
        }
      }
    }
  };
  walk(root);
  const snapshot = {
    projectRoot: root, assetId: name, installedPath,
    scannedFiles, skippedFiles, references, unknowns, aliases,
  };
  const scanDigest = sha256Text(JSON.stringify({
    scannedFiles, skippedFiles: skippedFiles.map((s) => s.file), references, unknowns, aliases,
  }));
  const decision: 'blocked' | 'removable' = unknowns.length ? 'blocked' : (references.length ? 'blocked' : 'removable');
  return { ...snapshot, scanDigest, decision };
}

export function uninstallAsset(projectRoot: string, assetName: string, options: UninstallOptions = {}): UninstallResult {
  const root = path.resolve(projectRoot);
  const name = assertSafeAssetName(assetName);
  const targetDir = path.join(root, 'assets', name);
  const provFile = path.join(targetDir, PROVENANCE_FILE);
  if (!fs.existsSync(provFile)) throw new Error(`资产不存在或缺少 ${PROVENANCE_FILE}：assets/${name}`);
  const prov = JSON.parse(fs.readFileSync(provFile, 'utf8')) as Provenance;
  const scan = scanAssetReferences(root, name);
  const summary: UninstallSummary = {
    projectRoot: root,
    assetId: name,
    asset: name,
    installedPath: scan.installedPath,
    source: prov.source,
    version: prov.version,
    sha256: prov.sha256,
    files: prov.files,
    target: targetDir,
    scannedFiles: scan.scannedFiles,
    skippedFiles: scan.skippedFiles,
    references: scan.references,
    unknowns: scan.unknowns,
    scanDigest: scan.scanDigest,
    decision: scan.decision,
  };
  if (scan.decision !== 'removable') {
    return { ...summary, applied: false, blocked: true, reason: scan.unknowns.length
      ? '扫描存在 unknown/fail-closed 项或 IO/越界错误，禁止卸载'
      : '存在消费侧引用，先移除引用再卸载' };
  }
  if (!options.apply) return { ...summary, applied: false, blocked: false, reason: '仅预览；确认后追加 --apply 并传入预览 scanDigest' };
  if (typeof options.expectedScanDigest !== 'string' || options.expectedScanDigest !== scan.scanDigest) {
    return { ...summary, applied: false, blocked: true, reason: '预览后扫描快照变化或缺少 expectedScanDigest，请重新预览' };
  }
  // 删除范围严格限制在 provenance 声明的安装目录，拒绝符号链接/路径逃逸
  let realTarget: string;
  try { realTarget = fs.realpathSync(targetDir); }
  catch (e) { return { ...summary, applied: false, blocked: true, reason: `安装目录无法解析：${errorMessage(e)}` }; }
  const realRoot = fs.realpathSync(root);
  if (!realTarget.startsWith(realRoot + path.sep) || path.relative(realRoot, realTarget).split(path.sep).join('/') !== `assets/${name}`) {
    return { ...summary, applied: false, blocked: true, reason: '安装目录路径越界或符号链接逃逸，拒绝删除' };
  }
  fs.rmSync(targetDir, { recursive: true, force: true });
  const remaining = checkAssets(root, { sourceRoot: options.sourceRoot });
  return { ...summary, applied: true, blocked: false, remainingViolations: remaining.violations };
}

/* ---------- 自测 ---------- */

export function runSelfTest(): { passed: number; total: number; failed: number } {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-copy-asset-selftest-'));
  const results: Array<{ name: string; ok: boolean; error?: string }> = [];
  const check = (name: string, fn: () => void): void => {
    try {
      fn();
      results.push({ name, ok: true });
      console.log(`  PASS  ${name}`);
    } catch (err) {
      const message = errorMessage(err);
      results.push({ name, ok: false, error: message });
      console.log(`  FAIL  ${name}: ${message}`);
    }
  };
  const makePkg = (dir: string, version: string, extra: Record<string, unknown> = {}): string => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', version, ...extra }, null, 2));
    fs.writeFileSync(path.join(dir, 'index.mjs'), 'export const ok = true;\n');
    fs.writeFileSync(path.join(dir, 'index.test.ts'), 'export const tested = true;\n');
    return dir;
  };
  const makeProject = (dir: string, side: string): string => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ id: 'demo', side }, null, 2));
    return dir;
  };
  try {
    const frontendSrc = makePkg(path.join(tmp, 'platform', 'frontend', 'tokens', 'colors'), '1.2.3');
    const backendSrc = makePkg(path.join(tmp, 'platform', 'backend', 'api', 'auth'), '2.0.0');
    const project = makeProject(path.join(tmp, 'project'), 'frontend');

    check('正例：拷贝前端能力包并生成完整凭证', () => {
      const { target, provenance } = copyAsset(frontendSrc, { project });
      if (provenance.asset !== 'colors' || provenance.version !== '1.2.3' || provenance.side !== 'frontend') {
        throw new Error('凭证 asset/version/side 错误');
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(provenance.date)) throw new Error('凭证 date 非 ISO 日期');
      if (!provenance.source.includes('platform/frontend/tokens/colors')) throw new Error('凭证 source 非源相对路径');
      if (provenance.sha256 !== digestDirectory(path.join(target)).sha256) throw new Error('sha256 与拷贝内容不符');
      if (!provenance.admission.versioned || !provenance.admission.contractSurface || !provenance.admission.removable) {
        throw new Error('准入三条件未全通过');
      }
      if (!provenance.contractTests.includes('index.test.ts')) throw new Error('契约测试未随拷记录');
      assertProvenance(project);
    });

    check('正例：--check 一致', () => {
      const report = checkAssets(project);
      if (report.summary['一致'] !== 1 || report.violations.length) throw new Error('未判为一致');
    });

    check('反例：拒绝跨消费侧误装（前端项目装后端资产）', () => {
      let threw = false;
      try {
        copyAsset(backendSrc, { project });
      } catch (e) {
        threw = /跨消费侧误装/.test(errorMessage(e));
      }
      if (!threw) throw new Error('未拒绝跨消费侧误装');
    });

    check('反例：拒绝无 .provenance.json 的资产包', () => {
      fs.mkdirSync(path.join(project, 'assets', 'rogue'), { recursive: true });
      fs.writeFileSync(path.join(project, 'assets', 'rogue', 'index.mjs'), 'export {};\n');
      let threw = false;
      try {
        assertProvenance(project);
      } catch (e) {
        threw = /缺少 \.provenance\.json/.test(errorMessage(e));
      }
      fs.rmSync(path.join(project, 'assets', 'rogue'), { recursive: true, force: true });
      if (!threw) throw new Error('未拒绝无凭证资产包');
    });

    check('反例：拒绝覆盖既有资产（升级走显式同步）', () => {
      let threw = false;
      try {
        copyAsset(frontendSrc, { project });
      } catch (e) {
        threw = /显式同步/.test(errorMessage(e));
      }
      if (!threw) throw new Error('未拒绝自动覆盖');
    });

    check('反例：拒绝路径穿越资产名', () => {
      let threw = false;
      try {
        assertSafeAssetName('../evil');
      } catch {
        threw = true;
      }
      if (!threw) throw new Error('未拒绝非法资产名');
    });

    check('反例：--check 检出有更新可同步且不自动覆盖', () => {
      const before = fs.readFileSync(path.join(project, 'assets', 'colors', 'index.mjs'), 'utf8');
      fs.appendFileSync(path.join(frontendSrc, 'index.mjs'), 'export const next = true;\n');
      const report = checkAssets(project);
      if (report.summary['有更新可同步'] !== 1) throw new Error('未检出更新');
      if (fs.readFileSync(path.join(project, 'assets', 'colors', 'index.mjs'), 'utf8') !== before) {
        throw new Error('--check 自动覆盖了目标');
      }
      const synced = copyAsset(frontendSrc, { project, overwrite: true });
      if (checkAssets(project).summary['一致'] !== 1) throw new Error('显式同步后未恢复一致');
      if (synced.provenance.version !== '1.2.3') throw new Error('显式同步凭证异常');
    });

    check('反例：本地修改后升级拒绝静默覆盖，显式 resolve 才同步', () => {
      const localFile = path.join(project, 'assets', 'colors', 'index.mjs');
      fs.appendFileSync(localFile, 'export const localPatch = true;\n');
      fs.appendFileSync(path.join(frontendSrc, 'index.mjs'), 'export const upstream = true;\n');
      const report = checkAssets(project);
      if (report.entries[0]!.status !== '本地修改且上游有更新') throw new Error('未识别本地修改且上游有更新');
      let threw = false;
      try {
        upgradeAsset(project, 'colors', { apply: true });
      } catch (e) {
        threw = /拒绝静默覆盖本地修改/.test(errorMessage(e));
      }
      if (!threw) throw new Error('升级静默覆盖了本地修改');
      if (!fs.readFileSync(localFile, 'utf8').includes('localPatch')) throw new Error('本地修改丢失');
      upgradeAsset(project, 'colors', { apply: true, allowOverwriteLocal: true });
      if (checkAssets(project).summary['一致'] !== 1) throw new Error('显式覆盖后未恢复一致');
    });

    check('反例：--check 检出源已不存在', () => {
      fs.rmSync(frontendSrc, { recursive: true, force: true });
      const report = checkAssets(project);
      if (report.summary['源已不存在'] !== 1) throw new Error('未检出源已不存在');
    });

    check('正例：可退出（删除资产包后门禁恢复干净）', () => {
      fs.rmSync(path.join(project, 'assets', 'colors'), { recursive: true, force: true });
      assertProvenance(project);
    });

    check('正例：版本缺失记 unknown 并给准入提示', () => {
      const noVer = path.join(tmp, 'no-version');
      fs.mkdirSync(noVer, { recursive: true });
      fs.writeFileSync(path.join(noVer, 'index.mjs'), 'export const a = 1;\n');
      const { provenance, admissionHints } = copyAsset(noVer, { project, as: 'noversion', side: 'public' });
      if (provenance.version !== 'unknown') throw new Error('版本未记 unknown');
      if (!admissionHints.some((h) => h.includes('版本化存在'))) throw new Error('缺少版本化提示');
      fs.rmSync(path.join(project, 'assets', 'noversion'), { recursive: true, force: true });
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`[copy-asset --self-test] ${results.length - failed}/${results.length} 通过`);
  return { passed: results.length - failed, total: results.length, failed };
}

/* ---------- CLI ---------- */

export function parseArgs(argv: string[]): CopyAssetArgs {
  const args: CopyAssetArgs = {};
  const booleans = new Set(['self-test', 'force', 'sync', 'apply', 'json']);
  const targets = new Set(['check', 'verify', 'diff', 'upgrade', 'uninstall']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === undefined) continue;
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (booleans.has(key)) {
        args[key] = true;
        continue;
      }
      if (targets.has(key)) {
        const value = argv[i + 1];
        if (value === undefined || value.startsWith('--')) throw new Error(`参数 ${a} 缺少值`);
        args[key] = value;
        i += 1;
        const next = argv[i + 1];
        if ((key === 'diff' || key === 'upgrade' || key === 'uninstall') && next && !next.startsWith('--')) {
          const asset = argv[++i];
          if (asset !== undefined) args.asset = asset;
        }
        continue;
      }
      const val = argv[i + 1];
      if (val === undefined || val.startsWith('--')) throw new Error(`参数 ${a} 缺少值`);
      args[key] = val;
      i += 1;
    } else if (!args.source) {
      args.source = a;
    } else {
      throw new Error(`未知参数：${a}`);
    }
  }
  return args;
}

export function main(argv: string[] = process.argv.slice(2)): number {
  const args = parseArgs(argv);
  const manifest = args.manifest ? loadAssetManifest(path.resolve(args.manifest)) : undefined;
  if (args['self-test']) {
    const r = runSelfTest();
    return r.failed ? 1 : 0;
  }
  if (args.check) {
    const report = checkAssets(args.check, { projectSide: args['project-side'], sourceRoot: args['source-root'], manifest });
    console.log(formatCheckReport(report));
    return report.violations.length ? 1 : 0;
  }
  if (args.verify) {
    assertProvenance(args.verify);
    const report = checkAssets(args.verify, { projectSide: args['project-side'], sourceRoot: args['source-root'], manifest });
    if (report.violations.length) {
      console.error(`[copy-asset --verify] 拒绝：${report.violations.map((v) => `${v.path}(${v.reason})`).join('；')}`);
      return 1;
    }
    console.log(`[copy-asset --verify] 门禁通过：${report.entries.length} 个资产包均有出处凭证且消费侧合规`);
    return 0;
  }
  if (args.diff) {
    const reports = diffProjectAssets(args.diff, args.asset, { sourceRoot: args['source-root'] });
    console.log(formatDiffReport(reports));
    return reports.some((r) => r.error) ? 1 : 0;
  }
  if (args.upgrade) {
    if (!args.asset) throw new Error('--upgrade 需要 <项目根> <资产名>');
    const result = upgradeAsset(args.upgrade, args.asset, {
      apply: Boolean(args.apply),
      allowOverwriteLocal: args.resolve === 'overwrite',
      sourceRoot: args['source-root'],
      manifest,
      projectSide: args['project-side'],
    });
    console.log(formatDiffReport([{ asset: result.asset, source: result.source, version: result.provenance?.version, diff: result.diff }]));
    console.log(result.applied
      ? `[copy-asset --upgrade] 已显式同步：assets/${result.asset} → version=${result.provenance.version}`
      : `[copy-asset --upgrade] 仅差异审查，未写入；确认后追加 --apply 执行同步`);
    return 0;
  }
  if (args.uninstall) {
    if (!args.asset) throw new Error('--uninstall 需要 <项目根> <资产名>');
    const options = { apply: Boolean(args.apply), sourceRoot: args['source-root'] };
    const preview = uninstallAsset(args.uninstall, args.asset, { apply: false, sourceRoot: args['source-root'] });
    const result = args.apply && !preview.blocked
      ? uninstallAsset(args.uninstall, args.asset, { ...options, expectedScanDigest: preview.scanDigest })
      : preview;
    console.log(`[copy-asset --uninstall] ${result.asset} version=${result.version} source=${result.source} sha256=${result.sha256}`);
    if (result.blocked) console.error(`  拒绝卸载：${result.reason}；引用：${result.references.map((r) => `${r.file}:${r.line}`).join('、')}；unknown：${result.unknowns.length}`);
    else if (result.applied) console.log(`  已删除本地副本 ${toPosix(path.relative(process.cwd(), result.target))}；剩余副本门禁违规 ${result.remainingViolations!.length} 条`);
    else console.log(`  ${result.reason}；文件数 ${result.files}，扫描 ${result.scannedFiles.length} 文件，消费侧引用 ${result.references.length} 处，scanDigest=${result.scanDigest}`);
    return result.blocked ? 1 : 0;
  }
  if (!args.source) {
    console.log('用法：node platform/tools/copy-asset.ts <资产源路径> --project <项目根> [--as <资产名>] [--side frontend|backend|public] [--source-root <目录>] [--manifest <json>] [--force|--sync]');
    console.log('      node platform/tools/copy-asset.ts --check <项目根> [--source-root <目录>] | --verify <项目根>');
    console.log('      node platform/tools/copy-asset.ts --diff <项目根> [资产名] | --upgrade <项目根> <资产名> [--apply] | --self-test');
    console.log('      node platform/tools/copy-asset.ts --uninstall <项目根> <资产名> [--apply]  # 默认只读预览，--apply 删除本地副本');
    return 2;
  }
  const { target, provenance, admissionHints } = copyAsset(args.source, {
    project: args.project,
    as: args.as,
    side: args.side,
    projectSide: args['project-side'],
    sourceRoot: args['source-root'],
    manifest,
    version: args.version,
    overwrite: Boolean(args.force || args.sync),
  });
  console.log(`[copy-asset] 已拷贝 ${provenance.source} → ${toPosix(path.relative(process.cwd(), target) || target)}`);
  console.log(`  凭证：${JSON.stringify({
    asset: provenance.asset,
    version: provenance.version,
    date: provenance.date,
    source: provenance.source,
    sha256: provenance.sha256,
    side: provenance.side,
    files: provenance.files,
    contractTests: provenance.contractTests,
    admission: provenance.admission,
  })}`);
  for (const hint of admissionHints) console.log(`  ${hint}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (err) {
    console.error(`[copy-asset] 错误：${errorMessage(err)}`);
    process.exitCode = 1;
  }
}
