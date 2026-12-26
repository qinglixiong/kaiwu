#!/usr/bin/env node
/**
 * 定义式准入门禁（零依赖纯 ESM，判定全部派生自 准入定义.json，零硬编码词表）
 *
 * 用法：
 *   node platform/tools/admission/检查准入定义.ts --self-test
 *   node platform/tools/admission/检查准入定义.ts --project <独立项目目录>
 *   node platform/tools/admission/检查准入定义.ts --asset platform/frontend/components/button
 *   node platform/tools/admission/检查准入定义.ts --bucket platform/frontend
 *
 * 口径唯一源：governance/standards/准入定义.json
 * 版本登记：governance/standards/资产版本清单.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkProjectContracts, checkProjectSurface, runStructureSelfTest, validateStructureDefinition } from './lib/结构判定.ts';
import { runAdmissionSelfTest } from './lib/准入自测.ts';
import { legacyOutDirMatchesHead } from './lib/项目形态.ts';
import {
  derived,
  existsDir,
  toPosix,
  readJson,
  listEntries,
  listRelFiles,
  hasContractSurface,
  removableTest,
  findManifestEntry,
  checkPlatformBucket,
} from './lib/准入桶判定.ts';
import type {
  AdmissionDefinition,
  AdmissionOptions,
  AssetAdmissionResult,
  AssetManifest,
  BucketCheckResult,
  Derived,
  ProjectCheckResult,
  Provenance,
} from './lib/准入类型.ts';

export { derived, removableTest, checkPlatformBucket };

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const DEFAULT_DEF = path.resolve(HERE, '../../governance/archive/legacy-governance/准入定义-legacy-v1.json');
const DEFAULT_MANIFEST = path.resolve(HERE, '../../governance/standards/资产版本清单.json');

export function loadDefinition(defPath = DEFAULT_DEF): AdmissionDefinition {
  return readJson<AdmissionDefinition>(defPath);
}

export function loadManifest(manifestPath = DEFAULT_MANIFEST): AssetManifest {
  return readJson<AssetManifest>(manifestPath);
}

function collectIsFields(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const item of node as unknown[]) collectIsFields(item, out);
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === 'is' && typeof value === 'string') out.push(value);
      else collectIsFields(value, out);
    }
  }
  return out;
}

/** 封闭定义自身一致性：规则数=目录数恒定、所有「是什么」判定式无触发器与人工措辞 */
export function validateDefinition(def: AdmissionDefinition): {
  ok: boolean;
  count: number;
  directoryCount: number;
  errors: string[];
} {
  const errors: string[] = [];
  const defs = Array.isArray(def.definitions) ? def.definitions : [];
  const dirCount = def.invariants?.directoryCount;
  if (defs.length !== dirCount) errors.push(`定义式规则数 ${defs.length} ≠ 目录数 ${dirCount}`);
  const ids = new Set<string>();
  const dirs = new Set<string>();
  for (const d of defs) {
    if (ids.has(d.id)) errors.push(`定义 id 重复：${d.id}`);
    ids.add(d.id);
    if (dirs.has(d.directory)) errors.push(`定义目录重复：${d.directory}`);
    dirs.add(d.directory);
    if (!d.is || typeof d.is !== 'string') errors.push(`定义 ${d.id} 缺少「是什么」判定式`);
  }
  for (const isText of collectIsFields(def)) {
    if (/当.+时|触发|发生\s*[A-Za-z一-龥]|如果/.test(isText)) errors.push(`判定式含事件触发器措辞：${isText.slice(0, 36)}…`);
    if (/人工维护|人工源/.test(isText)) errors.push(`判定式含人工维护措辞：${isText.slice(0, 36)}…`);
  }
  for (const key of ['experimental', 'inbox'] as const) {
    if (typeof def.platform?.[key]?.is !== 'string') errors.push(`platform.${key} 缺「是什么」判定式`);
  }
  if (!def.aiFirst || typeof def.aiFirst.is !== 'string' || !Array.isArray(def.aiFirst.minimalUnit?.scopes)) {
    errors.push('aiFirst 缺评价节或五范围词表');
  }
  if (def.structure) errors.push(...validateStructureDefinition(def));
  return { ok: errors.length === 0, count: defs.length, directoryCount: dirCount, errors };
}

/* ---------- 三项门检查 ---------- */

