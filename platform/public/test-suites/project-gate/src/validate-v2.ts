/** kaiwu.product/2 语义校验：Schema、路径、命令、契约、模块依赖图、环境变量与部署档位。 */
import fs from 'node:fs';
import path from 'node:path';
import { validateSchema, type JsonSchema } from './schema.ts';
import { readProjectContext, PROJECT_CONTEXT_SCHEMA_ID } from './schema.ts';
import {
  checkExistingEntry, checkExistingFile, existsFile, normalizeRel, overlaps, realInside, safeRelative,
  validateArgv, within,
  type Capability, type Json, type ModuleDecl, type Policy, type V2View,
} from './model.ts';

export function validateV2(
  root: string,
  obj: Json,
  policy: Policy,
  productSchema: JsonSchema,
  contextSchema: JsonSchema | undefined,
  errors: string[],
  notes: string[],
): V2View {
  errors.push(...validateSchema(obj, productSchema));
  const id = typeof obj.id === 'string' ? obj.id : '';
  const runtimeTargets = Array.isArray(obj.runtimeTargets) ? obj.runtimeTargets as Array<Record<string, unknown>> : [];
  const runtimes = new Set<string>();
  for (const target of runtimeTargets) {
    const runtime = String(target.runtime ?? '');
    runtimes.add(runtime);
    if (typeof target.entrypoint === 'string') {
      const file = checkExistingFile(root, target.entrypoint, `runtimeTargets(${runtime}).entrypoint`, errors);
      if (file) notes.push(`运行入口 ${runtime}: ${file}`);
    }
  }
  const maturity = typeof obj.maturity === 'string' ? obj.maturity : 'reference';
  notes.push(`产品 id=${id} 成熟度=${maturity}`);

  const paths = (obj.paths ?? {}) as Record<string, unknown>;
  const rawRoots = Array.isArray(paths.sourceRoots) ? paths.sourceRoots as string[] : [];
  const sourceRoots: string[] = [];
  for (const raw of rawRoots) {
    const dir = checkExistingEntry(root, raw, 'paths.sourceRoots', errors, true);
    if (dir) sourceRoots.push(dir);
  }
  const readList = (field: string, mustExist: boolean): string[] => {
    const raw = Array.isArray(paths[field]) ? paths[field] as string[] : [];
    const out: string[] = [];
    for (const item of raw) {
      if (!safeRelative(item)) { errors.push(`paths.${field} 路径不安全：${String(item)}`); continue; }
      const normalized = normalizeRel(item);
      if (mustExist) {
        const entry = checkExistingEntry(root, item, `paths.${field}`, errors);
        if (!entry) continue;
        out.push(entry);
      } else {
        const abs = path.resolve(root, item);
        if (!within(root, abs)) { errors.push(`paths.${field} 越出项目根：${item}`); continue; }
        out.push(normalized);
      }
    }
    return out;
  };
  const generated = readList('generated', false);
  const runtimeData = readList('runtimeData', false);
  const tests = readList('tests', true);
  for (const out of [...generated, ...runtimeData]) {
    const isGenerated = generated.includes(out);
    for (const src of sourceRoots) {
      // 生成物目录允许位于源码目录之内（如 frontend/dist），构建时跳过；但生成物/运行数据不得包含或等同于源码范围。
      const outContainsSource = src === out || src.startsWith(out + '/');
      const overlap = isGenerated ? outContainsSource : overlaps(out, src);
      if (overlap) errors.push(`paths.${isGenerated ? 'generated' : 'runtimeData'} 与 sourceRoots 重叠：${out} ↔ ${src}`);
    }
  }
  for (const f of generated) if (f === '.' || f === 'assets' || f === policy.projectManifestFile) errors.push(`paths.generated 不得指向项目根或受保护路径：${f}`);

  const allowedNonTs = new Set<string>();
  const sourcePolicy = (obj.sourcePolicy ?? {}) as Record<string, unknown>;
  const allowedList = Array.isArray(sourcePolicy.allowedNonTypeScript) ? sourcePolicy.allowedNonTypeScript as Array<Record<string, unknown>> : [];
  for (const item of allowedList) {
    const rel = typeof item.path === 'string' ? item.path : '';
    const norm = checkExistingFile(root, rel, 'sourcePolicy.allowedNonTypeScript', errors);
    if (!norm) continue;
    const inRoot = sourceRoots.some((src) => src === '.' || norm === src || norm.startsWith(src + '/'));
    if (sourceRoots.length > 0 && !inRoot) errors.push(`allowedNonTypeScript 不在 sourceRoots 内：${norm}`);
    if (allowedNonTs.has(norm)) errors.push(`allowedNonTypeScript 重复：${norm}`);
    allowedNonTs.add(norm);
  }

  const commands = (obj.commands ?? {}) as Record<string, unknown>;
  const commandFiles = new Set<string>();
  for (const name of policy.commands.allowed) {
    if (!(name in commands)) continue;
    const argv = validateArgv(name, commands[name], policy, errors);
    for (const token of argv.slice(1)) {
      if (!token.startsWith('-') && safeRelative(token)) {
        const abs = path.resolve(root, token);
        if (existsFile(abs) && realInside(root, abs)) commandFiles.add(normalizeRel(token));
      }
    }
  }
  for (const req of policy.commands.required) {
    if (!(req in commands)) errors.push(`commands 缺少必需命令：${req}`);
  }

  const contractPaths = new Set<string>();
  const contracts = Array.isArray(obj.contracts) ? obj.contracts as Array<Record<string, unknown>> : [];
  for (const contract of contracts) {
    const rel = typeof contract.path === 'string' ? contract.path : '';
    const norm = checkExistingFile(root, rel, 'contracts.path', errors);
    if (!norm) continue;
    if (contractPaths.has(norm)) errors.push(`契约路径重复声明：${norm}`);
    contractPaths.add(norm);
    const type = String(contract.type ?? '');
    if ((type === 'json-schema' || type === 'json' || norm.endsWith('.json')) && existsFile(path.resolve(root, rel))) {
      try { JSON.parse(fs.readFileSync(path.resolve(root, rel), 'utf8')); }
      catch { errors.push(`契约 JSON 无法解析：${rel}`); }
    }
  }

  const capabilities = Array.isArray(obj.capabilities) ? obj.capabilities as Array<Record<string, unknown>> : [];
  const declared = new Map<string, Capability>();
  for (const cap of capabilities) {
    const capId = String(cap.id ?? '');
    if (declared.has(capId)) { errors.push(`capability id 重复：${capId}`); continue; }
    declared.set(capId, {
      id: capId,
      version: String(cap.version ?? ''),
      deliveryMode: String(cap.deliveryMode ?? ''),
      contractVersion: String(cap.contractVersion ?? ''),
    });
  }

  const aiInstructions = Array.isArray(obj.aiInstructions) ? obj.aiInstructions as Array<Record<string, unknown>> : [];
  const aiFiles = new Set<string>();
  const aiDirs = new Set<string>();
  for (const item of aiInstructions) {
    const rel = typeof item.path === 'string' ? item.path : '';
    const norm = checkExistingFile(root, rel, 'aiInstructions.path', errors);
    if (norm) { aiFiles.add(norm); aiDirs.add(norm.includes('/') ? norm.slice(0, norm.indexOf('/')) : norm); }
  }

  let contextFiles = new Set<string>();
  const contextDirs = new Set<string>();
  if (typeof obj.projectContext === 'string') {
    const ctxRel = obj.projectContext;
    const norm = checkExistingFile(root, ctxRel, 'projectContext', errors);
    if (norm) {
      contextFiles.add(norm);
      if (norm.includes('/')) contextDirs.add(norm.slice(0, norm.indexOf('/')));
      const read = readProjectContext(root, ctxRel);
      if (!read.validation.ok) {
        for (const message of read.validation.errors) errors.push(`项目上下文：${message}`);
      } else {
        const value = read.value as Record<string, unknown>;
        if (value.projectId !== id) errors.push(`项目上下文 projectId 与产品声明不一致：${String(value.projectId)} ≠ ${id}`);
        if (value.schema !== (policy.contextSchema || PROJECT_CONTEXT_SCHEMA_ID)) errors.push(`项目上下文 schema 必须为 ${policy.contextSchema}`);
        if (contextSchema) {
          // context.ts 已按同源 schema 校验；此处仅保留显式 schema 注入入口，避免两套规则。
        }
        notes.push(`项目上下文条目=${read.validation.entries} 验收=${read.validation.acceptance} 证据=${read.validation.evidence}`);
      }
    }
  }

  const modules = Array.isArray(obj.modules) ? obj.modules as unknown as ModuleDecl[] : [];
  const moduleIds = new Set<string>();
  for (const mod of modules) {
    if (moduleIds.has(mod.id)) errors.push(`模块 id 重复：${mod.id}`);
    moduleIds.add(mod.id);
  }
  const moduleDeps = new Map<string, string[]>();
  for (const mod of modules) {
    if (mod.entrypoint !== undefined) checkExistingFile(root, mod.entrypoint, `modules.${mod.id}.entrypoint`, errors);
    for (const exp of mod.publicExports ?? []) checkExistingFile(root, exp, `modules.${mod.id}.publicExports`, errors);
    for (const contract of mod.contracts ?? []) {
      if (!contractPaths.has(contract)) errors.push(`模块 ${mod.id} 引用未声明契约：${contract}`);
    }
    const deps = mod.dependsOn ?? [];
    moduleDeps.set(mod.id, deps);
    for (const dep of deps) {
      if (dep === mod.id) errors.push(`模块不得依赖自身：${mod.id}`);
      else if (!moduleIds.has(dep)) errors.push(`模块 ${mod.id} 依赖未声明模块：${dep}`);
    }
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
  for (const mod of moduleIds) visit(mod);

  const envNames = new Set<string>();
  const env = Array.isArray(obj.environment) ? obj.environment as Array<Record<string, unknown>> : [];
  for (const item of env) {
    const name = String(item.name ?? '');
    if (envNames.has(name)) errors.push(`环境变量声明重复：${name}`);
    envNames.add(name);
  }

  const deploymentProfiles = Array.isArray(obj.deploymentProfiles) ? obj.deploymentProfiles as Array<Record<string, unknown>> : [];
  const profileIds = new Set<string>();
  for (const profile of deploymentProfiles) {
    const pid = String(profile.id ?? '');
    if (profileIds.has(pid)) errors.push(`deploymentProfiles id 重复：${pid}`);
    profileIds.add(pid);
    const runtime = String(profile.runtime ?? '');
    if (!runtimes.has(runtime)) errors.push(`deploymentProfile ${pid} 引用未声明 runtime：${runtime}`);
    if (profile.build !== undefined) validateArgv(`deploymentProfiles.${pid}.build`, profile.build, policy, errors);
    if (profile.start !== undefined) validateArgv(`deploymentProfiles.${pid}.start`, profile.start, policy, errors);
    if (Array.isArray(profile.outputs)) {
      for (const out of profile.outputs) {
        if (!safeRelative(out)) errors.push(`deploymentProfile ${pid} outputs 路径不安全：${String(out)}`);
        else if (!within(root, path.resolve(root, out))) errors.push(`deploymentProfile ${pid} outputs 越出项目根：${out}`);
      }
    }
  }

  let sides: string[];
  if (Array.isArray(obj.consumerSides) && obj.consumerSides.length > 0) {
    sides = (obj.consumerSides as unknown[]).map(String);
  } else {
    const front = runtimes.has('browser') || runtimes.has('static');
    const back = runtimes.has('node') || runtimes.has('cloudflare-workers') || runtimes.has('deno') || runtimes.has('bun');
    sides = [...(front ? ['frontend'] : []), ...(back ? ['backend'] : [])];
  }
  notes.push(`消费侧=${sides.join('+') || '未声明'}`);

  const mappedRoots = new Set<string>([...sourceRoots, ...generated, ...runtimeData, ...tests, ...aiDirs, ...contextDirs]);
  for (const item of tests) mappedRoots.add(item);
  for (const contract of contractPaths) mappedRoots.add(contract.includes('/') ? contract.slice(0, contract.indexOf('/')) : contract);
  const mappedFiles = new Set<string>([...contractPaths, ...commandFiles, ...aiFiles, ...contextFiles, ...tests]);
  for (const target of runtimeTargets) if (typeof target.entrypoint === 'string' && safeRelative(target.entrypoint)) mappedFiles.add(normalizeRel(target.entrypoint));
  for (const mod of modules) {
    if (mod.entrypoint) mappedFiles.add(normalizeRel(mod.entrypoint));
    for (const exp of mod.publicExports ?? []) mappedFiles.add(normalizeRel(exp));
  }

  return {
    manifestSchema: 'kaiwu.product/2',
    id,
    sides,
    declared,
    sourceRoots,
    generated,
    runtimeData,
    tests,
    allowedNonTs,
    mappedRoots: [...mappedRoots],
    mappedFiles,
  };
}

