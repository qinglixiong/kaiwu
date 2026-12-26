/** 产品扫描（legacy 兼容、符号链接/密钥/非 TS 源码）与能力副本校验（provenance、sha256、manifest、契约面、可卸载）。 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  existsDir, existsFile, listFilesRecursive, secretFileName, toPosix, within,
  type AssetManifest, type Capability, type GateAssetResult, type Json, type Policy, type V2View,
} from './model.ts';

export function validateLegacy(
  root: string,
  schema: string,
  obj: Json,
  policy: Policy,
  errors: string[],
  notes: string[],
): { id: string; sides: string[]; declared: Map<string, Capability> | null; declaredIds: string[] } {
  notes.push(`项目声明使用旧 schema=${schema}；兼容读取（不再执行固定目录名/深度/行数限制），建议迁移至 ${policy.productManifestSchema}`);
  const id = typeof obj.id === 'string' ? obj.id : (typeof obj.project === 'string' ? obj.project : '');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) errors.push('产品 id/project 必须为 kebab-case');
  let sides: string[] = [];
  const consumerSide = typeof obj.consumerSide === 'string' ? obj.consumerSide : '';
  if (consumerSide === 'frontend') sides = ['frontend'];
  else if (consumerSide === 'backend') sides = ['backend'];
  else if (consumerSide === 'fullstack' || consumerSide === 'both') sides = ['frontend', 'backend'];
  else if (consumerSide) notes.push(`旧消费侧字段无法识别：${consumerSide}`);
  notes.push(`消费侧=${sides.join('+') || '未声明'}`);

  const rawCaps = obj.capabilities;
  if (Array.isArray(rawCaps) && rawCaps.length > 0) {
    const declared = new Map<string, Capability>();
    const declaredIds: string[] = [];
    for (const raw of rawCaps) {
      const cap = (raw ?? {}) as Record<string, unknown>;
      const capId = String(cap.id ?? '');
      if (!/^[a-z0-9][a-z0-9._-]*$/.test(capId) || declared.has(capId)) { errors.push(`capability id 非法或重复：${capId}`); continue; }
      const version = String(cap.version ?? '');
      declared.set(capId, {
        id: capId,
        version,
        deliveryMode: String(cap.deliveryMode ?? 'vendored-copy'),
        contractVersion: String(cap.contractVersion ?? version),
      });
      declaredIds.push(capId);
    }
    return { id, sides, declared, declaredIds };
  }
  return { id, sides, declared: null, declaredIds: [] };
}

export function walkProject(root: string, ignoredTop: Set<string>, errors: string[]): string[] {
  const files: string[] = [];
  const rootReal = fs.realpathSync(root);
  const walk = (dir: string, rel: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(dir, entry.name);
      const child = rel ? rel + '/' + entry.name : entry.name;
      if (entry.isSymbolicLink()) {
        try {
          if (!within(rootReal, fs.realpathSync(abs))) errors.push(`符号链接逃逸项目根目录：${child}`);
          else notesSymlink(child);
        } catch { errors.push(`无效或断开的符号链接：${child}`); }
        continue;
      }
      if (entry.isDirectory()) {
        if (ignoredTop.has(entry.name)) continue;
        if (child === 'assets') continue;
        walk(abs, child);
      } else if (entry.isFile()) {
        files.push(child);
      }
    }
  };
  walk(root, '');
  return files;
}

const symlinkNotes: string[] = [];
function notesSymlink(child: string): void {
  if (!symlinkNotes.includes(child)) symlinkNotes.push(child);
}

export function validateSourcesAndSecrets(
  root: string,
  files: string[],
  view: V2View | null,
  policy: Policy,
  errors: string[],
  notes: string[],
): void {
  const nonTs = new Set(policy.sourcePolicy.nonTypeScriptExtensions);
  const textExt = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.yaml', '.yml', '.toml', '.html', '.css', '.md']);
  const generated = view ? [...view.generated, ...view.runtimeData] : [];
  const isGenerated = (rel: string): boolean => generated.some((g) => g !== '.' && (rel === g || rel.startsWith(g + '/')));
  for (const rel of files) {
    const base = path.basename(rel);
    const abs = path.join(root, rel);
    if (secretFileName(base, policy)) errors.push(`疑似密钥/私有凭证文件不得进入源码仓库：${rel}`);
    const ext = path.extname(rel).toLowerCase();
    if (textExt.has(ext) && existsFile(abs)) {
      const content = fs.readFileSync(abs, 'utf8');
      if (policy.security.privateKeyMarkers.some((marker) => content.includes(marker))) errors.push(`文件内容疑似包含私钥：${rel}`);
    }
    if (!view || isGenerated(rel)) continue;
    const inSource = view.sourceRoots.some((src) => src === '.' || rel === src || rel.startsWith(src + '/'));
    if (!inSource) continue;
    if (view.sourceExtensions) {
      // S03 声明：源码扩展名必须落在 sourcePolicy.languages[].extensions 声明范围内。
      if (ext && !view.sourceExtensions.has(ext)) {
        errors.push(`第一方源码扩展名未在 sourcePolicy.languages[].extensions 声明：${rel}（${ext}）`);
      }
      continue;
    }
    if (nonTs.has(ext) && !view.allowedNonTs.has(rel)) {
      errors.push(`第一方源码必须使用 TypeScript；非 TS 文件须在 sourcePolicy.allowedNonTypeScript 逐项说明：${rel}`);
    }
  }
  if (view) {
    const rootEntries = fs.readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    const skip = new Set([...policy.sourcePolicy.ignoredDirectories, '.github', 'assets']);
    const sourceLike = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.jsx']);
    for (const entry of rootEntries) {
      const name = entry.name;
      if (entry.isDirectory()) {
        if (skip.has(name)) continue;
        const covered = view.mappedRoots.some((m) => m === name || m.startsWith(name + '/'));
        if (!covered) {
          const hasSource = files.some((f) => f.startsWith(name + '/') && sourceLike.has(path.extname(f).toLowerCase()));
          if (hasSource) errors.push(`未声明语义映射的目录包含第一方源码：${name}/（S03 请在 locations 中声明；兼容声明请在 paths/contracts/tests/aiInstructions 中声明）`);
          else notes.push(`目录 ${name}/ 未声明语义映射（无第一方源码，忽略）`);
        }
      } else if (entry.isFile()) {
        const ext = path.extname(name).toLowerCase();
        if (sourceLike.has(ext) && !view.mappedFiles.has(name)) {
          errors.push(`项目根第一方源码文件未声明语义映射：${name}（S03 请通过 commands/modules/instructionRefs 等声明；兼容声明请通过 runtimeTargets/commands/modules/tests 声明）`);
        }
      }
    }
  }
}

export function takeSymlinkNotes(): string[] {
  const out = [...symlinkNotes];
  symlinkNotes.length = 0;
  return out;
}


/* ---------- 能力副本校验 ---------- */

