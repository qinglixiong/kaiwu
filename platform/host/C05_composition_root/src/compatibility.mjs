/**
 * C05 装配根 · 适配器 × 部署形态兼容性检查（纯接线判定，不写业务规则）
 *
 * 行业对标：适配器声明 requires（运行时必须具备的能力令牌 / 引擎），部署形态画像声明
 * provides（宿主保证提供的能力）与 forbiddenEngines（无法承载的引擎）。兼容当且仅当：
 *  - requires 全部 ⊆ provides；
 *  - 声明引擎不在 forbiddenEngines 内。
 *
 * 适配器描述符两种等价写法：
 *  - 工厂函数本身：{ factory: fn, requires: [], default: false }；
 *  - 描述符对象：{ factory: fn, requires: ['sqlite'], default: true }。
 *
 * 另有实例级兼容（capabilitiesOf / instanceCompatible）与跨端口组合规则（checkCombination），
 * 字段键与部署特性矩阵 provides 同名；未核实能力一律 'unknown'，不猜。
 */
import { CompositionError } from './errors.mjs';
import { topologyFor, resolveAssemblyTopology, TOPOLOGY_KINDS } from './deployment.mjs';

/** 矩阵口径能力键（与 deployment.mjs 各画像 capabilities 对齐）。 */
export const CAPABILITY_KEYS = Object.freeze([
  'processModel',
  'persistentFs',
  'outboundHttp',
  'outboundTcp',
  'websocket',
  'cronTrigger',
  'npmDeps',
  'browser',
  'platformApi',
  'nodeSqlite',
]);

/**
 * 归一化适配器描述符。
 * @param {Function|{factory: Function, requires?: string[], default?: boolean}} descriptor
 * @returns {{ factory: Function, requires: string[], default: boolean }}
 */
export function normalizeAdapter(descriptor) {
  if (typeof descriptor === 'function') {
    return { factory: descriptor, requires: [], default: false };
  }
  if (descriptor && typeof descriptor === 'object') {
    const factory = descriptor.factory ?? descriptor.adapter;
    if (typeof factory !== 'function') {
      throw new CompositionError('ADAPTER_INVALID', '适配器描述符必须提供工厂函数 factory');
    }
    return {
      factory,
      requires: Array.isArray(descriptor.requires) ? [...descriptor.requires] : [],
      default: descriptor.default === true,
    };
  }
  throw new CompositionError('ADAPTER_INVALID', '适配器必须是工厂函数或 { factory, requires?, default? } 描述符');
}

/**
 * 单个适配器是否与形态画像兼容。
 * @param {object} profile 部署形态画像（deployment.mjs）
 * @param {{requires?: string[], engine?: string}} [adapter]
 * @returns {{ ok: boolean, missing?: string[], forbidden?: string }}
 */
export function isCompatible(profile, { requires = [], engine } = {}) {
  const provided = new Set(profile.provides ?? []);
  const missing = requires.filter((r) => !provided.has(r));
  if (missing.length) return { ok: false, missing };
  if (engine && (profile.forbiddenEngines ?? []).includes(engine)) {
    return { ok: false, forbidden: engine };
  }
  return { ok: true };
}

/**
 * 组内全部兼容适配器（variant → 归一化描述符）。
 * @param {object} profile
 * @param {Record<string, Function|object>} group 适配器组（如 adapters.stores）
 */
export function eligibleVariants(profile, group) {
  const eligible = {};
  for (const [variant, descriptor] of Object.entries(group ?? {})) {
    const normalized = normalizeAdapter(descriptor);
    if (isCompatible(profile, { requires: normalized.requires }).ok) eligible[variant] = normalized;
  }
  return eligible;
}

/**
 * 选用一个兼容适配器：显式点名先校验兼容性；缺省在兼容集合内取 default 标记件，否则取首个。
 * @param {object} profile
 * @param {Record<string, Function|object>} group 适配器组
 * @param {string|null|undefined} explicit 配置显式点名（null/undefined/'none' 表示缺省）
 * @param {{capability?: string}} [meta] 用于报错定位的能力名
 * @returns {{ variant: string, descriptor: { factory: Function, requires: string[], default: boolean } }}
 */
export function selectVariant(profile, group, explicit, { capability = 'adapter' } = {}) {
  if (explicit !== undefined && explicit !== null && explicit !== 'none') {
    const descriptor = group?.[explicit];
    if (descriptor === undefined) {
      throw new CompositionError('ADAPTER_MISSING', `缺少适配器：${capability}/${String(explicit)}`, { capability, variant: explicit });
    }
    const normalized = normalizeAdapter(descriptor);
    const check = isCompatible(profile, { requires: normalized.requires });
    if (!check.ok) {
      throw new CompositionError('ADAPTER_INCOMPATIBLE', `适配器 ${capability}/${String(explicit)} 不满足形态 ${profile.kind} 的运行时能力`, {
        capability,
        variant: explicit,
        ...check,
      });
    }
    return { variant: explicit, descriptor: normalized };
  }
  const eligible = eligibleVariants(profile, group);
  const entries = Object.entries(eligible);
  if (!entries.length) {
    throw new CompositionError('ADAPTER_INCOMPATIBLE', `形态 ${profile.kind} 下没有兼容的 ${capability} 适配器`, { capability });
  }
  const defaultEntry = entries.find(([, d]) => d.default);
  const [variant, descriptor] = defaultEntry ?? entries[0];
  return { variant, descriptor };
}

