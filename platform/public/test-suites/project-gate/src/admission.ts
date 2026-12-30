/**
 * 自适应项目准入判定（随 project-gate 能力包拷入项目，零平台路径依赖，平台与产品零运行时耦合）。
 *
 * 判定分三层：
 * 1) 主声明层（S03）：`kaiwu.project.json`（`kaiwu.project/1`）由随包冻结的 S03 校验核心做结构校验，
 *    再由 `declaration.ts` 把 S03 语义映射为 gate 视图（locations/commands/assetRefs/instructionRefs/metadata）。
 *    产品化事实（成熟度、角色、消费侧、项目上下文、部署档位）只允许放在 `metadata["kaiwu.product"]`。
 * 2) 语义层：路径存在/越界/符号链接、源码扩展名声明、命令 argv、模块依赖图、契约、环境变量、
 *    项目上下文与能力副本 provenance。
 * 3) 兼容层：仅当项目没有 `kaiwu.project.json` 时，才读取 `project.config.json`（`kaiwu.product/2` 及
 *    legacy schema），并输出迁移提示；S03 主声明存在时旧文件不参与判定。
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  existsDir, existsFile, loadGateDefinition, loadGateManifest, loadProductSchema, toPosix,
  type Capability, type CheckProjectDirOptions, type GateAssetResult, type GateProjectResult, type Json, type Policy, type V2View,
} from './model.ts';
import { validateV2 } from './validate-v2.ts';
import { validateLegacy, walkProject, validateSourcesAndSecrets, takeSymlinkNotes, checkAsset } from './checks.ts';
import { validateProjectDeclaration as validateProjectDeclarationView } from './declaration.ts';

/** 平台依赖目录：产品在这里按包依赖方式消费运行时与资产。 */
const DEPENDENCY_ROOT = 'deps';

/** 工具类依赖按 `<id>/<version>` 落盘，版本目录存在即视为已安装。 */
function existsDirAnyVersion(dir: string): boolean {
  try {
    return fs.readdirSync(dir).length > 0;
  } catch {
    return false;
  }
}

export type {
  AssetManifest, AssetManifestEntry, Capability, CheckProjectDirOptions, GateAssetResult, GateProfile, GateProjectResult, ModuleDecl, Policy,
} from './model.ts';
export { gateProfile, loadGateDefinition, loadGateManifest, loadProductSchema } from './model.ts';

function parseJsonFile(file: string): { ok: true; value: Json } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(fs.readFileSync(file, 'utf8')) as Json };
  } catch {
    return { ok: false };
  }
}

