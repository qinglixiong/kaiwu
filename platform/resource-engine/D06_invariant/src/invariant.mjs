/**
 * D06 不变量与规则层 · 守卫原语（纯，零 IO / 零外部依赖）
 *
 * 行业依据：Vernon《Implementing DDD》「始终合法（Always-Valid）」——对象任何时刻都不允许处于
 * 违反业务规则的状态；校验失败抛出具名规则错误，不靠调用方「记得检查」。
 * 契约锚：ADR-0071 与 governance/J02_docs/TypeScript优先语言体系与目录模块边界目标标准.md（Domain Core：业务不变量由领域核心维护）。
 *
 * 用法：
 *   const BALANCE_NON_NEGATIVE = invariant('BALANCE_NEGATIVE', '余额不得为负', (a) => a.balance >= 0);
 *   BALANCE_NON_NEGATIVE.assert(account);           // 违规抛 InvariantViolation
 *   collectViolations(account, [ruleA, ruleB]);     // 一次收集全部违规，供聚合自检
 */

/** 不变量违规：带稳定错误码与可选明细，便于接口层映射 4xx 与测试断言。 */
export class InvariantViolation extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'InvariantViolation';
    this.code = code || 'INVARIANT_VIOLATION';
    if (details !== undefined) this.details = details;
  }
}

function assertRuleShape(rule) {
  if (!rule || typeof rule !== 'object') throw new TypeError('不变量必须是对象 { code, message, check }');
  if (typeof rule.code !== 'string' || !rule.code) throw new TypeError('不变量缺少 code');
  if (typeof rule.check !== 'function') throw new TypeError(`不变量 ${rule.code} 缺少 check 函数`);
}

/**
 * 一条业务不变量：code 稳定唯一、message 人话、check(subject) 返回真值=满足 / 假值=违规。
 * check 若抛错，统一转成 InvariantViolation（保留原始错误为 cause），保证失败关闭。
 */
export function invariant(code, message, check) {
  assertRuleShape({ code, message, check });
  const rule = {
    code,
    message: message || code,
    check,
    /** 返回 InvariantViolation 或 null（不抛）。 */
    validate(subject) {
      try {
        return this.check(subject) ? null : new InvariantViolation(this.code, this.message);
      } catch (error) {
        if (error instanceof InvariantViolation) return error;
        return new InvariantViolation(this.code, this.message, { cause: error instanceof Error ? error.message : String(error) });
      }
    },
    /** 满足静默返回 subject；违规抛 InvariantViolation。 */
    assert(subject) {
      const violation = this.validate(subject);
      if (violation) throw violation;
      return subject;
    },
    isSatisfiedBy(subject) {
      return this.validate(subject) === null;
    },
  };
  return Object.freeze(rule);
}

/** 守卫式断言：条件不成立立即抛 InvariantViolation（写法最短，规则名必须显式给）。 */
export function ensure(condition, code, message, details) {
  if (!condition) throw new InvariantViolation(code, message, details);
  return true;
}

/** 一次收集全部违规（不中途抛出），供聚合在提交前做完整体检。 */
export function collectViolations(subject, rules = []) {
  const violations = [];
  for (const rule of rules) {
    assertRuleShape(rule);
    const violation = typeof rule.validate === 'function'
      ? rule.validate(subject)
      : invariant(rule.code, rule.message, rule.check).validate(subject);
    if (violation) violations.push(violation);
  }
  return violations;
}

/** 全部规则都必须满足：通过返回 subject；违规抛第一个 InvariantViolation（其余放 details.violations）。 */
export function assertAll(subject, rules = []) {
  const violations = collectViolations(subject, rules);
  if (violations.length === 1) throw violations[0];
  if (violations.length > 1) {
    const first = violations[0];
    throw new InvariantViolation(first.code, violations.map((v) => v.message).join('；'), { violations });
  }
  return subject;
}

/** 组合多条不变量为一条（如「订单可提交」= 若干细则全部满足）；违规聚合为一条规则错误。 */
export function allOf(code, message, rules) {
  return invariant(code, message, (subject) => collectViolations(subject, rules).length === 0);
}

/** 任一满足即可（如「联系方式」= 邮箱或手机至少一个）。 */
export function anyOf(code, message, rules) {
  const list = [...rules];
  return invariant(code, message, (subject) => list.some((rule) => {
    assertRuleShape(rule);
    return Boolean(rule.check(subject));
  }));
}