/* ---------------- 实例级兼容：能力视图 × 适配器 requires ---------------- */

/**
 * 画像能力视图：provides 令牌归一为矩阵口径能力对象；未声明/未核实项为 'unknown'。
 * @param {object} profile 部署形态画像
 * @returns {Record<string, boolean|string>}
 */
export function capabilitiesOf(profile) {
  const caps = profile?.capabilities ?? {};
  const view = {};
  for (const key of CAPABILITY_KEYS) {
    view[key] = caps[key] === undefined ? 'unknown' : caps[key];
  }
  return view;
}

function evaluate(requireValue, capability) {
  if (capability === 'unknown') return 'unknown';
  if (requireValue === true) return capability === false ? 'missing' : 'ok';
  return capability === requireValue ? 'ok' : 'missing';
}

/**
 * 实例级兼容判定：instance.requires ⊆ 宿主能力。
 * @param {object} profile 部署形态画像
 * @param {{requires?: Record<string, boolean|string>}} instance 适配器实例
 * @returns {{verdict: 'compatible'|'incompatible'|'unknown', requires: object, capabilities: object, missing: string[], unknowns: string[]}}
 */
export function instanceCompatible(profile, instance = {}) {
  const caps = capabilitiesOf(profile);
  const requires = instance.requires ?? {};
  const missing = [];
  const unknowns = [];
  for (const [key, want] of Object.entries(requires)) {
    if (want === undefined || want === null || want === false) continue;
    const outcome = evaluate(want, caps[key] ?? 'unknown');
    if (outcome === 'missing') missing.push(key);
    else if (outcome === 'unknown') unknowns.push(key);
  }
  const verdict = missing.length ? 'incompatible' : unknowns.length ? 'unknown' : 'compatible';
  return { verdict, requires, capabilities: caps, missing, unknowns };
}

/* ---------------- 跨端口组合规则 ---------------- */

function resolveTopology(topology) {
  if (!topology) throw new CompositionError('TOPOLOGY_UNKNOWN', '组合规则校验缺少拓扑');
  if (typeof topology === 'string') {
    return TOPOLOGY_KINDS.includes(topology) ? topologyFor(topology) : resolveAssemblyTopology(topology);
  }
  return topology;
}

const tagged = (inst, tag) => (inst.tags ?? []).includes(tag);
const browserSide = (inst) => inst.requires?.browser === true || tagged(inst, 'browser-local');

/**
 * 跨端口组合规则校验（COMBO-01 ~ COMBO-05）。
 * @param {{topology: string|object, instances?: Array<{port: string, kind?: string, tags?: string[], requires?: object}>}} input
 * @returns {{ok: boolean, violations: Array<{ruleId: string, message: string}>}}
 */
export function checkCombination({ topology, instances = [] } = {}) {
  const topo = resolveTopology(topology);
  const violations = [];
  const add = (ruleId, message) => violations.push({ ruleId, message });

  const stores = instances.filter((i) => i.port === 'store');
  const primaryStores = stores.filter((s) => s.kind === 'primary');
  const writablePrimary = primaryStores.filter((s) => tagged(s, 'writable'));
  const browserPrimary = writablePrimary.filter(browserSide);
  const serverPrimary = writablePrimary.filter((s) => !browserSide(s));

  // COMBO-01：本地口令认证 → 需可写 primary store。
  const localAuth = instances.find((i) => i.port === 'auth' && tagged(i, 'local-password'));
  if (localAuth && writablePrimary.length === 0) {
    add('COMBO-01', '本地口令认证需要可写 primary 存储');
  }

  // COMBO-02：outbox → 需具备事务或版本写（versionedWrites）能力的 primary store。
  const outbox = stores.find((s) => tagged(s, 'outbox'));
  if (outbox) {
    const transactionalPrimary = primaryStores.find((s) => tagged(s, 'transaction') || tagged(s, 'versionedWrites'));
    if (!transactionalPrimary) add('COMBO-02', 'outbox 需要具备事务或版本写（versionedWrites）能力的 primary 存储');
  }

  if (topo.hasServer) {
    // COMBO-03：浏览器侧存储在服务端拓扑不得单独充当 primary，须另配服务端可写 primary。
    if (browserPrimary.length > 0 && serverPrimary.length === 0) {
      add('COMBO-03', '服务端拓扑下浏览器侧存储不得单独充当 primary，须另配服务端可写 primary');
    }
    // COMBO-05：服务端拓扑至少一个服务端可写 primary。
    if (serverPrimary.length === 0) {
      add('COMBO-05', '服务端拓扑至少需要一个服务端（非浏览器）可写 primary 存储');
    }
  } else if (browserPrimary.length === 0) {
    // COMBO-04：client-only 拓扑至少一个浏览器本地可写 primary。
    add('COMBO-04', 'client-only 拓扑至少需要一个浏览器本地可写 primary 存储');
  }

  return { ok: violations.length === 0, violations };
}
