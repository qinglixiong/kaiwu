/** project-gate 共享模型、策略加载与路径/命令基础判定（零平台依赖）。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROJECT_CONTEXT_SCHEMA_ID } from './schema.ts';
import type { JsonSchema } from './schema.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, '../data');
const POLICY_PATH = path.join(DATA, 'admission.json');
const MANIFEST_PATH = path.join(DATA, 'asset-manifest.json');
const PRODUCT_SCHEMA_PATH = path.join(DATA, 'product.schema.json');

export type Json = Record<string, unknown>;

export interface Policy {
  schema: string;
  /** S03 主声明文件名（`kaiwu.project.json`）。 */
  projectDeclarationFile: string;
  /** S03 主声明 schema id（`kaiwu.project/1`）。 */
  projectDeclarationSchema: string;
  /** 兼容投影文件名（`project.config.json`）；S03 主声明存在时不再参与判定。 */
  projectManifestFile: string;
  productManifestSchema: string;
  legacySchemas: string[];
  contextSchema: string;
  sourcePolicy: {
    language: string;
    moduleSystem: string;
    nonTypeScriptExtensions: string[];
    ignoredDirectories: string[];
    legacyIgnoredDirectories: string[];
  };
  security: { secretFilePatterns: string[]; secretFileAllowlist: string[]; privateKeyMarkers: string[] };
  commands: {
    allowed: string[];
    required: string[];
    forbiddenExecutables: string[];
    forbiddenTokenPattern: string;
    maxArgvLength: number;
    maxArgLength: number;
  };
  capability: {
    provenanceFile: string;
    provenanceFormat: string;
    requiredProvenanceFields: string[];
    semverPattern: string;
    sha256Pattern: string;
    datePattern: string;
    contractSurfacePatterns: string[];
    allowedSides: string[];
  };
}

export interface Capability {
  id: string;
  version: string;
  deliveryMode: string;
  contractVersion: string;
}

export interface ModuleDecl {
  id: string;
  responsibility: string;
  entrypoint?: string;
  publicExports?: string[];
  dependsOn?: string[];
  contracts?: string[];
}

export interface AssetManifestEntry {
  asset: string;
  version?: string;
  semver?: string;
  date?: string;
  source?: string;
  side?: string;
  contractSurface?: boolean;
  removable?: boolean;
}

export interface AssetManifest {
  entries?: AssetManifestEntry[];
}

export interface GateAssetResult {
  asset: string;
  version: string | null;
  conditions: { versioned: boolean; contractSurface: boolean; removable: boolean };
  errors: string[];
  note: string;
}

export interface GateProjectResult {
  ok: boolean;
  dir: string;
  projectSide: string | null;
  projectSides: string[];
  manifestSchema: string | null;
  assets: GateAssetResult[];
  notes: string[];
  errors: string[];
}

export interface GateProfile {
  manifestSchema: string;
  contextSchema: string;
  legacySchemas: string[];
  sourceLanguage: string;
  moduleSystem: string;
  nonTypeScriptExtensions: string[];
  ignoredDirectories: string[];
  provenanceFields: string[];
  commands: { required: string[]; allowed: string[] };
}

export interface CheckProjectDirOptions {
  policy?: Policy;
  manifest?: AssetManifest;
  productSchema?: JsonSchema;
  allowLegacyOutDir?: boolean;
}

export interface V2View {
  manifestSchema: 'kaiwu.product/2' | 'kaiwu.project/1';
  id: string;
  sides: string[];
  declared: Map<string, Capability>;
  sourceRoots: string[];
  generated: string[];
  runtimeData: string[];
  tests: string[];
  allowedNonTs: Set<string>;
  /** S03 声明下源码允许的扩展名集合（`sourcePolicy.languages[].extensions`）；兼容路径不设置。 */
  sourceExtensions?: Set<string>;
  mappedRoots: string[];
  mappedFiles: Set<string>;
}

export function loadGateDefinition(): Policy {
  return JSON.parse(fs.readFileSync(POLICY_PATH, 'utf8')) as Policy;
}

export function loadGateManifest(): AssetManifest {
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as AssetManifest;
}

export function loadProductSchema(): JsonSchema {
  return JSON.parse(fs.readFileSync(PRODUCT_SCHEMA_PATH, 'utf8')) as JsonSchema;
}

export function gateProfile(): GateProfile {
  const p = loadGateDefinition();
  return {
    manifestSchema: p.productManifestSchema,
    contextSchema: PROJECT_CONTEXT_SCHEMA_ID,
    legacySchemas: [...p.legacySchemas],
    sourceLanguage: p.sourcePolicy.language,
    moduleSystem: p.sourcePolicy.moduleSystem,
    nonTypeScriptExtensions: [...p.sourcePolicy.nonTypeScriptExtensions],
    ignoredDirectories: [...p.sourcePolicy.ignoredDirectories],
    provenanceFields: [...p.capability.requiredProvenanceFields],
    commands: { required: [...p.commands.required], allowed: [...p.commands.allowed] },
  };
}

