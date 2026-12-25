/**
 * D06 不变量与规则层 · 守卫原语（纯，零 IO / 零外部依赖）
 *
 * 行业依据：Vernon《Implementing DDD》「始终合法（Always-Valid）」——对象任何时刻都不允许处于
 * 违反业务规则的状态；校验失败抛出具名规则错误，不靠调用方「记得检查」。
 * 契约锚：governance/archive/legacy-15-83/分层标准.md §三（D06：永远不能破的业务规则）。
 *
 * 用法：
 *   const BALANCE_NON_NEGATIVE = invariant('BALANCE_NEGATIVE', '余额不得为负', (a) => a.balance >= 0);
 *   BALANCE_NON_NEGATIVE.assert(account);           // 违规抛 InvariantViolation
 *   collectViolations(account, [ruleA, ruleB]);     // 一次收集全部违规，供聚合自检
 */

/** 不变量违规：带稳定错误码与可选明细，便于接口层映射 4xx 与测试断言。 */
export class InvariantViolation extends Error {
  declare code: string;
  declare details?: unknown;
  constructor(code: string, message?: string, details?: unknown) {
    super(message || code);
    this.name = 'InvariantViolation';
    this.code = code || 'INVARIANT_VIOLATION';
    if (details !== undefined) this.details = details;
  }
}

export interface InvariantRule {
  code: string;
  message: string;
  check: (subject: unknown) => unknown;
  /** 返回 InvariantViolation 或 null（不抛）。 */
  validate(subject: unknown): InvariantViolation | null;
  /** 满足静默返回 subject；违规抛 InvariantViolation。 */
  assert<T>(subject: T): T;
  isSatisfiedBy(subject: unknown): boolean;
}

function assertRuleShape(rule: unknown): void {
  if (!rule || typeof rule !== 'object') throw new TypeError('不变量必须是对象 { code, message, check }');
  const shape = rule as { code?: unknown; check?: unknown };
  if (typeof shape.code !== 'string' || !shape.code) throw new TypeError('不变量缺少 code');
  if (typeof shape.check !== 'function') throw new TypeError(`不变量 ${shape.code} 缺少 check 函数`);
}

/**
 * 一条业务不变量：code 稳定唯一、message 人话、check(subject) 返回真值=满足 / 假值=违规。
 * check 若抛错，统一转成 InvariantViolation（保留原始错误为 cause），保证失败关闭。
 */
export function invariant<T>(code: string, message: string, check: (subject: T) => unknown): InvariantRule {
  assertRuleShape({ code, message, check });
  const rule: InvariantRule = {
    code,
    message: message || code,
    check: (subject: unknown) => check(subject as T),
    validate(subject: unknown) {
      try {
        return this.check(subject) ? null : new InvariantViolation(this.code, this.message);
      } catch (error) {
        if (error instanceof InvariantViolation) return error;
        return new InvariantViolation(this.code, this.message, { cause: error instanceof Error ? error.message : String(error) });
      }
    },
    assert<T>(subject: T): T {
      const violation = this.validate(subject);
      if (violation) throw violation;
      return subject;
    },
    isSatisfiedBy(subject: unknown) {
      return this.validate(subject) === null;
    },
  };
  return Object.freeze(rule);
}

/** 守卫式断言：条件不成立立即抛 InvariantViolation（写法最短，规则名必须显式给）。 */
export function ensure(condition: unknown, code: string, message?: string, details?: unknown): true {
  if (!condition) throw new InvariantViolation(code, message, details);
  return true;
}

/** 一次收集全部违规（不中途抛出），供聚合在提交前做完整体检。 */
export function collectViolations(subject: unknown, rules: readonly InvariantRule[] = []): InvariantViolation[] {
  const violations: InvariantViolation[] = [];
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
export function assertAll<T>(subject: T, rules: readonly InvariantRule[] = []): T {
  const violations = collectViolations(subject, rules);
  if (violations.length === 1) throw violations[0];
  if (violations.length > 1) {
    const first = violations[0]!;
    throw new InvariantViolation(first.code, violations.map((v) => v.message).join('；'), { violations });
  }
  return subject;
}

/** 组合多条不变量为一条（如「订单可提交」= 若干细则全部满足）；违规聚合为一条规则错误。 */
export function allOf(code: string, message: string, rules: readonly InvariantRule[]): InvariantRule {
  return invariant(code, message, (subject: unknown) => collectViolations(subject, rules).length === 0);
}

/** 任一满足即可（如「联系方式」= 邮箱或手机至少一个）。 */
export function anyOf(code: string, message: string, rules: readonly InvariantRule[]): InvariantRule {
  const list = [...rules];
  return invariant(code, message, (subject: unknown) => list.some((rule) => {
    assertRuleShape(rule);
    return Boolean(rule.check(subject));
  }));
}
