/**
 * 自适应项目准入判定（随 project-gate 能力包拷入项目，零平台路径依赖，平台与产品零运行时耦合）。
 *
 * 判定分三层：
 * 1) 结构层：用随包冻结的 JSON Schema 校验 project.config.json（kaiwu.product/2，未知字段拒绝）；
 * 2) 语义层：路径存在/越界/符号链接、源码范围、命令 argv、模块依赖图、契约、环境变量、部署档位、
 *    项目上下文与模板/资产 provenance；
 * 3) 兼容层：旧 kaiwu.product/1 与 kaiwu.project-config/1 以显式 legacy 模式只做安全与资产校验，
 *    不再执行固定目录名、深度、文件数或源码行数上限。
 * 4) 主声明结构层：当项目存在 kaiwu.project.json（S03 kaiwu.project/1）时，按 S03 必填字段/未知字段/projectId UUIDv7/kind 枚举做结构校验，
 *    并校验 projectId 与 product 声明 id 一致；gate 仍以 kaiwu.product/2 为产品声明（完整切 S03 消费为后续批次）。
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  existsDir, existsFile, loadGateDefinition, loadGateManifest, loadProductSchema, toPosix,
  type Capability, type CheckProjectDirOptions, type GateAssetResult, type GateProjectResult, type Json, type Policy, type V2View,
} from './model.ts';
import { validateV2 } from './validate-v2.ts';
import { validateLegacy, walkProject, validateSourcesAndSecrets, takeSymlinkNotes, checkAsset } from './checks.ts';

export type {
  AssetManifest, AssetManifestEntry, Capability, CheckProjectDirOptions, GateAssetResult, GateProfile, GateProjectResult, ModuleDecl, Policy,
} from './model.ts';
export { gateProfile, loadGateDefinition, loadGateManifest, loadProductSchema } from './model.ts';

const PROJECT_DECLARATION_REQUIRED = [
  'schema', 'projectId', 'name', 'kind', 'modules', 'packages', 'locations', 'sourcePolicy',
  'profileRefs', 'targetRefs', 'projectContracts', 'capabilityRefs', 'assetRefs', 'commands',
  'environment', 'instructionRefs',
] as const;
const PROJECT_DECLARATION_OPTIONAL = ['description', 'repository', 'workspaceRef', 'metadata'] as const;
export const PROJECT_DECLARATION_KINDS = ['application', 'service', 'library', 'cli', 'platform', 'tooling', 'other'] as const;
const UUID_V7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** kaiwu.project.json（S03 kaiwu.project/1）的结构校验：必填字段、未知顶层字段、projectId UUIDv7、kind 枚举。 */
function validateProjectDeclaration(raw: Json, errors: string[]): boolean {
  let ok = true;
  if (raw.schema !== 'kaiwu.project/1') {
    errors.push(`kaiwu.project.json 的 schema 必须是 kaiwu.project/1：${String(raw.schema)}`);
    return false;
  }
  const allowed = new Set<string>([...PROJECT_DECLARATION_REQUIRED, ...PROJECT_DECLARATION_OPTIONAL]);
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) {
      errors.push(`kaiwu.project.json 含未知顶层字段：${key}`);
      ok = false;
    }
  }
  for (const key of PROJECT_DECLARATION_REQUIRED) {
    if (!(key in raw)) {
      errors.push(`kaiwu.project.json 缺少必填字段：${key}`);
      ok = false;
    }
  }
  if (typeof raw.projectId !== 'string' || !UUID_V7_RE.test(raw.projectId)) {
    errors.push('kaiwu.project.json 的 projectId 必须是 UUIDv7');
    ok = false;
  }
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    errors.push('kaiwu.project.json 的 name 必须是非空字符串');
    ok = false;
  }
  if (typeof raw.kind !== 'string' || !(PROJECT_DECLARATION_KINDS as readonly string[]).includes(raw.kind)) {
    errors.push(`kaiwu.project.json 的 kind 非法：${String(raw.kind)}（允许 ${PROJECT_DECLARATION_KINDS.join(' / ')}）`);
    ok = false;
  }
  return ok;
}

