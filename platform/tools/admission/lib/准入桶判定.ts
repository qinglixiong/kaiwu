#!/usr/bin/env node
/**
 * 定义式准入：平台桶判定与公共凭证/文件遍历辅助（从 检查准入定义.ts 拆出以守住 R-COMPLEX-02 体量预算）。
 * 判定式全部派生自 准入定义.json；口径唯一源：platform/governance/standards/准入定义.json。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDepthFromRepoRoot, checkPackageShape } from './结构判定.ts';
import type {
  AdmissionDefinition,
  AssetManifest,
  BucketCheckResult,
  BucketPackageResult,
  CapabilityDescriptor,
  Derived,
  ManifestEntry,
} from './准入类型.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../../..');

export const toPosix = (p: unknown): string => String(p).split(path.sep).join('/');
export const existsDir = (p: string): boolean => fs.existsSync(p) && fs.statSync(p).isDirectory();
export const readJson = <T = unknown>(p: string): T => JSON.parse(fs.readFileSync(p, 'utf8')) as T;
export const readdirSorted = (d: string): fs.Dirent[] =>
  fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));

/* ---------- 全部词表与判定式从定义派生 ---------- */
export function derived(def: AdmissionDefinition): Derived {
  const buckets = def.platform.buckets;
  const bucketNames = Object.keys(buckets);
  const aliases = def.platform.bucketAliases ?? {};
  const allKinds = new Set<string>();
  for (const name of bucketNames) for (const kind of Object.keys(buckets[name]?.kinds ?? {})) allKinds.add(kind);
  const admission = def.asset.admission;
  return {
    bucketNames,
    aliases,
    allKinds,
    canonicalBucket: (name) => aliases[name] ?? name,
    sides: bucketNames.map((b) => buckets[b]?.side ?? ''),
    kindsOf: (bucket) => Object.keys(buckets[bucket]?.kinds ?? {}),
    allowedDirs: def.project.topLevelDirs.allowed,
    requiredDirs: def.project.topLevelDirs.required,
    forbiddenDirs: def.project.topLevelDirs.forbidden,
    allowedEntryFiles: def.project.topLevelDirs.allowedEntryFiles,
    sideFields: def.project.assetSideRule.projectSideFields,
    allowedAssetSidesByProjectSide: def.project.assetSideRule.allowedAssetSidesByProjectSide,
    provenanceFields: admission.requiredProvenanceFields,
    provenanceFile: admission.provenanceFile,
    semverRe: new RegExp(admission.semverPattern),
    sha256Re: new RegExp(admission.sha256Pattern),
    dateRe: new RegExp(admission.datePattern),
    nameRe: new RegExp(def.platform.capabilityPackage.packageNamePattern),
    sourceRe: new RegExp(def.platform.capabilityPackage.sourcePattern),
    descriptorFile: def.platform.capabilityPackage.descriptorFile,
    descriptorFields: def.platform.capabilityPackage.requiredFields,
    contractRes: def.platform.capabilityPackage.contractSurfacePatterns.map((p) => new RegExp(p)),
    allConditions: admission.allConditions,
    unknownVersion: admission.unknownVersion,
    provenanceFormat: admission.provenanceFormat,
    unknownVersionNote: '按清单补齐',
    depthMaxDir: def.structure.depth.maxDirDepthFromRepoRoot,
    depthMaxPathSegments: def.structure.depth.maxPathSegmentsFromRepoRoot,
    limits: def.structure.limits,
    contracts: def.project.contracts,
    contractAllowedRe: def.project.contracts.allowedPatterns.map((p) => new RegExp(p)),
    contractForbiddenRe: def.project.contracts.forbiddenContentPatterns.map((p) => new RegExp(p)),
    slotNames: [def.platform.experimental.slot, def.platform.inbox.slot],
    slotPaths: [def.platform.experimental.path, def.platform.inbox.path],
    aiFirst: def.aiFirst,
    projectConfigFile: def.project.topLevelDirs.projectConfigFile,
    dataDirs: def.project.topLevelDirs.dataDirs,
  };
}

