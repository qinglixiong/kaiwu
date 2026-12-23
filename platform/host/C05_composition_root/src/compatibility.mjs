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
 */
import { CompositionError } from './errors.mjs';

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
