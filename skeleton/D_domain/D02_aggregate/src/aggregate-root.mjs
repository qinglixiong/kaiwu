/**
 * D02 聚合层 · 聚合根基类（纯，零 IO / 零外部依赖）
 *
 * 行业依据：Fowler《DDD_Aggregate》(2015)——聚合是一致性边界，外部只能通过聚合根引用内部对象；
 * Evan/Vernon——每条命令结束聚合必须满足全部不变量；领域事件作为「已发生事实」由聚合产出。
 * 契约锚：consistency.md（业务行与事件同事务，事件经 Outbox 投递；本类只缓存待发事件，不写库不发消息）。
 *
 * 边界：
 *  - 不变量由子类在 invariants() 声明（D06 规则数组），构造完成与每次业务动作结束时调用 assertInvariants()；
 *  - 事件只进内存缓冲：raise(event) 记录，由应用层在保存事务内经端口落 Outbox（禁止在聚合内直接发消息）；
 *  - 事件里的时间/操作者等外部事实由调用方通过端口取好后传入，内核不取当前时间、不生成随机数。
 */
import { Entity } from '../../D03_entity/src/entity.mjs';
import { deepFreeze } from '../../D04_value_object/src/value-object.mjs';
import { InvariantViolation, collectViolations } from '../../D06_invariant/src/invariant.mjs';

export class AggregateRoot extends Entity {
  #events = [];

  constructor(options = {}) {
    super(options);
    this.#events = [];
  }

  /** 子类覆写：返回本聚合永远不能破的 D06 不变量数组（默认无）。 */
  invariants() {
    return [];
  }

  /** 当前全部不变量体检：满足返回 this；违规抛 InvariantViolation（多条合并在 details.violations）。 */
  assertInvariants() {
    const violations = collectViolations(this, this.invariants());
    if (violations.length === 1) throw violations[0];
    if (violations.length > 1) {
      const first = violations[0];
      throw new InvariantViolation(first.code, violations.map((v) => v.message).join('；'), { violations });
    }
    return this;
  }

  /** 记录一条领域事件（已发生的事实）；事件必须是带非空 type 的对象，录入时拷贝并深冻结（嵌套载荷也不可变）。 */
  raise(event) {
    if (event === null || typeof event !== 'object' || Array.isArray(event)) {
      throw new TypeError('领域事件必须是对象');
    }
    if (typeof event.type !== 'string' || !event.type.trim()) {
      throw new InvariantViolation('EVENT_TYPE_INVALID', '领域事件必须有非空 type');
    }
    this.#events.push(deepFreeze({ ...event }));
    return this;
  }

  /** 查看待发事件（副本，不改缓冲）。 */
  pendingEvents() {
    return [...this.#events];
  }

  hasPendingEvents() {
    return this.#events.length > 0;
  }

  /** 取走全部待发事件并清空缓冲（保存成功后由应用层/Outbox 中继调用）。 */
  pullEvents() {
    const out = this.#events;
    this.#events = [];
    return out;
  }

  /** 丢弃待发事件（如保存失败回滚）。 */
  clearEvents() {
    this.#events = [];
    return this;
  }
}

/** 对象是否为聚合根（用于仓储边界：只允许保存聚合根，不直接保存内部实体）。 */
export function isAggregateRoot(value) {
  return value instanceof AggregateRoot;
}

/** 边界断言：非聚合根不能进仓储保存。 */
export function assertAggregateRoot(value, subject = '对象') {
  if (!(value instanceof AggregateRoot)) {
    throw new InvariantViolation('NOT_AGGREGATE_ROOT', `${subject}不是聚合根，不能单独作为一致性边界持久化`);
  }
  return value;
}