/**
 * 资产准入：三条件封闭判定 + 版本清单命中
 */
export function checkAssetAdmission(
  assetDir: string,
  manifest: AssetManifest = loadManifest(),
  options: AdmissionOptions = {},
): AssetAdmissionResult {
  const def = options.def ?? loadDefinition();
  const v = derived(def);
  const asset = path.basename(path.resolve(assetDir));
  const errors: string[] = [];
  const notes: string[] = [];
  const conditions = { versioned: false, contractSurface: false, removable: false };
  if (!existsDir(assetDir)) {
    return { ok: false, asset, version: null, resolvedVersion: null, note: '', conditions, errors: [`资产目录不存在：${toPosix(assetDir)}`] };
  }
  const provFile = path.join(assetDir, v.provenanceFile);
  if (!fs.existsSync(provFile)) {
    errors.push(`缺少 ${v.provenanceFile} 出处凭证（逐出资产区）`);
    return { ok: false, asset, version: null, resolvedVersion: null, note: '', conditions, errors };
  }
  let prov: Partial<Provenance>;
  try {
    prov = readJson<Partial<Provenance>>(provFile);
  } catch {
    errors.push(`${v.provenanceFile} 解析失败（逐出资产区）`);
    return { ok: false, asset, version: null, resolvedVersion: null, note: '', conditions, errors };
  }
  const provRecord = prov as Record<string, unknown>;
  if (prov.provenanceFormat !== undefined && prov.provenanceFormat !== v.provenanceFormat) {
    errors.push(`凭证格式不符：${prov.provenanceFormat}（应为 ${v.provenanceFormat}）`);
  }
  for (const field of v.provenanceFields) {
    const value = provRecord[field];
    if (typeof value !== 'string' || !value.trim()) errors.push(`凭证缺少字段：${field}`);
  }
  if (typeof prov.sha256 === 'string' && !v.sha256Re.test(prov.sha256)) errors.push('凭证 sha256 非 64 位小写十六进制');
  if (typeof prov.date === 'string' && !v.dateRe.test(prov.date)) errors.push('凭证 date 非 ISO 日期');
  if (typeof prov.side === 'string' && !v.sides.includes(prov.side)) errors.push(`凭证 side 不在封闭消费侧词表：${prov.side}`);

  const source = typeof prov.source === 'string' ? toPosix(prov.source).replace(/\/+$/, '') : '';
  const { entry, error: hitError } = findManifestEntry(manifest.entries ?? [], prov.asset, source, v);
  if (hitError) errors.push(hitError);
  if (!entry) errors.push(`未登记资产版本清单（asset=${prov.asset}, source=${source}，逐出资产区）`);

  let version = typeof prov.version === 'string' ? prov.version : null;
  let note = '';
  if (version === v.unknownVersion && entry) {
    const semver = entry.semver ?? '';
    if (v.semverRe.test(semver)) {
      version = semver;
      note = `${v.unknownVersionNote} ${version}`;
    } else {
      errors.push(`清单 semver 非合法 SemVer：${entry.semver}`);
    }
  } else if (version !== null && !v.semverRe.test(version)) {
    errors.push(`凭证 version 非 SemVer：${version}`);
  }
  if (entry && version && entry.version !== version && entry.semver !== version) {
    errors.push(`版本清单登记不一致：凭证=${version}，清单=${entry.semver}`);
  }
  if (entry && prov.side && entry.side !== prov.side) {
    errors.push(`消费侧与清单登记不一致：凭证=${prov.side}，清单=${entry.side}`);
  }
  conditions.versioned = version !== null && v.semverRe.test(version) && !errors.some((e) => /version|清单/.test(e));

  const files = listRelFiles(assetDir, new Set([v.provenanceFile]));
  const surfaceEvidence = hasContractSurface(files, v);
  conditions.contractSurface = prov.admission?.contractSurface === true
    && entry?.contractSurface === true
    && surfaceEvidence;
  if (!conditions.contractSurface) errors.push('准入②只暴露契约面未通过：缺契约面证据或声明非 true（逐出资产区）');

  const removableDeclared = prov.admission?.removable === true && entry?.removable === true;
  conditions.removable = removableDeclared && removableTest(assetDir, asset, new Set([v.provenanceFile]));
  if (!conditions.removable) errors.push('准入③可退出未通过：卸载测试或声明未通过（逐出资产区）');
  if (!conditions.versioned) errors.push('准入①版本化存在未通过：无 SemVer 版本或清单未命中（逐出资产区）');

  return { ok: errors.length === 0, asset, version, resolvedVersion: version, note: notes.concat(note).join('；'), conditions, errors };
}