export function listEntries(dir: string): fs.Dirent[] {
  if (!existsDir(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
}

export function listRelFiles(dir: string, ignore: Set<string> = new Set()): string[] {
  if (!existsDir(dir)) return [];
  const out: string[] = [];
  const walk = (current: string, base: string): void => {
    for (const e of readdirSorted(current)) {
      if (ignore.has(e.name) || e.name === '.git' || e.name === 'node_modules') continue;
      const abs = path.join(current, e.name);
      const rel = base ? `${base}/${e.name}` : e.name;
      if (e.isDirectory()) walk(abs, rel);
      else if (e.isFile()) out.push(toPosix(rel));
    }
  };
  walk(dir, '');
  return out;
}

export function hasContractSurface(files: string[], v: Derived): boolean {
  return files.some((f) => v.contractRes.some((re) => re.test(f)));
}

/** 准入③可退出：临时目录拷贝-删除卸载测试 */
export function removableTest(dir: string, assetName: string, ignore: Set<string> = new Set()): boolean {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-admission-'));
  const target = path.join(tmp, 'assets', assetName);
  try {
    const files = listRelFiles(dir, ignore);
    if (!files.length) return false;
    fs.mkdirSync(target, { recursive: true });
    for (const rel of files) {
      const dest = path.join(target, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(dir, rel), dest);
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

export function findManifestEntry(
  entryList: ManifestEntry[],
  asset: string | undefined,
  source: string,
  _v: Derived,
): { entry?: ManifestEntry | null; error?: string } {
  const hits = entryList.filter((e) => e.asset === asset && toPosix(e.source ?? '').replace(/\/+$/, '') === source.replace(/\/+$/, ''));
  if (hits.length > 1) return { error: `资产版本清单重复命中：${asset} + ${source}` };
  return { entry: hits[0] ?? null };
}

export function bucketsSide(def: AdmissionDefinition, bucket: string): string | undefined {
  return def.platform.buckets[bucket]?.side;
}

/** 平台桶→种类→能力包三级封顶校验 */
export function checkPlatformBucket(
  dir: string,
  manifest: AssetManifest = readJson<AssetManifest>(path.resolve(HERE, '../../../governance/standards/资产版本清单.json')),
  options: { def?: AdmissionDefinition | undefined } = {},
): BucketCheckResult {
  const def = options.def ?? readJson<AdmissionDefinition>(path.resolve(HERE, '../../../governance/standards/准入定义.json'));
  const v = derived(def);
  const root = path.resolve(dir);
  const errors: string[] = [];
  const notes: string[] = [];
  const packages: BucketPackageResult[] = [];
  const normRoot = toPosix(root).replace(/\/+$/, '');
  const relRoot = toPosix(path.relative(REPO_ROOT, root)).replace(/\/+$/, '');
  let scopePath = relRoot.startsWith('..') ? normRoot : relRoot;
  if (relRoot.startsWith('..')) {
    // 临时自测目录：按祖先 platform 还原 platform/<slot> 相对路径
    let cur = root;
    while (cur !== path.dirname(cur) && path.basename(cur) !== 'platform') cur = path.dirname(cur);
    if (path.basename(cur) === 'platform') scopePath = toPosix(path.relative(path.dirname(cur), root)).replace(/\/+$/, '');
  }
  for (const excluded of def.governance.excluded.paths) {
    if (scopePath === excluded || scopePath.startsWith(excluded + '/')) {
      return { ok: false, dir: normRoot, bucket: null, kinds: [], packages, errors: [`工程治理不入资产桶：${excluded}`], notes };
    }
  }
  if (!existsDir(root)) return { ok: false, dir: normRoot, bucket: null, kinds: [], packages, errors: [`平台桶目录不存在：${normRoot}`], notes };
  const slot = v.slotPaths.find((p) => scopePath === p || scopePath.startsWith(p + '/'));
  if (slot) {
    const slotErrors = checkDepthFromRepoRoot(root, root, def);
    notes.push(`隔离槽位=${slot}（正式三分桶之外，不作为能力包分发）`);
    return { ok: slotErrors.length === 0, dir: normRoot, bucket: null, kinds: [], packages, errors: slotErrors, notes };
  }

  const rawBucket = path.basename(root);
  const bucket = v.canonicalBucket(rawBucket);
  if (!v.bucketNames.includes(bucket)) {
    return { ok: false, dir: normRoot, bucket: null, kinds: [], packages, errors: [`未登记消费侧桶：${rawBucket}/（仅允许 ${v.bucketNames.join('/')}）`], notes };
  }
  const kindNames = v.kindsOf(bucket);
  const seenKinds: string[] = [];
  for (const e of listEntries(root)) {
    const kind = e.name;
    if (v.slotNames.includes(kind)) {
      errors.push(`试验/内化隔离槽不得入正式桶：${bucket}/${kind}/`);
      continue;
    }
    if (!e.isDirectory()) {
      // 桶根允许一个文档入口；它不是能力种类，也不参与资产目录计数。
      if (e.isFile() && e.name === 'README.md') continue;
      errors.push(`桶内只允许种类目录或 README.md 文档入口：${kind}`);
      continue;
    }
    if (!kindNames.includes(kind)) {
      errors.push(`未登记种类：${bucket}/${kind}/（本桶封闭词表：${kindNames.join('/')}）`);
      continue;
    }
    seenKinds.push(kind);
    const kindDir = path.join(root, kind);
    for (const pkgEntry of listEntries(kindDir)) {
      const cap = pkgEntry.name;
      if (v.slotNames.includes(cap)) {
        errors.push(`试验/内化隔离槽不得入正式桶：${bucket}/${kind}/${cap}/`);
        continue;
      }
      if (!pkgEntry.isDirectory()) {
        errors.push(`种类内只允许能力包目录：${bucket}/${kind}/${cap}`);
        continue;
      }
      if (!v.nameRe.test(cap)) {
        errors.push(`非法能力包命名：${bucket}/${kind}/${cap}`);
        continue;
      }
      const pkgDir = path.join(kindDir, cap);
      const pkgErrors: string[] = [];
      const expectedSource = `platform/${rawBucket}/${kind}/${cap}`;
      const descPath = path.join(pkgDir, v.descriptorFile);
      let desc: CapabilityDescriptor | null = null;
      if (!fs.existsSync(descPath)) {
        pkgErrors.push(`缺少能力包结构声明 ${v.descriptorFile}`);
      } else {
        try {
          desc = readJson<CapabilityDescriptor>(descPath);
        } catch {
          pkgErrors.push(`${v.descriptorFile} 解析失败`);
        }
      }
      if (desc) {
        for (const f of v.descriptorFields) {
          if (desc[f] === undefined || desc[f] === null || desc[f] === '') pkgErrors.push(`能力包缺字段：${f}`);
        }
        if (typeof desc.version === 'string' && !v.semverRe.test(desc.version)) pkgErrors.push(`能力包 version 非 SemVer：${desc.version}`);
        if (typeof desc.source === 'string' && desc.source.replace(/\/+$/, '') !== expectedSource) {
          pkgErrors.push(`能力包 source 与路径不符：${desc.source}（应为 ${expectedSource}）`);
        }
        if (desc.contractSurface !== true) pkgErrors.push('能力包 contractSurface 非 true');
        if (desc.removable !== true) pkgErrors.push('能力包 removable 非 true');
      }
      const files = listRelFiles(pkgDir, new Set([v.descriptorFile]));
      if (!hasContractSurface(files, v)) pkgErrors.push('能力包无契约面证据（逐出资产区）');
      if (!(desc?.removable === true && removableTest(pkgDir, cap, new Set([v.descriptorFile])))) {
        pkgErrors.push('能力包卸载测试未通过（逐出资产区）');
      }
      const { entry, error: hitError } = findManifestEntry(manifest.entries ?? [], cap, expectedSource, v);
      if (hitError) pkgErrors.push(hitError);
      if (!entry) pkgErrors.push(`未登记资产版本清单：${cap} + ${expectedSource}`);
      if (entry) {
        if (entry.semver !== desc?.version || entry.version !== desc?.version) pkgErrors.push('能力包版本与资产版本清单不一致');
        if (entry.side !== bucketsSide(def, bucket)) pkgErrors.push('能力包消费侧与资产版本清单不一致');
        if (entry.contractSurface !== true || entry.removable !== true) pkgErrors.push('清单准入声明非全真（逐出资产区）');
      }
      for (const inner of listEntries(pkgDir).filter((x) => x.isDirectory())) {
        if (v.bucketNames.includes(inner.name) || Object.hasOwn(v.aliases, inner.name) || v.allKinds.has(inner.name) || v.slotNames.includes(inner.name)) {
          pkgErrors.push(`超出三级封顶：能力包内不得再建桶/种类层级目录 ${inner.name}/`);
        }
      }
      for (const err of checkPackageShape(pkgDir, def, { scopeRoot: root })) {
        if (!pkgErrors.includes(err)) pkgErrors.push(err);
      }
      packages.push({ bucket, kind, capability: cap, ok: pkgErrors.length === 0 });
      for (const err of pkgErrors) errors.push(`${bucket}/${kind}/${cap}：${err}`);
    }
  }
  for (const err of checkDepthFromRepoRoot(root, root, def)) {
    if (!errors.includes(`${bucket}：${err}`)) errors.push(`${bucket}：${err}`);
  }
  notes.push(`桶=${bucket} · 种类=${seenKinds.join('/') || '空'} · 能力包=${packages.length}`);
  return { ok: errors.length === 0, dir: normRoot, bucket, kinds: seenKinds, packages, notes, errors };
}