export function checkProjectDir(dir: string, options: CheckProjectDirOptions = {}): GateProjectResult {
  const policy = options.policy ?? loadGateDefinition();
  const manifest = options.manifest ?? loadGateManifest();
  const productSchema = options.productSchema ?? loadProductSchema();
  const root = path.resolve(dir);
  const errors: string[] = [];
  const notes: string[] = [];
  const assets: GateAssetResult[] = [];
  if (!existsDir(root)) return { ok: false, dir: toPosix(root), projectSide: null, projectSides: [], manifestSchema: null, assets, notes, errors: [`项目目录不存在：${toPosix(root)}`] };

  const declarationFile = path.join(root, policy.projectDeclarationFile);
  const compatFile = path.join(root, policy.projectManifestFile);
  const hasDeclaration = existsFile(declarationFile);
  const hasCompat = existsFile(compatFile);
  if (!hasDeclaration && !hasCompat) {
    return {
      ok: false, dir: toPosix(root), projectSide: null, projectSides: [], manifestSchema: null, assets, notes,
      errors: [`项目声明缺失：${policy.projectDeclarationFile}（兼容读取旧声明 ${policy.projectManifestFile}）`],
    };
  }

  let view: V2View | null = null;
  let sides: string[] = [];
  let declared: Map<string, Capability> | null = null;
  let declaredIds: string[] = [];
  let id = '';
  let schema: string | null = null;

  if (hasDeclaration) {
    const parsed = parseJsonFile(declarationFile);
    if (!parsed.ok) {
      return { ok: false, dir: toPosix(root), projectSide: null, projectSides: [], manifestSchema: null, assets, notes, errors: [`项目声明 JSON 无效：${policy.projectDeclarationFile}`] };
    }
    schema = typeof parsed.value.schema === 'string' ? parsed.value.schema : null;
    const declarationView = validateProjectDeclarationView(root, parsed.value, policy, errors, notes);
    view = declarationView;
    sides = declarationView.sides;
    declared = declarationView.declared;
    declaredIds = [...declarationView.declared.keys()];
    id = declarationView.id;
    if (hasCompat) notes.push(`检测到旧声明 ${policy.projectManifestFile}：S03 主声明存在时不参与判定，请迁移完成后删除`);
  } else {
    const parsed = parseJsonFile(compatFile);
    if (!parsed.ok) {
      return { ok: false, dir: toPosix(root), projectSide: null, projectSides: [], manifestSchema: null, assets, notes, errors: [`项目声明 JSON 无效：${policy.projectManifestFile}`] };
    }
    const compatObj = parsed.value;
    schema = typeof compatObj.schema === 'string' ? compatObj.schema : null;
    notes.push(`兼容声明：未检测到 ${policy.projectDeclarationFile}，按 ${policy.projectManifestFile} 只读兼容；请按 S03 迁移（草稿生成：node platform/tools/migrate-product-config.ts <项目目录>）`);
    if (schema === policy.productManifestSchema) {
      const compatView = validateV2(root, compatObj, policy, productSchema, options.productSchema, errors, notes);
      view = compatView;
      sides = compatView.sides;
      declared = compatView.declared;
      declaredIds = [...compatView.declared.keys()];
      id = compatView.id;
      notes.push(`项目声明 schema=${schema}（兼容）`);
    } else if (schema && policy.legacySchemas.includes(schema)) {
      const legacy = validateLegacy(root, schema, compatObj, policy, errors, notes);
      sides = legacy.sides;
      declared = legacy.declared;
      declaredIds = legacy.declaredIds;
      id = legacy.id;
    } else {
      errors.push(`不支持的项目声明 schema：${String(schema)}（主声明 ${policy.projectDeclarationSchema}；兼容 ${policy.productManifestSchema} / ${policy.legacySchemas.join(' / ')}）`);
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
        if (!capability) {
          const field = view?.manifestSchema === 'kaiwu.project/1' ? 'assetRefs' : 'capabilities';
          errors.push(`assets/${entry.name}：未在 ${field} 声明的本地能力副本`);
          continue;
        }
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
      if (cap?.deliveryMode === 'dependency') {
        // 资产类走 deps/assets/<id>/entry.json（带版本入口）；工具类（门禁、控制面）走 deps/tooling/<id>/<version>。
        const assetEntry = path.join(root, DEPENDENCY_ROOT, 'assets', capId, 'entry.json');
        const toolingDir = path.join(root, DEPENDENCY_ROOT, 'tooling', capId);
        if (existsDir(path.join(assetsRoot, capId))) errors.push(`dependency 能力不应存在 assets/${capId} 副本，应只走 deps/`);
        else if (!existsFile(assetEntry) && !existsDirAnyVersion(toolingDir)) {
          errors.push(`dependency 能力缺少依赖入口：deps/assets/${capId}/entry.json 或 deps/tooling/${capId}/<version>`);
        }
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
    manifestSchema: schema ?? (hasDeclaration ? policy.projectDeclarationSchema : null),
    assets,
    notes,
    errors,
  };
}

export { validateProjectDeclarationView as validateProjectDeclaration };
export { readProjectContext, validateProjectContext, loadProjectContextSchema, PROJECT_CONTEXT_SCHEMA_ID } from './schema.ts';
export { loadProjectManifestSchema, loadProjectModelRegistry } from './schema.ts';