export const toPosix = (value: string): string => value.split(path.sep).join('/');
export const existsDir = (value: string): boolean => { try { return fs.statSync(value).isDirectory(); } catch { return false; } };
export const existsFile = (value: string): boolean => { try { return fs.statSync(value).isFile(); } catch { return false; } };

export function within(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}

export function normalizeRel(value: string): string {
  return value === '.' ? '.' : toPosix(value).replace(/^\.\//, '').replace(/\/+$/, '');
}

export function safeRelative(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.includes('\0') || value.includes('\\')) return false;
  if (value === '.') return true;
  if (path.isAbsolute(value)) return false;
  return value.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

export function realInside(root: string, abs: string): boolean {
  try {
    const realRoot = fs.realpathSync(root);
    const realTarget = fs.realpathSync(abs);
    return within(realRoot, realTarget);
  } catch {
    return false;
  }
}

export function checkExistingFile(root: string, rel: string, label: string, errors: string[]): string | null {
  if (!safeRelative(rel)) { errors.push(`${label} 路径不安全：${String(rel)}`); return null; }
  const abs = path.resolve(root, rel);
  if (!within(root, abs)) { errors.push(`${label} 越出项目根：${rel}`); return null; }
  if (!existsFile(abs)) { errors.push(`${label} 不存在或不是文件：${rel}`); return null; }
  if (!realInside(root, abs)) { errors.push(`${label} 经符号链接逃逸项目根：${rel}`); return null; }
  return normalizeRel(rel);
}

export function checkExistingEntry(root: string, rel: string, label: string, errors: string[], wantDir?: boolean): string | null {
  if (!safeRelative(rel)) { errors.push(`${label} 路径不安全：${String(rel)}`); return null; }
  const abs = path.resolve(root, rel);
  if (!within(root, abs)) { errors.push(`${label} 越出项目根：${rel}`); return null; }
  const ok = wantDir === true ? existsDir(abs) : (existsFile(abs) || existsDir(abs));
  if (!ok) { errors.push(`${label} 不存在${wantDir === true ? '或不是目录' : ''}：${rel}`); return null; }
  if (!realInside(root, abs)) { errors.push(`${label} 经符号链接逃逸项目根：${rel}`); return null; }
  return normalizeRel(rel);
}

export function overlaps(a: string, b: string): boolean {
  if (a === '.' || b === '.') return true;
  return a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
}

export function secretFileName(name: string, policy: Policy): boolean {
  const lower = name.toLowerCase();
  if (policy.security.secretFileAllowlist.some((item) => item.toLowerCase() === lower)) return false;
  return policy.security.secretFilePatterns.some((pattern) => {
    const p = pattern.toLowerCase();
    if (p === '.env.*') return lower.startsWith('.env.');
    if (p.startsWith('*.')) return lower.endsWith(p.slice(1));
    return lower === p;
  });
}

export function listFilesRecursive(dir: string, ignore: Set<string>, errors: string[], labelPrefix: string): string[] {
  const out: string[] = [];
  const rootReal = fs.realpathSync(dir);
  const walk = (current: string, rel: string): void => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(current, entry.name);
      const child = rel ? rel + '/' + entry.name : entry.name;
      if (ignore.has(entry.name)) continue;
      if (entry.isSymbolicLink()) {
        try {
          if (!within(rootReal, fs.realpathSync(abs))) errors.push(`${labelPrefix}符号链接逃逸目录：${child}`);
          else errors.push(`${labelPrefix}能力包内不允许符号链接：${child}`);
        } catch { errors.push(`${labelPrefix}无效或断开的符号链接：${child}`); }
        continue;
      }
      if (entry.isDirectory()) {
        walk(abs, child);
      } else if (entry.isFile()) out.push(child);
    }
  };
  walk(dir, '');
  return out;
}

export function validateArgv(name: string, argv: unknown, policy: Policy, errors: string[]): string[] {
  const values: string[] = [];
  if (!Array.isArray(argv) || argv.length === 0) { errors.push(`命令 ${name} 必须是非空 argv 数组`); return values; }
  if (argv.length > policy.commands.maxArgvLength) errors.push(`命令 ${name} 参数数量超过上限 ${policy.commands.maxArgvLength}`);
  const forbiddenRe = new RegExp(policy.commands.forbiddenTokenPattern);
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (typeof token !== 'string' || token.length === 0) { errors.push(`命令 ${name} 第 ${i} 项必须是非空字符串`); continue; }
    if (token.length > policy.commands.maxArgLength) errors.push(`命令 ${name} 第 ${i} 项超过长度上限`);
    if (forbiddenRe.test(token)) errors.push(`命令 ${name} 第 ${i} 项含 shell 控制字符或命令替换：${token}`);
    values.push(token);
  }
  const exe = values[0] ? path.basename(values[0]).toLowerCase().replace(/\.exe$/, '') : '';
  if (exe && policy.commands.forbiddenExecutables.includes(exe)) {
    errors.push(`命令 ${name} 不得通过 shell 解释器执行任意字符串：${values[0]}`);
  }
  return values;
}