export function checkProjectDir(dir: string, options: CheckProjectDirOptions = {}): GateProjectResult {
  const policy = options.policy ?? loadGateDefinition();
  const manifest = options.manifest ?? loadGateManifest();
  const productSchema = options.productSchema ?? loadProductSchema();
  const root = path.resolve(dir);
  const errors: string[] = [];
  const notes: string[] = [];
  const assets: GateAssetResult[] = [];
  const manifestFile = path.join(root, policy.projectManifestFile);
  if (!existsDir(root)) return { ok: false, dir: toPosix(root), projectSide: null, projectSides: [], manifestSchema: null, assets, notes, errors: [`项目目录不存在：${toPosix(root)}`] };
  if (!existsFile(manifestFile)) {
    return { ok: false, dir: toPosix(root), projectSide: null, projectSides: [], manifestSchema: null, assets, notes, errors: [`项目声明缺失：${policy.projectManifestFile}`] };
  }
  let obj: Json;
  try { obj = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as Json; }
  catch { return { ok: false, dir: toPosix(root), projectSide: null, projectSides: [], manifestSchema: null, assets, notes, errors: [`项目声明 JSON 无效：${policy.projectManifestFile}`] }; }
  const schema = typeof obj.schema === 'string' ? obj.schema : null;
  const kaiwuProjectFile = path.join(root, 'kaiwu.project.json');
  let projectDeclaration: Json | null = null;
  if (existsFile(kaiwuProjectFile)) {
    try {
      const raw = JSON.parse(fs.readFileSync(kaiwuProjectFile, 'utf8')) as Json;
      if (validateProjectDeclaration(raw, errors)) projectDeclaration = raw;
    } catch {
      errors.push('kaiwu.project.json JSON 无效');
    }
  }

  let view: V2View | null = null;
  let sides: string[] = [];
  let declared: Map<string, Capability> | null = null;
  let declaredIds: string[] = [];
  let id = '';
  if (schema === policy.productManifestSchema) {
    view = validateV2(root, obj, policy, productSchema, options.productSchema, errors, notes);
    sides = view.sides;
    declared = view.declared;
    declaredIds = [...view.declared.keys()];
    id = view.id;
    notes.push(`项目声明 schema=${schema}`);
  } else if (schema && policy.legacySchemas.includes(schema)) {
    const legacy = validateLegacy(root, schema, obj, policy, errors, notes);
    sides = legacy.sides;
    declared = legacy.declared;
    declaredIds = legacy.declaredIds;
    id = legacy.id;
  } else {
    errors.push(`不支持的项目声明 schema：${String(schema)}（支持 ${policy.productManifestSchema}，兼容 ${policy.legacySchemas.join(' / ')}）`);
  }

  if (projectDeclaration) {
    const manifestId = typeof projectDeclaration.projectId === 'string' ? projectDeclaration.projectId : '';
    if (!manifestId) {
      errors.push('kaiwu.project.json 缺少 projectId');
    } else if (id && manifestId !== id) {
      errors.push(`项目身份不一致：kaiwu.project.json projectId=${manifestId} ≠ project.config.json id=${id}`);
    } else if (id) {
      notes.push(`kaiwu.project.json 身份一致（projectId=${manifestId}）`);
      if (typeof projectDeclaration.name === 'string' && projectDeclaration.name !== obj.name) {
        notes.push(`kaiwu.project.json name 与 product 声明不同：${projectDeclaration.name} ≠ ${String(obj.name)}`);
      }
    }
  }

  const ignored = new Set<string>(policy.sourcePolicy.ignoredDirectories);
  if (!view) for (const name of policy.sourcePolicy.legacyIgnoredDirectories) ignored.add(name);
  else for (const out of [...view.generated, ...view.runtimeData]) {
    const top = out.split('/')[0];
    if (top && top !== '.') ignored.add(top);
  }
  const files = walkProject(root, ignored, errors);
  validateSourcesAndSecrets(root, files, view, policy, errors, notes);
  const symlinkNotes = takeSymlinkNotes();
  if (symlinkNotes.length > 0) notes.push(`项目内存在符号链接（未逃逸，不跟随）：${symlinkNotes.join(', ')}`);

  const assetsRoot = path.join(root, 'assets');
  if (fs.existsSync(assetsRoot) && !existsDir(assetsRoot)) {
    errors.push('assets 必须是目录');
  } else if (existsDir(assetsRoot)) {
    for (const entry of fs.readdirSync(assetsRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.')) continue;
      if (entry.isSymbolicLink()) { errors.push(`assets/ 顶层不允许符号链接：${entry.name}`); continue; }
      if (!entry.isDirectory()) { errors.push(`assets/ 顶层只允许能力包目录：${entry.name}`); continue; }
      let capability: Capability | null = null;
      if (declared) {
        capability = declared.get(entry.name) ?? null;
        if (!capability) { errors.push(`assets/${entry.name}：未在 capabilities 声明的本地能力副本`); continue; }
        if (capability.deliveryMode !== 'vendored-copy') { errors.push(`assets/${entry.name}：deliveryMode 不是 vendored-copy，不应存在本地副本`); continue; }
      }
      const result = checkAsset(path.join(assetsRoot, entry.name), entry.name, capability, manifest, policy, sides, errors, notes);
      assets.push(result);
    }
    for (const capId of declaredIds) {
      const cap = declared?.get(capId);
      if (cap?.deliveryMode === 'vendored-copy' && !existsDir(path.join(assetsRoot, capId))) {
        errors.push(`声明的 vendored-copy 能力不存在：assets/${capId}`);
      }
      if (cap?.deliveryMode === 'remote-adapter' && existsDir(path.join(assetsRoot, capId))) {
        errors.push(`remote-adapter 能力不应存在本地副本：assets/${capId}`);
      }
    }
  } else if (declaredIds.length > 0) {
    for (const capId of declaredIds) {
      if (declared?.get(capId)?.deliveryMode === 'vendored-copy') errors.push(`声明的 vendored-copy 能力不存在：assets/${capId}`);
    }
  }

  return {
    ok: errors.length === 0,
    dir: toPosix(root),
    projectSide: sides[0] ?? null,
    projectSides: sides,
    manifestSchema: schema,
    assets,
    notes,
    errors,
  };
}

export { readProjectContext, validateProjectContext, loadProjectContextSchema, PROJECT_CONTEXT_SCHEMA_ID } from './schema.ts';