function removableTest(assetDir: string, assetName: string, ignore: Set<string>, errors: string[]): boolean {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-project-gate-'));
  const target = path.join(tmp, 'assets', assetName);
  try {
    const files = listFilesRecursive(assetDir, ignore, errors, 'assets/' + assetName + '：');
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

export function checkAsset(
  assetDir: string,
  assetName: string,
  capability: Capability | null,
  manifest: AssetManifest,
  policy: Policy,
  sides: string[],
  errors: string[],
  notes: string[],
): GateAssetResult {
  const assetErrors: string[] = [];
  const conditions = { versioned: false, contractSurface: false, removable: false };
  const provFile = path.join(assetDir, policy.capability.provenanceFile);
  if (!existsFile(provFile)) {
    return { asset: assetName, version: null, conditions, errors: ['缺少 .provenance.json 出处凭证'], note: '' };
  }
  let prov: Record<string, unknown>;
  try { prov = JSON.parse(fs.readFileSync(provFile, 'utf8')) as Record<string, unknown>; }
  catch { return { asset: assetName, version: null, conditions, errors: ['.provenance.json 无法解析'], note: '' }; }

  for (const field of policy.capability.requiredProvenanceFields) {
    if (typeof prov[field] !== 'string' || !String(prov[field]).trim()) assetErrors.push(`凭证缺少字段：${field}`);
  }
  if (prov.provenanceFormat !== policy.capability.provenanceFormat) assetErrors.push(`凭证格式不符：${String(prov.provenanceFormat)}`);
  const semverRe = new RegExp(policy.capability.semverPattern);
  const shaRe = new RegExp(policy.capability.sha256Pattern);
  const dateRe = new RegExp(policy.capability.datePattern);
  const version = typeof prov.version === 'string' ? prov.version : null;
  if (!version || !semverRe.test(version)) assetErrors.push('凭证 version 不是合法 SemVer');
  if (typeof prov.sha256 !== 'string' || !shaRe.test(prov.sha256)) assetErrors.push('凭证 sha256 不是 64 位小写十六进制');
  if (typeof prov.date !== 'string' || !dateRe.test(prov.date)) assetErrors.push('凭证 date 不是 ISO 日期');
  if (typeof prov.side === 'string' && !policy.capability.allowedSides.includes(prov.side)) assetErrors.push(`凭证 side 不在封闭词表：${prov.side}`);
  if (prov.asset !== assetName) assetErrors.push(`凭证 asset 与目录不一致：${String(prov.asset)}`);
  if (capability && version !== capability.version) assetErrors.push(`能力版本不一致：manifest=${capability.version}，copy=${String(version)}`);

  const source = typeof prov.source === 'string' ? prov.source : '';
  const candidates = (manifest.entries ?? []).filter((entry) => entry.asset === assetName && entry.source === source);
  if (candidates.length === 0) assetErrors.push(`平台能力清单未登记：${assetName} @ ${source || '(缺少 source)'}`);
  else if (candidates.length > 1) assetErrors.push(`平台能力清单重复命中：${assetName} @ ${source}`);
  const entry = candidates[0];
  if (entry) {
    if ((entry.semver ?? entry.version) !== version) assetErrors.push(`平台能力清单版本不一致：${assetName}（清单=${entry.semver ?? entry.version}，副本=${String(version)}）`);
    if (entry.side !== prov.side) assetErrors.push(`平台能力消费侧不一致：${assetName}（清单=${String(entry.side)}，副本=${String(prov.side)}）`);
  }
  conditions.versioned = Boolean(version && semverRe.test(version) && entry && !assetErrors.some((e) => e.includes('版本') || e.includes('清单') || e.includes('版本清单')));

  const files = listFilesRecursive(assetDir, new Set([policy.capability.provenanceFile]), assetErrors, `assets/${assetName}：`);
  if (files.length === 0) assetErrors.push('能力副本为空');
  if (typeof prov.sha256 === 'string') {
    const digest = createHash('sha256');
    for (const rel of [...files].sort()) {
      const bytes = fs.readFileSync(path.join(assetDir, rel));
      const fileHash = createHash('sha256').update(bytes).digest('hex');
      digest.update(toPosix(rel) + '\0' + fileHash + '\n');
    }
    if (digest.digest('hex') !== prov.sha256) assetErrors.push('能力副本内容与出处凭证 sha256 不一致（本地被修改或来源漂移）');
  }

  const pkgManifestPath = path.join(assetDir, 'manifest.json');
  if (!existsFile(pkgManifestPath)) assetErrors.push('能力副本缺少 manifest.json');
  else {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgManifestPath, 'utf8')) as Record<string, unknown>;
      const contractVersion = typeof pkg.contractVersion === 'string' ? pkg.contractVersion : pkg.version;
      if (pkg.capability !== assetName || pkg.version !== version || pkg.side !== prov.side) {
        assetErrors.push('能力 manifest 身份、版本或消费侧与出处凭证不一致');
      }
      if (capability && contractVersion !== capability.contractVersion) assetErrors.push(`能力公开契约版本与产品声明不一致：manifest=${String(contractVersion)}，声明=${capability.contractVersion}`);
    } catch { assetErrors.push('能力 manifest.json 无法解析'); }
  }

  if (prov.admission === null || typeof prov.admission !== 'object' || Array.isArray(prov.admission)) {
    assetErrors.push('凭证缺少 admission 契约面/可退出证据');
  } else {
    const admission = prov.admission as Record<string, unknown>;
    const patterns = policy.capability.contractSurfacePatterns.map((p) => new RegExp(p));
    const hasSurface = files.some((rel) => patterns.some((re) => re.test(rel)));
    conditions.contractSurface = admission.contractSurface === true && entry?.contractSurface === true && hasSurface;
    if (!conditions.contractSurface) assetErrors.push('能力包缺少契约面证据或声明未通过（contract.d.ts/manifest.json/version.json）');
    conditions.removable = admission.removable === true && entry?.removable === true && removableTest(assetDir, assetName, new Set([policy.capability.provenanceFile]), assetErrors);
    if (!conditions.removable) assetErrors.push('能力包未通过可退出/卸载验证');
  }

  if (sides.length > 0 && typeof prov.side === 'string' && prov.side !== 'public' && !sides.includes(prov.side)) {
    assetErrors.push(`跨消费侧能力误装：项目允许 [${sides.join(', ')}]，不能安装 ${prov.side} 资产`);
  }
  if (assetErrors.length > 0) errors.push(...assetErrors.map((e) => `assets/${assetName}：${e}`));
  if (entry) notes.push(`assets/${assetName} 来源 ${source}`);
  return { asset: assetName, version, conditions, errors: assetErrors, note: entry ? `来源 ${source}` : '' };
}

