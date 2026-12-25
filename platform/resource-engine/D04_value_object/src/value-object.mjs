/**
 * D04 值对象层 · 通用模式（纯，零 IO / 零外部依赖）
 *
 * 行业依据：Evans《Domain-Driven Design》(2003) 值对象「无身份、不可变、按值相等」；
 * Vernon《Implementing Domain-Driven Design》(2013) 构造即合法 + 用领域原语替代裸类型。
 * 契约锚：ADR-0071 与 governance/J02_docs/TypeScript优先语言体系与目录模块边界目标标准.md（Domain Core：纯领域逻辑）；data-source.md「值比较按 SQLite 语义」。
 *
 * 两条硬规矩：
 *  1) 构造完成即不可变（深度冻结），任何「修改」都返回新实例；
 *  2) 相等只看类型 + 字段值，不看引用。
 */

/** 深度冻结：对象/数组及其嵌套字段全部不可变（循环引用安全）。 */
export function deepFreeze(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return value;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    deepFreeze(value[key], seen);
  }
  return Object.freeze(value);
}

/** 结构相等：基本值用 Object.is（NaN 等于 NaN），数组逐项，普通对象逐键。 */
export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => deepEqual(item, b[i]));
  }
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!deepEqual(a[key], b[key])) return false;
  }
  return true;
}

/**
 * 不可变值对象基类。
 * 用法：子类在 super(...) 之前完成校验（构造即合法），再把字段交给基类冻结：
 *   class Money extends ValueObject {
 *     constructor(amount, currency) { assertSafeInteger(amount); super({ amount, currency }); }
 *   }
 */
export class ValueObject {
  constructor(attributes = {}) {
    if (attributes === null || typeof attributes !== 'object' || Array.isArray(attributes)) {
      throw new TypeError('ValueObject 需要以字段对象构造');
    }
    Object.assign(this, attributes);
    deepFreeze(this);
  }

  /** 同类型且逐字段结构相等才算相等；与 null / 其它类型永远不等。 */
  equals(other) {
    if (other === null || typeof other !== 'object') return false;
    if (other.constructor !== this.constructor) return false;
    return deepEqual(this, other);
  }

  /** 稳定的值导出（供序列化/持久化/造键）。 */
  toJSON() {
    return { ...this };
  }

  toString() {
    return `${this.constructor.name}(${JSON.stringify(this.toJSON())})`;
  }
}
