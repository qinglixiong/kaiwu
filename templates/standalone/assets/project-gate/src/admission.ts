/**
 * 项目级自包含准入判定（随 project-gate 能力包拷入项目，零平台路径依赖）。
 * 判定口径是 platform/governance/standards/准入定义.json 与资产版本清单在本包打包时的冻结副本；
 * 平台口径变化时通过 copy-asset 显式升级，不在运行时回读主仓。
 */
import type { GateDefinition, GateManifest, GateAssetResult, GateProjectResult, GateProfile, CheckProjectDirOptions, Provenance, GateDerived, ListedDir, ManifestEntryHit } from './types.d.ts';
export type { GateDefinition, GateManifestEntry, GateManifest, GateAssetResult, GateProjectResult, GateProfile, CheckProjectDirOptions, Provenance, GateDerived, ListedDir, ManifestEntryHit } from './types.d.ts';


import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEF_PATH = path.resolve(HERE, '../data/admission.json');
const MANIFEST_PATH = path.resolve(HERE, '../data/asset-manifest.json');

const toPosix = (p: unknown): string => String(p).split(path.sep).join('/');
const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8')) as T;
const existsDir = (p: string): boolean => fs.existsSync(p) && fs.statSync(p).isDirectory();
const readdirSorted = (dir: string): fs.Dirent[] => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
const lineCount = (file: string): number => fs.readFileSync(file, 'utf8').split('\n').length;

export function loadGateDefinition(): GateDefinition {
  return readJson<GateDefinition>(DEF_PATH);
}

export function loadGateManifest(): GateManifest {
  return readJson<GateManifest>(MANIFEST_PATH);
}

export function derived(def: GateDefinition): GateDerived {
  const admission = def.asset.admission;
  const kinds = new Set<string>();
  for (const bucket of Object.values(def.platform.buckets)) for (const kind of Object.keys(bucket.kinds ?? {})) kinds.add(kind);
  return {
    allowedDirs: def.project.topLevelDirs.allowed,
    requiredDirs: def.project.topLevelDirs.required,
    forbiddenDirs: def.project.topLevelDirs.forbidden,
    allowedEntryFiles: def.project.topLevelDirs.allowedEntryFiles,
    projectConfigFile: def.project.topLevelDirs.projectConfigFile,
    slotNames: [def.platform.experimental.slot, def.platform.inbox.slot],
    sides: Object.values(def.platform.buckets).map((b) => b.side),
    kinds,
    sideFields: def.project.assetSideRule.projectSideFields,
    allowedAssetSidesByProjectSide: def.project.assetSideRule.allowedAssetSidesByProjectSide,
    provenanceFields: admission.requiredProvenanceFields,
    provenanceFile: admission.provenanceFile,
    provenanceFormat: admission.provenanceFormat,
    unknownVersion: admission.unknownVersion,
    semverRe: new RegExp(admission.semverPattern),
    sha256Re: new RegExp(admission.sha256Pattern),
    dateRe: new RegExp(admission.datePattern),
    contractRes: def.platform.capabilityPackage.contractSurfacePatterns.map((p) => new RegExp(p)),
    contractAllowedRe: def.project.contracts.allowedPatterns.map((p) => new RegExp(p)),
    contractForbiddenRe: def.project.contracts.forbiddenContentPatterns.map((p) => new RegExp(p)),
    contractsDir: def.project.contracts.dir,
    surfaceFaces: def.structure.projectSurface.faces,
    surfaceForbidden: def.structure.projectSurface.forbiddenPatterns.map((p) => new RegExp(p)),
    surfaceIgnore: new Set(def.structure.projectSurface.ignoreDirNames ?? []),
    surfaceMaxDepth: def.structure.projectSurface.maxDirDepth,
    sourceExtensions: def.structure.limits.sourceExtensions,
    sourceExcludeDirs: new Set([...(def.structure.limits.countedFileExcludeDirs ?? []), 'static', 'dist']),
    maxSourceLines: def.structure.limits.maxSourceLines,
    depthMaxDir: def.structure.depth.maxDirDepthFromRepoRoot,
  };
}