function readProjectSide(dir: string, v: Derived): string | null {
  const file = path.join(dir, 'project.json');
  if (!fs.existsSync(file)) return null;
  let json: unknown;
  try {
    json = readJson(file);
  } catch {
    return null;
  }
  for (const key of v.sideFields) {
    const val = key.split('.').reduce<unknown>(
      (acc, k) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined),
      json,
    );
    if (typeof val === 'string' && Object.hasOwn(v.allowedAssetSidesByProjectSide, val)) return val;
  }
  return null;
}

/** 项目顶层准入 + 资产凭证 + 消费侧合规 */
export function checkProjectDir(
  dir: string,
  manifest: AssetManifest = loadManifest(),
  options: AdmissionOptions = {},
): ProjectCheckResult {
  const def = options.def ?? loadDefinition();
  const v = derived(def);
  const root = path.resolve(dir);
  const errors: string[] = [];
  const notes: string[] = [];
  const assets: AssetAdmissionResult[] = [];
  if (!existsDir(root)) return { ok: false, dir: toPosix(root), projectSide: null, assets, notes, errors: [`项目目录不存在：${toPosix(root)}`] };

  const entries = listEntries(root);
  const allowLegacyOut = options.allowLegacyOutDir ?? legacyOutDirMatchesHead(root, REPO_ROOT);
  const seenDirs = new Set<string>();
  for (const e of entries.filter((x) => x.isDirectory())) {
    if (e.name === '.git') continue; // 独立产品仓库自身 Git 元数据，不属于项目业务顶层目录
    seenDirs.add(e.name);
    if (allowLegacyOut && e.name === 'out') {
      notes.push('out/ 为旧形态集中派生产物，与 HEAD 一致，按并行施工 §五由治理合并时统一重生成');
      continue;
    }
    if (v.forbiddenDirs.includes(e.name)) errors.push(`禁止顶层目录：${e.name}/`);
    else if (!v.allowedDirs.includes(e.name)) errors.push(`未登记顶层目录：${e.name}/`);
  }
  for (const e of entries.filter((x) => x.isDirectory())) {
    if (v.slotNames.includes(e.name)) errors.push(`试验/内化隔离槽不得入项目顶层：${e.name}/`);
  }
  for (const e of entries.filter((x) => x.isFile())) {
    if (!v.allowedEntryFiles.includes(e.name)) errors.push(`未登记顶层入口文件：${e.name}`);
    else if (e.name === v.projectConfigFile) {
      try {
        readJson(path.join(root, e.name));
      } catch {
        errors.push(`项目配置文件解析失败：${e.name}`);
      }
    }
  }
  for (const req of v.requiredDirs) {
    if (!seenDirs.has(req)) errors.push(`缺少必需顶层目录：${req}/`);
  }

  const surfaceErrors = checkProjectSurface(root, def, { ...(options.structureBaseline ?? {}), scopeRoot: root });
  for (const e of surfaceErrors) errors.push(e);
  for (const e of checkProjectContracts(root, def)) errors.push(e);

  const projectSide = readProjectSide(root, v);
  if (projectSide) notes.push(`项目消费侧=${projectSide}`);
  else notes.push('消费侧未声明（仅校验资产 side 属封闭三分词表）');

  const assetsDir = path.join(root, 'assets');
  if (fs.existsSync(assetsDir) && !existsDir(assetsDir)) {
    errors.push('assets 必须是目录');
  } else if (existsDir(assetsDir)) {
    for (const e of listEntries(assetsDir)) {
      if (e.name.startsWith('.')) continue;
      if (!e.isDirectory()) {
        errors.push(`assets/ 顶层只允许能力包目录：${e.name}`);
        continue;
      }
      const res = checkAssetAdmission(path.join(assetsDir, e.name), manifest, { def });
      assets.push(res);
      for (const err of res.errors) errors.push(`assets/${e.name}：${err}`);
      if (res.note) notes.push(`assets/${e.name} ${res.note}`);
      if (projectSide) {
        const allowedSides = v.allowedAssetSidesByProjectSide[projectSide] ?? [];
        const assetSide = (() => {
          try {
            return readJson<Partial<Provenance> | null>(path.join(assetsDir, e.name, v.provenanceFile))?.side;
          } catch {
            return undefined;
          }
        })();
        if (assetSide && !allowedSides.includes(assetSide)) {
          errors.push(`跨消费侧误装：${projectSide} 项目禁止安装 ${assetSide} 资产`);
        }
      }
    }
  }
  return { ok: errors.length === 0, dir: toPosix(root), projectSide, assets, notes, errors };
}

