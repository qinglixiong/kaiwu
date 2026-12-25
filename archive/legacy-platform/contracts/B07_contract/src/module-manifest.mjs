/**
 * B07 契约层 · 编译期模块清单（S31，纯函数，不做运行期热加载）。
 * 模块清单是 JSON 形状声明：依赖/资源/菜单/权限点/订阅/连接器/迁移；启动或构建时校验 DAG、循环依赖与冲突。
 */
export class ModuleGraphError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'ModuleGraphError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

const MODULE_NAME_RE = /^[a-z][a-z0-9-]*$/;

function stringList(value, label) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((x) => typeof x !== 'string' || !x.trim())) {
    throw new ModuleGraphError('MANIFEST_FIELD_INVALID', `${label} 必须是字符串数组`);
  }
  return [...new Set(value.map((x) => x.trim()))];
}

function contractNameOf(resource) {
  if (typeof resource === 'string' && resource.trim()) return resource.trim();
  if (resource && typeof resource === 'object' && typeof resource.name === 'string' && resource.name.trim()) return resource.name.trim();
  throw new ModuleGraphError('MANIFEST_RESOURCE_INVALID', 'resources 每项必须是契约或资源名字符串');
}

/** 声明模块清单（不可含函数，保证可 JSON 序列化、运行期不热加载）。 */
export function defineModuleManifest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ModuleGraphError('MANIFEST_INVALID', '模块清单必须是对象');
  const name = String(input.name ?? '').trim();
  if (!MODULE_NAME_RE.test(name)) throw new ModuleGraphError('MANIFEST_NAME_INVALID', `模块名须小写 kebab-case：${name || '空'}`);
  const resources = (input.resources ?? []).map((r) => ({ name: contractNameOf(r), contract: typeof r === 'object' ? r : null }));
  const resourceNames = resources.map((r) => r.name);
  if (new Set(resourceNames).size !== resourceNames.length) throw new ModuleGraphError('MANIFEST_RESOURCE_DUPLICATE', `模块 ${name} 内资源重复`);
  const menus = (input.menus ?? []).map((m, i) => {
    if (typeof m === 'string') return { id: m, title: m };
    if (!m || typeof m !== 'object' || typeof m.id !== 'string' || !m.id.trim()) throw new ModuleGraphError('MANIFEST_MENU_INVALID', `menus[${i}] 需要 id`);
    return { ...m };
  });
  const manifest = {
    name,
    title: typeof input.title === 'string' && input.title.trim() ? input.title.trim() : name,
    version: typeof input.version === 'string' && input.version.trim() ? input.version.trim() : '1.0.0',
    dependsOn: stringList(input.dependsOn, 'dependsOn'),
    resources: Object.freeze(resources.map((r) => r.name)),
    contracts: Object.freeze(resources.map((r) => r.contract).filter(Boolean)),
    menus: Object.freeze(menus),
    permissions: Object.freeze(stringList(input.permissions, 'permissions')),
    subscriptions: Object.freeze(stringList(input.subscriptions, 'subscriptions')),
    connectors: Object.freeze(stringList(input.connectors, 'connectors')),
    migrations: Object.freeze((input.migrations ?? []).map((m, i) => {
      if (typeof m === 'string') return { id: m, title: m };
      if (!m || typeof m !== 'object' || typeof m.id !== 'string') throw new ModuleGraphError('MANIFEST_MIGRATION_INVALID', `migrations[${i}] 需要 id`);
      return { ...m };
    })),
    featureFlags: Object.freeze(stringList(input.featureFlags, 'featureFlags')),
  };
  try { JSON.stringify(manifest); } catch (e) { throw new ModuleGraphError('MANIFEST_NOT_SERIALIZABLE', `模块清单必须可序列化为 JSON：${e.message}`); }
  return Object.freeze(manifest);
}