export function gateProfile(): GateProfile {
  const v = derived(loadGateDefinition());
  return {
    allowedDirs: v.allowedDirs,
    requiredDirs: v.requiredDirs,
    forbiddenDirs: v.forbiddenDirs,
    allowedEntryFiles: v.allowedEntryFiles,
    provenanceFields: v.provenanceFields,
    depthMaxDir: v.depthMaxDir,
    limits: { maxSourceLines: v.maxSourceLines, maxDirDepthFromRepoRoot: v.depthMaxDir },
    contractAllowedPatterns: v.contractAllowedRe.map((re) => re.source),
  };
}

export function listRelFiles(dir: string, ignore: Set<string> = new Set()): string[] {
  if (!existsDir(dir)) return [];
  const out: string[] = [];
  const walk = (current: string, base: string): void => {
    for (const entry of readdirSorted(current)) {
      if (ignore.has(entry.name) || entry.name === '.git' || entry.name === 'node_modules') continue;
      const abs = path.join(current, entry.name);
      const rel = base ? `${base}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(abs, rel);
      else if (entry.isFile()) out.push(toPosix(rel));
    }
  };
  walk(dir, '');
  return out;
}

function listDirs(base: string, ignore: Set<string> = new Set()): ListedDir[] {
  const out: ListedDir[] = [];
  const walk = (current: string, rel: string, depth: number): void => {
    for (const entry of readdirSorted(current)) {
      if (entry.name.startsWith('.') || ignore.has(entry.name) || entry.name === 'node_modules') continue;
      if (!entry.isDirectory()) continue;
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      out.push({ rel: childRel, name: entry.name, depth: depth + 1 });
      walk(path.join(current, entry.name), childRel, depth + 1);
    }
  };
  walk(base, '', 0);
  return out;
}

function isCountedSource(rel: string, v: GateDerived): boolean {
  if (rel.split('/').some((part) => v.sourceExcludeDirs.has(part))) return false;
  return v.sourceExtensions.some((ext) => rel.endsWith(ext)) && !rel.endsWith('.d.ts');
}

function checkSurface(root: string, v: GateDerived, errors: string[]): void {
  for (const d of listDirs(root, v.surfaceIgnore)) {
    if (d.depth > v.surfaceMaxDepth) errors.push(`项目内目录超过深度封顶：${d.rel}/（≤${v.surfaceMaxDepth} 级）`);
  }
  for (const face of v.surfaceFaces) {
    const faceDir = path.join(root, face);
    if (!existsDir(faceDir)) continue;
    for (const d of listDirs(faceDir, v.surfaceIgnore)) {
      if (v.surfaceForbidden.some((re) => re.test(d.name))) errors.push(`面内禁止目录名：${face}/${d.rel}/`);
    }
    for (const rel of listRelFiles(faceDir, v.surfaceIgnore)) {
      if (!isCountedSource(rel, v)) continue;
      const lines = lineCount(path.join(faceDir, rel));
      if (lines > v.maxSourceLines) errors.push(`项目源码超过行数上限：${face}/${rel}（${lines} > ${v.maxSourceLines} 行）`);
    }
  }
}

function checkContracts(root: string, v: GateDerived, errors: string[]): void {
  const dir = path.join(root, v.contractsDir);
  if (!existsDir(dir)) return;
  for (const entry of readdirSorted(dir)) {
    const rel = `${v.contractsDir}/${entry.name}`;
    if (entry.isDirectory()) {
      errors.push(`项目声明集不接受子目录：${rel}/`);
      continue;
    }
    if (!entry.isFile()) continue;
    if (!v.contractAllowedRe.some((re) => re.test(entry.name))) {
      errors.push(`项目声明集外文件：${rel}`);
      continue;
    }
    const content = fs.readFileSync(path.join(dir, entry.name), 'utf8');
    if (entry.name.endsWith('.json')) {
      try {
        JSON.parse(content);
      } catch {
        errors.push(`项目声明 JSON 解析失败：${rel}`);
      }
    }
    if (v.contractForbiddenRe.some((re) => re.test(content))) errors.push(`项目声明含运行时逻辑：${rel}`);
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
  } catch {
    return false;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function manifestEntry(manifest: GateManifest, asset: string, source: unknown): ManifestEntryHit {
  const normalized = toPosix(String(source ?? '')).replace(/\/+$/, '');
  const hits = (manifest.entries ?? []).filter((entry) => entry.asset === asset && toPosix(String(entry.source ?? '')).replace(/\/+$/, '') === normalized);
  if (hits.length > 1) return { error: `资产版本清单重复命中：${asset} + ${normalized}` };
  return { entry: hits[0] ?? null };
}

function checkAsset(
  assetDir: string,
  manifest: GateManifest,
  v: GateDerived,
  def: GateDefinition,
  projectSide: string | null,
): GateAssetResult {
  void def;
  const asset = path.basename(assetDir);
  const errors: string[] = [];
  const conditions = { versioned: false, contractSurface: false, removable: false };
  const provFile = path.join(assetDir, v.provenanceFile);
  if (!existsDir(assetDir)) return { asset, version: null, conditions, errors: [`资产目录不存在：${toPosix(assetDir)}`], note: '' };
  if (!fs.existsSync(provFile)) return { asset, version: null, conditions, errors: [`缺少 ${v.provenanceFile} 出处凭证（逐出资产区）`], note: '' };
  let prov: Provenance;
  try {
    prov = readJson<Provenance>(provFile);
  } catch {
    return { asset, version: null, conditions, errors: [`${v.provenanceFile} 解析失败（逐出资产区）`], note: '' };
  }
  if (prov.provenanceFormat !== undefined && prov.provenanceFormat !== v.provenanceFormat) errors.push(`凭证格式不符：${prov.provenanceFormat}（应为 ${v.provenanceFormat}）`);
  for (const field of v.provenanceFields) {
    const value = prov[field];
    if (typeof value !== 'string' || !value.trim()) errors.push(`凭证缺少字段：${field}`);
  }
  if (typeof prov.sha256 === 'string' && !v.sha256Re.test(prov.sha256)) errors.push('凭证 sha256 非 64 位小写十六进制');
  if (typeof prov.date === 'string' && !v.dateRe.test(prov.date)) errors.push('凭证 date 非 ISO 日期');
  if (typeof prov.side === 'string' && !v.sides.includes(prov.side)) errors.push(`凭证 side 不在封闭消费侧词表：${prov.side}`);

  const source = typeof prov.source === 'string' ? toPosix(prov.source).replace(/\/+$/, '') : '';
  const { entry, error: hitError } = manifestEntry(manifest, prov.asset ?? asset, source);
  if (hitError) errors.push(hitError);
  if (!entry) errors.push(`未登记资产版本清单（asset=${prov.asset ?? asset}, source=${source}，逐出资产区）`);

  let version: string | null = typeof prov.version === 'string' ? prov.version : null;
  let note = '';
  if (version === v.unknownVersion && entry) {
    if (v.semverRe.test(entry.semver)) {
      version = entry.semver;
      note = `按清单补齐 ${version}`;
    } else {
      errors.push(`清单 semver 非合法 SemVer：${entry.semver}`);
    }
  } else if (version !== null && !v.semverRe.test(version)) {
    errors.push(`凭证 version 非 SemVer：${version}`);
  }
  if (entry && version && entry.version !== version && entry.semver !== version) errors.push(`版本清单登记不一致：凭证=${version}，清单=${entry.semver}`);
  if (entry && prov.side && entry.side !== prov.side) errors.push(`消费侧与清单登记不一致：凭证=${prov.side}，清单=${entry.side}`);
  conditions.versioned = version !== null && v.semverRe.test(version) && !errors.some((e) => /version|清单/.test(e));

  const files = listRelFiles(assetDir, new Set([v.provenanceFile]));
  const hasSurface = files.some((file) => v.contractRes.some((re) => re.test(file)));
  conditions.contractSurface = prov.admission?.contractSurface === true && entry?.contractSurface === true && hasSurface;
  if (!conditions.contractSurface) errors.push('准入②只暴露契约面未通过：缺契约面证据或声明非 true（逐出资产区）');

  const removableDeclared = prov.admission?.removable === true && entry?.removable === true;
  conditions.removable = removableDeclared && removableTest(assetDir, asset, new Set([v.provenanceFile]));
  if (!conditions.removable) errors.push('准入③可退出未通过：卸载测试或声明未通过（逐出资产区）');
  if (!conditions.versioned) errors.push('准入①版本化存在未通过：无 SemVer 版本或清单未命中（逐出资产区）');

  if (projectSide) {
    const allowed = v.allowedAssetSidesByProjectSide[projectSide] ?? [];
    if (prov.side && !allowed.includes(prov.side)) errors.push(`跨消费侧误装：${projectSide} 项目禁止安装 ${prov.side} 资产`);
  }
  return { asset, version, conditions, errors, note };
}

function readProjectSide(root: string, v: GateDerived): string | null {
  for (const name of ['project.json', v.projectConfigFile]) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) continue;
    let json: Record<string, unknown>;
    try {
      json = readJson<Record<string, unknown>>(file);
    } catch {
      continue;
    }
    for (const key of v.sideFields) {
      const val = key.split('.').reduce<unknown>((acc, k) => (
        acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined
      ), json);
      if (typeof val === 'string' && Object.hasOwn(v.allowedAssetSidesByProjectSide, val)) return val;
    }
    const consumerSide = json['consumerSide'];
    if (typeof consumerSide === 'string' && Object.hasOwn(v.allowedAssetSidesByProjectSide, consumerSide)) return consumerSide;
  }
  return null;
}

export function checkProjectDir(dir: string, options: CheckProjectDirOptions = {}): GateProjectResult {
  const def = options.def ?? loadGateDefinition();
  const manifest = options.manifest ?? loadGateManifest();
  const v = derived(def);
  const root = path.resolve(dir);
  const errors: string[] = [];
  const notes: string[] = [];
  const assets: GateAssetResult[] = [];
  if (!existsDir(root)) return { ok: false, dir: toPosix(root), projectSide: null, assets, notes, errors: [`项目目录不存在：${toPosix(root)}`] };

  const entries = readdirSorted(root);
  const seenDirs = new Set<string>();
  for (const entry of entries.filter((x) => x.isDirectory())) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.github') continue; // Git 元数据、npm 安装产物与 GitHub 自动化元数据不属于项目业务顶层目录
    seenDirs.add(entry.name);
    if (entry.name === 'out' && options.allowLegacyOutDir) {
      notes.push('out/ 为旧形态集中派生产物，按项目声明保留');
      continue;
    }
    if (v.forbiddenDirs.includes(entry.name)) errors.push(`禁止顶层目录：${entry.name}/`);
    else if (!v.allowedDirs.includes(entry.name)) errors.push(`未登记顶层目录：${entry.name}/`);
    if (v.slotNames.includes(entry.name)) errors.push(`试验/内化隔离槽不得入项目顶层：${entry.name}/`);
  }
  for (const entry of entries.filter((x) => x.isFile())) {
    if (!v.allowedEntryFiles.includes(entry.name)) errors.push(`未登记顶层入口文件：${entry.name}`);
    else if (entry.name === v.projectConfigFile && fs.existsSync(path.join(root, entry.name))) {
      try {
        readJson(path.join(root, entry.name));
      } catch {
        errors.push(`项目配置文件解析失败：${entry.name}`);
      }
    }
  }
  for (const req of v.requiredDirs) if (!seenDirs.has(req)) errors.push(`缺少必需顶层目录：${req}/`);

  checkSurface(root, v, errors);
  checkContracts(root, v, errors);

  const projectSide = readProjectSide(root, v);
  if (projectSide) notes.push(`项目消费侧=${projectSide}`);
  else notes.push('消费侧未声明（仅校验资产 side 属封闭三分词表）');

  const assetsDir = path.join(root, 'assets');
  if (fs.existsSync(assetsDir) && !existsDir(assetsDir)) {
    errors.push('assets 必须是目录');
  } else if (existsDir(assetsDir)) {
    for (const entry of readdirSorted(assetsDir)) {
      if (entry.name.startsWith('.')) continue;
      if (!entry.isDirectory()) {
        errors.push(`assets/ 顶层只允许能力包目录：${entry.name}`);
        continue;
      }
      const result = checkAsset(path.join(assetsDir, entry.name), manifest, v, def, projectSide);
      assets.push(result);
      for (const err of result.errors) errors.push(`assets/${entry.name}：${err}`);
      if (result.note) notes.push(`assets/${entry.name} ${result.note}`);
    }
  }
  return { ok: errors.length === 0, dir: toPosix(root), projectSide, assets, notes, errors };
}