/* ---------- CLI 输出与自测 ---------- */

interface ReportResult {
  ok: boolean;
  note?: string | undefined;
  notes?: string[] | undefined;
  errors: string[];
}

export function formatReport(label: string, result: ReportResult, def: AdmissionDefinition, manifest: AssetManifest): string {
  const v = derived(def);
  const kindTotal = v.bucketNames.map((b) => v.kindsOf(b).length).reduce((a, b) => a + b, 0);
  const head = `[检查准入定义] ${label} · 定义式规则 ${def.definitions.length}/${def.invariants.directoryCount}（目录数恒定）`
    + ` · 桶 ${v.bucketNames.length} / 种类 ${kindTotal}（${v.bucketNames.map((b) => `${b} ${v.kindsOf(b).length}`).join('、')}）`
    + ` · 版本清单 ${manifest.entries.length} 条`;
  const lines = [head];
  if (result.note) lines.push(`  [注] ${result.note}`);
  for (const n of result.notes ?? []) lines.push(`  [注] ${n}`);
  for (const e of result.errors ?? []) lines.push(`  [红] ${e}`);
  lines.push(result.ok ? `  [通过] ${label}` : `  [不通过] ${label}（${result.errors.length} 项红）`);
  return lines.join('\n');
}

export function printResult(label: string, result: ReportResult, def: AdmissionDefinition, manifest: AssetManifest): number {
  console.log(formatReport(label, result, def, manifest));
  return result.ok ? 0 : 1;
}

export function runSelfTest(def = loadDefinition(), manifest = loadManifest()): { passed: number; total: number; failed: number } {
  const base = runAdmissionSelfTest({ def, manifest, api: { derived, validateDefinition, checkProjectDir, checkAssetAdmission, checkPlatformBucket } });
  const shape = runStructureSelfTest(def);
  const total = base.total + shape.total;
  const failed = base.failed + shape.failed;
  console.log(`[检查准入定义 --self-test] ${total - failed}/${total} 通过（准入 ${base.passed}/${base.total} + 结构 ${shape.passed}/${shape.total}）`);
  return { passed: total - failed, total, failed };
}

interface AdmissionArgs {
  [key: string]: string | boolean | undefined;
  'self-test'?: boolean;
  definition?: string;
  manifest?: string;
  project?: string;
  asset?: string;
  bucket?: string;
}

export function parseArgs(argv: string[] = process.argv.slice(2)): AdmissionArgs {
  const args: AdmissionArgs = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === undefined) continue;
    if (a === '--self-test') args['self-test'] = true;
    else if (a.startsWith('--')) {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`参数 ${a} 缺少值`);
      args[a.slice(2)] = value;
      i += 1;
    } else throw new Error(`未知参数：${a}`);
  }
  return args;
}

export function main(argv: string[] = process.argv.slice(2)): number {
  const args = parseArgs(argv);
  const def = loadDefinition(args.definition ? path.resolve(args.definition) : DEFAULT_DEF);
  const manifest = loadManifest(args.manifest ? path.resolve(args.manifest) : DEFAULT_MANIFEST);
  if (args['self-test']) {
    const r = runSelfTest(def, manifest);
    return r.failed ? 1 : 0;
  }
  if (args.project) return printResult(`--project ${args.project}`, checkProjectDir(args.project, manifest, { def }), def, manifest);
  if (args.asset) return printResult(`--asset ${args.asset}`, checkAssetAdmission(args.asset, manifest, { def }), def, manifest);
  if (args.bucket) return printResult(`--bucket ${args.bucket}`, checkPlatformBucket(args.bucket, manifest, { def }), def, manifest);
  console.log('用法：node 检查准入定义.ts --self-test | --project <dir> | --asset <dir> | --bucket <dir> [--manifest <json>] [--definition <json>]');
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (err) {
    console.error(`[检查准入定义] 错误：${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}