/** 校验模块图并拓扑排序；无环返回 { ok:true, order }，有错返回 { ok:false, errors, order:[] }。 */
export function validateModuleGraph(modules) {
  if (!Array.isArray(modules)) throw new ModuleGraphError('MODULES_INVALID', 'modules 必须是数组');
  const errors = [];
  const byName = new Map();
  for (const m of modules) {
    const manifest = m?.name && Array.isArray(m.dependsOn) ? m : defineModuleManifest(m);
    if (byName.has(manifest.name)) { errors.push({ code: 'MODULE_DUPLICATE', module: manifest.name, message: `模块重复：${manifest.name}` }); continue; }
    byName.set(manifest.name, manifest);
  }
  for (const m of byName.values()) {
    for (const dep of m.dependsOn) {
      if (dep === m.name) errors.push({ code: 'MODULE_SELF_DEPENDENCY', module: m.name, message: `模块 ${m.name} 不能依赖自身` });
      else if (!byName.has(dep)) errors.push({ code: 'MODULE_DEP_MISSING', module: m.name, message: `模块 ${m.name} 依赖不存在的模块 ${dep}` });
    }
    for (const r of m.resources) {
      for (const other of byName.values()) {
        if (other.name !== m.name && other.resources.includes(r)) errors.push({ code: 'MODULE_RESOURCE_CONFLICT', module: m.name, message: `资源 ${r} 同时被 ${m.name} 与 ${other.name} 声明` });
      }
    }
  }
  const resourceOwner = new Map();
  for (const m of byName.values()) for (const r of m.resources) {
    if (!resourceOwner.has(r)) resourceOwner.set(r, m.name);
  }
  for (const m of byName.values()) for (const p of m.permissions) {
    if (!/^[a-z][a-z0-9_-]*:[a-zA-Z0-9:_-]+$/.test(p)) errors.push({ code: 'MODULE_PERMISSION_INVALID', module: m.name, message: `权限点格式非法：${p}` });
  }
  // DFS 三色找环
  const color = new Map(); const stack = []; const order = []; const cycles = new Set();
  function visit(name) {
    const c = color.get(name) ?? 0;
    if (c === 1) {
      const i = stack.indexOf(name);
      const cyc = [...stack.slice(i), name].join(' -> ');
      cycles.add(cyc);
      return;
    }
    if (c === 2) return;
    color.set(name, 1); stack.push(name);
    for (const dep of byName.get(name).dependsOn) if (byName.has(dep)) visit(dep);
    stack.pop(); color.set(name, 2); order.push(name);
  }
  for (const name of byName.keys()) visit(name);
  for (const cyc of cycles) errors.push({ code: 'MODULE_CYCLE', message: `模块循环依赖：${cyc}` });
  return { ok: errors.length === 0, errors, order: errors.length ? [] : order };
}

/** 编译期组合模块；有错抛 ModuleGraphError（含 code=MODULE_CYCLE 等）。 */
export function composeModules(modules) {
  const result = validateModuleGraph(modules);
  if (!result.ok) {
    const first = result.errors[0];
    throw new ModuleGraphError(first.code, result.errors.map((e) => e.message).join('；'), result.errors);
  }
  const byName = new Map(modules.map((m) => { const x = m?.dependsOn ? m : defineModuleManifest(m); return [x.name, x]; }));
  const ordered = result.order.map((n) => byName.get(n));
  const collect = (key) => [...new Set(ordered.flatMap((m) => m[key]))];
  const contracts = ordered.flatMap((m) => m.contracts ?? []);
  return Object.freeze({
    order: Object.freeze(result.order),
    modules: Object.freeze(ordered),
    resources: Object.freeze(collect('resources')),
    contracts: Object.freeze(contracts),
    menus: Object.freeze(ordered.flatMap((m) => m.menus)),
    permissions: Object.freeze(collect('permissions')),
    subscriptions: Object.freeze(collect('subscriptions')),
    connectors: Object.freeze(collect('connectors')),
    migrations: Object.freeze(ordered.flatMap((m) => m.migrations)),
    featureFlags: Object.freeze(collect('featureFlags')),
  });
}

/** 稳定摘要（FNV-1a 64 位近似，用于模块清单巡检/缓存键，不用于安全签名）。 */
export function moduleManifestDigest(manifest) {
  const text = JSON.stringify(manifest);
  let h1 = 0x811c9dc5; let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ text.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  return `m-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}
