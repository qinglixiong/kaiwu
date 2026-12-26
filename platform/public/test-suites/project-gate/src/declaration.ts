/**
 * S03 项目声明（`kaiwu.project.json`，schema `kaiwu.project/1`）的薄消费层。
 *
 * 职责边界：
 * 1) 结构：完全委托随包冻结的 S03 校验核心（`data/schemas/project.schema.json` +
 *    `data/schemas/common.schema.json`，与 `platform/public/contracts/project-model/schemas/` 逐字节一致），
 *    本文件不重复声明字段表、枚举或 UUID 规则，避免出现第二个事实源；
 * 2) 语义：把 S03 语义映射到 gate 既有的项目视图（locations/commands/assetRefs/instructionRefs/metadata），
 *    再做路径存在性、命令 argv、能力副本、项目上下文等无法由 Schema 表达的检查；
 * 3) 事实：产品化扩展（成熟度、角色、消费侧、项目上下文、部署档位）只允许存放在
 *    `metadata["kaiwu.product"]`（S03 的 namespacedMetadata 扩展位），不新增顶层字段。
 */
import fs from 'node:fs';
import path from 'node:path';
import { validateSchemaInRegistry, loadProjectManifestSchema, readProjectContext, PROJECT_CONTEXT_SCHEMA_ID } from './schema.ts';
import {
  checkExistingEntry, checkExistingFile, existsFile, normalizeRel, safeRelative, validateArgv, within,
  type Capability, type Json, type Policy, type V2View,
} from './model.ts';

const PRODUCT_METADATA_KEY = 'kaiwu.product';
const PRODUCT_METADATA_KEYS = new Set(['maturity', 'role', 'verificationTargets', 'consumerSides', 'projectContext', 'deploymentProfiles', 'templateProvenance']);

/** `deliveryKind`（S03 assetReference）→ gate 既有 `deliveryMode` 词表。 */
const DELIVERY_KIND_MAP: Record<string, string> = {
  'vendored-source': 'vendored-copy',
  'package': 'remote-adapter',
  'remote-service': 'remote-adapter',
  'reference-only': 'reference-only',
};

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

interface LocationEntry {
  locationId: string;
  kind: string;
  path: string;
}

