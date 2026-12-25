/** H03 特征开关：OpenFeature/LaunchDarkly 求值语义（纯函数＋可替换刷新）。 */

/** FNV-1a 32 位稳定哈希（灰度桶用，跨进程恒定）。 */
export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 稳定灰度桶：0..9999，同一 key+subject 恒定。 */
export function bucketOf(key, subjectId) {
  return fnv1a(`${key}:${subjectId ?? ''}`) % 10000;
}

function matchRule(rule, attrs) {
  const v = attrs?.[rule.attr];
  switch (rule.op) {
    case 'eq': return v === rule.value;
    case 'ne': return v !== rule.value;
    case 'in': return Array.isArray(rule.value) && rule.value.includes(v);
    case 'gt': return typeof v === 'number' && v > rule.value;
    case 'lt': return typeof v === 'number' && v < rule.value;
    default: return false;
  }
}

/**
 * 开关存储与求值。求值顺序：unknown → kill → prereq → targeting → rollout → default。
 * refresh 为 stale-while-revalidate：成功原子换值，失败保旧。
 */
export function createFlagStore(flags = {}, { onChange } = {}) {
  let current = structuredClone(flags);

  function evaluate(key, ctx = {}) {
    const f = current[key];
    if (!f) return { value: false, reason: 'unknown' };
    if (f.killSwitch) return { value: f.default ?? false, reason: 'kill' };
    if (f.prereq) {
      const p = evaluate(f.prereq, ctx);
      if (!p.value) return { value: f.default ?? false, reason: 'prereq' };
    }
    for (const r of f.rules ?? []) {
      if (matchRule(r, ctx.attrs ?? {})) return { value: r.then ?? true, reason: 'targeting' };
    }
    if (f.rollout) {
      const b = bucketOf(key, ctx.subjectId);
      if (b < f.rollout.percent * 100) return { value: f.rollout.value ?? true, reason: 'rollout' };
      return { value: f.default ?? false, reason: 'rollout-out' };
    }
    return { value: f.default ?? false, reason: 'default' };
  }

  async function refresh(fetcher) {
    try {
      const next = await fetcher();
      if (next && typeof next === 'object') {
        current = structuredClone(next);
        onChange?.(structuredClone(current));
      }
    } catch { /* 保旧值，不带病切换 */ }
    return structuredClone(current);
  }

  return { evaluate, refresh, get flags() { return structuredClone(current); } };
}