/** 校验 `kaiwu.project.json` 并派生出 gate 语义视图；错误信息统一使用 S03 字段名。 */
export function validateProjectDeclaration(
  root: string,
  obj: Json,
  policy: Policy,
  errors: string[],
  notes: string[],
): V2View {
  const { schema, registry } = loadProjectManifestSchema();
  errors.push(...validateSchemaInRegistry(obj, schema, registry));
  notes.push(`项目声明 schema=${asString(obj.schema)}（随包 S03 校验核心）`);

  const id = asString(obj.projectId);

  /* ---------- locations → 源码/测试/生成物/运行数据/契约/指令 ---------- */
  const locations: LocationEntry[] = [];
  const locationIds = new Set<string>();
  for (const raw of asArray(obj.locations)) {
    const location = asRecord(raw);
    const locationId = asString(location.locationId);
    if (locationIds.has(locationId)) errors.push(`locations.locationId 重复：${locationId}`);
    locationIds.add(locationId);
    locations.push({ locationId, kind: asString(location.kind), path: asString(location.path) });
  }
  const byKind = (kind: string): LocationEntry[] => locations.filter((item) => item.kind === kind);
  const checkedPaths = (kind: string, mustExist: boolean, wantDir: boolean, label: string): string[] => {
    const out: string[] = [];
    for (const item of byKind(kind)) {
      if (!mustExist) {
        if (!safeRelative(item.path)) { errors.push(`${label} 路径不安全：${item.path}`); continue; }
        const abs = path.resolve(root, item.path);
        if (!within(root, abs)) { errors.push(`${label} 越出项目根：${item.path}`); continue; }
        out.push(normalizeRel(item.path));
        continue;
      }
      const entry = checkExistingEntry(root, item.path, label, errors, wantDir);
      if (entry) out.push(entry);
    }
    return out;
  };
  const sourceRoots = checkedPaths('source', true, true, 'locations(source).path');
  const tests = checkedPaths('test', true, false, 'locations(test).path');
  const generated = checkedPaths('generated', false, false, 'locations(generated).path');
  const runtimeData = checkedPaths('runtime-data', false, false, 'locations(runtime-data).path');
  for (const out of generated) {
    if (out === '.' || out === 'assets') errors.push(`locations(generated).path 不得指向项目根或受保护路径：${out}`);
  }

  /* ---------- projectContracts ---------- */
  const contractIds = new Set<string>();
  const contractPaths = new Set<string>();
  for (const raw of asArray(obj.projectContracts)) {
    const contract = asRecord(raw);
    const contractId = asString(contract.id);
    if (contractIds.has(contractId)) errors.push(`projectContracts.id 重复：${contractId}`);
    contractIds.add(contractId);
    const locationId = asString(contract.locationId);
    const location = locations.find((item) => item.locationId === locationId);
    if (!location) { errors.push(`projectContracts.${contractId}.locationId 未在 locations 声明：${locationId}`); continue; }
    const norm = checkExistingEntry(root, location.path, `projectContracts.${contractId}`, errors);
    if (!norm) continue;
    if (contractPaths.has(norm)) errors.push(`projectContracts 路径重复声明：${norm}`);
    contractPaths.add(norm);
    const type = asString(contract.type);
    if ((type === 'json-schema' || type === 'json') && existsFile(path.resolve(root, location.path))) {
      try { JSON.parse(fs.readFileSync(path.resolve(root, location.path), 'utf8')); }
      catch { errors.push(`契约 JSON 无法解析：${norm}`); }
    }
  }

  /* ---------- sourcePolicy.languages → 允许的源码扩展名 ---------- */
  const sourceExtensions = new Set<string>();
  const sourcePolicy = asRecord(obj.sourcePolicy);
  for (const raw of asArray(sourcePolicy.languages)) {
    const language = asRecord(raw);
    for (const locationId of asArray(language.locationIds).map(asString)) {
      if (!locationIds.has(locationId)) errors.push(`sourcePolicy.languages.locationIds 未在 locations 声明：${locationId}`);
    }
    for (const ext of asArray(language.extensions).map(asString)) sourceExtensions.add(ext.toLowerCase());
  }

  /* ---------- commands ---------- */
  const declaredCommands = new Map<string, string[]>();
  for (const raw of asArray(obj.commands)) {
    const command = asRecord(raw);
    const purpose = asString(command.purpose);
    const argv = validateArgv(`commands.${asString(command.commandId) || purpose}`, command.argv, policy, errors);
    if (!declaredCommands.has(purpose)) declaredCommands.set(purpose, argv);
  }
  for (const required of policy.commands.required) {
    if (!declaredCommands.has(required)) errors.push(`commands 缺少 purpose=${required} 的必需命令`);
  }

  /* ---------- assetRefs + capabilityRefs → 能力副本声明 ---------- */
  const capabilityContracts = new Map<string, string>();
  for (const raw of asArray(obj.capabilityRefs)) {
    const ref = asRecord(raw);
    capabilityContracts.set(asString(ref.capabilityId), asString(ref.contractVersion));
  }
  const declared = new Map<string, Capability>();
  for (const raw of asArray(obj.assetRefs)) {
    const ref = asRecord(raw);
    const assetId = asString(ref.assetId);
    if (declared.has(assetId)) { errors.push(`assetRefs.assetId 重复：${assetId}`); continue; }
    const deliveryKind = asString(ref.deliveryKind);
    const deliveryMode = DELIVERY_KIND_MAP[deliveryKind];
    if (!deliveryMode) { errors.push(`assetRefs.${assetId}.deliveryKind 无法映射到副本策略：${deliveryKind}`); continue; }
    const assetVersion = asString(ref.assetVersion);
    declared.set(assetId, {
      id: assetId,
      version: assetVersion,
      deliveryMode,
      contractVersion: capabilityContracts.get(assetId) || assetVersion,
    });
  }
  for (const capabilityId of capabilityContracts.keys()) {
    if (declared.has(capabilityId)) continue;
    notes.push(`capabilityRefs.${capabilityId} 未声明本地资产副本（按远端/引用能力处理）`);
  }

  /* ---------- instructionRefs → AI 指令文件 ---------- */
  const aiFiles = new Set<string>();
  const aiDirs = new Set<string>();
  for (const raw of asArray(obj.instructionRefs)) {
    const ref = asRecord(raw);
    const locationId = asString(ref.locationId);
    const location = locations.find((item) => item.locationId === locationId);
    if (!location) { errors.push(`instructionRefs.locationId 未在 locations 声明：${locationId}`); continue; }
    const norm = checkExistingFile(root, location.path, `instructionRefs.${asString(ref.instructionId)}`, errors);
    if (norm) { aiFiles.add(norm); aiDirs.add(norm.includes('/') ? norm.slice(0, norm.indexOf('/')) : norm); }
  }

  /* ---------- metadata["kaiwu.product"] → 产品化事实 ---------- */
  const metadata = asRecord(obj.metadata);
  const productMeta = asRecord(metadata[PRODUCT_METADATA_KEY]);
  for (const key of Object.keys(productMeta)) {
    if (!PRODUCT_METADATA_KEYS.has(key)) errors.push(`metadata["${PRODUCT_METADATA_KEY}"] 含未知字段：${key}`);
  }
  const maturity = asString(productMeta.maturity) || 'reference';
  notes.push(`产品 id=${id} 成熟度=${maturity}`);

  const contextFiles = new Set<string>();
  const contextDirs = new Set<string>();
  const contextRel = asString(productMeta.projectContext);
  if (contextRel) {
    const norm = checkExistingFile(root, contextRel, `metadata["${PRODUCT_METADATA_KEY}"].projectContext`, errors);
    if (norm) {
      contextFiles.add(norm);
      if (norm.includes('/')) contextDirs.add(norm.slice(0, norm.indexOf('/')));
      const read = readProjectContext(root, contextRel);
      if (!read.validation.ok) {
        for (const message of read.validation.errors) errors.push(`项目上下文：${message}`);
      } else {
        const value = read.value as Record<string, unknown>;
        if (id && value.projectId !== id) errors.push(`项目上下文 projectId 与项目声明不一致：${String(value.projectId)} ≠ ${id}`);
        if (value.schema !== (policy.contextSchema || PROJECT_CONTEXT_SCHEMA_ID)) errors.push(`项目上下文 schema 必须为 ${policy.contextSchema}`);
        notes.push(`项目上下文条目=${read.validation.entries} 验收=${read.validation.acceptance} 证据=${read.validation.evidence}`);
      }
    }
  }

  const targetIds = new Set(asArray(obj.targetRefs).map((raw) => asString(asRecord(raw).targetId)));
  const deploymentProfiles = asArray(productMeta.deploymentProfiles);
  const profileIds = new Set<string>();
  for (const raw of deploymentProfiles) {
    const profile = asRecord(raw);
    const pid = asString(profile.id);
    if (profileIds.has(pid)) errors.push(`deploymentProfiles.id 重复：${pid}`);
    profileIds.add(pid);
    const target = asString(profile.target);
    if (target && targetIds.size > 0 && !targetIds.has(target)) errors.push(`deploymentProfiles.${pid}.target 引用未声明 targetRefs：${target}`);
    if (profile.start !== undefined) validateArgv(`deploymentProfiles.${pid}.start`, profile.start, policy, errors);
    if (profile.build !== undefined) validateArgv(`deploymentProfiles.${pid}.build`, profile.build, policy, errors);
    for (const out of asArray(profile.outputs).map(asString)) {
      if (!safeRelative(out)) errors.push(`deploymentProfiles.${pid}.outputs 路径不安全：${out}`);
      else if (!within(root, path.resolve(root, out))) errors.push(`deploymentProfiles.${pid}.outputs 越出项目根：${out}`);
    }
  }

  const declaredSides = asArray(productMeta.consumerSides).map(asString).filter(Boolean);
  let sides: string[];
  if (declaredSides.length > 0) sides = declaredSides;
  else {
    const front = [...targetIds].some((id) => /browser|static|web/i.test(id));
    const back = [...targetIds].some((id) => /node|server|worker|deno|bun/i.test(id));
    sides = [...(front ? ['frontend'] : []), ...(back ? ['backend'] : [])];
  }
  notes.push(`消费侧=${sides.join('+') || '未声明'}`);

  /* ---------- modules ---------- */
  const moduleIds = new Set<string>();
  const moduleDeps = new Map<string, string[]>();
  for (const raw of asArray(obj.modules)) {
    const mod = asRecord(raw);
    const moduleId = asString(mod.moduleId);
    if (moduleIds.has(moduleId)) errors.push(`modules.moduleId 重复：${moduleId}`);
    moduleIds.add(moduleId);
  }
  for (const raw of asArray(obj.modules)) {
    const mod = asRecord(raw);
    const moduleId = asString(mod.moduleId);
    for (const entry of asArray(mod.entrypoints).map(asString)) checkExistingFile(root, entry, `modules.${moduleId}.entrypoints`, errors);
    for (const exported of asArray(mod.publicExports).map(asString)) {
      if (safeRelative(exported) && /[./]/.test(exported)) checkExistingFile(root, exported, `modules.${moduleId}.publicExports`, errors);
    }
    for (const refId of asArray(mod.projectContractRefs).map(asString)) {
      if (!contractIds.has(refId)) errors.push(`modules.${moduleId}.projectContractRefs 引用未声明契约：${refId}`);
    }
    const deps: string[] = [];
    for (const rawDep of asArray(mod.dependencies)) {
      const dep = asRecord(rawDep);
      const target = asRecord(dep.target);
      if (asString(target.kind) !== 'module') continue;
      const depId = asString(target.moduleId);
      deps.push(depId);
      if (depId === moduleId) errors.push(`模块不得依赖自身：${moduleId}`);
      else if (moduleIds.size > 0 && !moduleIds.has(depId)) errors.push(`模块 ${moduleId} 依赖未声明模块：${depId}`);
    }
    moduleDeps.set(moduleId, deps);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (node: string): void => {
    if (visited.has(node)) return;
    if (visiting.has(node)) { errors.push(`模块依赖存在环：${node}`); return; }
    visiting.add(node);
    for (const dep of moduleDeps.get(node) ?? []) if (moduleIds.has(dep)) visit(dep);
    visiting.delete(node);
    visited.add(node);
  };
  for (const moduleId of moduleIds) visit(moduleId);

  /* ---------- environment ---------- */
  const envNames = new Set<string>();
  for (const raw of asArray(obj.environment)) {
    const name = asString(asRecord(raw).name);
    if (envNames.has(name)) errors.push(`环境变量声明重复：${name}`);
    envNames.add(name);
  }

  /* ---------- 语义映射覆盖（未被映射的根目录/根文件） ---------- */
  const commandFiles = new Set<string>();
  for (const argv of declaredCommands.values()) {
    for (const token of argv.slice(1)) {
      if (!token.startsWith('-') && safeRelative(token)) {
        const abs = path.resolve(root, token);
        if (existsFile(abs)) commandFiles.add(normalizeRel(token));
      }
    }
  }
  const mappedRoots = new Set<string>([...sourceRoots, ...generated, ...runtimeData, ...tests, ...aiDirs, ...contextDirs]);
  for (const item of byKind('contract')) mappedRoots.add(item.path.includes('/') ? item.path.slice(0, item.path.indexOf('/')) : item.path);
  const mappedFiles = new Set<string>([...contractPaths, ...commandFiles, ...aiFiles, ...contextFiles, ...tests]);
  for (const raw of asArray(obj.modules)) {
    const mod = asRecord(raw);
    for (const entry of asArray(mod.entrypoints).map(asString)) if (safeRelative(entry)) mappedFiles.add(normalizeRel(entry));
    for (const exported of asArray(mod.publicExports).map(asString)) if (safeRelative(exported)) mappedFiles.add(normalizeRel(exported));
  }

  return {
    manifestSchema: 'kaiwu.project/1',
    id,
    sides,
    declared,
    sourceRoots,
    generated,
    runtimeData,
    tests,
    allowedNonTs: new Set<string>(),
    sourceExtensions,
    mappedRoots: [...mappedRoots],
    mappedFiles,
  };
}
