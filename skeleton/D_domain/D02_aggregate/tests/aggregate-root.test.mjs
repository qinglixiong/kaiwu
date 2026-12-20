/** D02 聚合根基类纯单测（node --test 直接跑，无 node 内置依赖）。 */
import { AggregateRoot, assertAggregateRoot, isAggregateRoot } from '../src/aggregate-root.mjs';
import { Entity } from '../../D03_entity/src/entity.mjs';
import { InvariantViolation, invariant } from '../../D06_invariant/src/invariant.mjs';
import { assertTransition } from '../../D06_invariant/src/state-machine.mjs';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const eq = (a, b, msg) => ok(Object.is(a, b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);
const throws = (fn, type, msg) => {
  try { fn(); failures.push(`${msg}（应抛错但未抛）`); }
  catch (e) { if (type && !(e instanceof type)) failures.push(`${msg}（错误类型不符：${e?.name}）`); }
};

const TITLE_OK = invariant('TITLE_REQUIRED', '标题不能为空', (t) => typeof t.title === 'string' && t.title.trim().length > 0);
const STATUS_OK = invariant('STATUS_INVALID', '状态不合法', (t) => ['draft', 'submitted', 'closed'].includes(t.status));
const TRANSITIONS = { draft: ['submitted'], submitted: ['closed'], closed: [] };

class Ticket extends AggregateRoot {
  constructor(options) {
    super(options);
    this.title = options.title;
    this.status = options.status ?? 'draft';
    this.assertInvariants();
  }
  invariants() { return [TITLE_OK, STATUS_OK]; }
  rename(title) {
    TITLE_OK.assert({ title }); // 先校验候选值再改，聚合永远不落入非法中间态
    this.title = title;
    this.raise({ type: 'ticket.renamed', title });
    return this;
  }
  submit() {
    assertTransition(TRANSITIONS, this.status, 'submitted', '工单');
    this.status = 'submitted';
    this.assertInvariants();
    this.raise({ type: 'ticket.submitted' });
    return this;
  }
  close() {
    assertTransition(TRANSITIONS, this.status, 'closed', '工单');
    this.status = 'closed';
    this.raise({ type: 'ticket.closed' });
    return this;
  }
}

// 1) 构造即合法：违反不变量的聚合造不出来
throws(() => new Ticket({ id: 't1', title: '' }), InvariantViolation, '空标题构造应抛不变量违规');
throws(() => new Ticket({ id: 't1', title: '   ' }), InvariantViolation, '纯空白标题构造应抛不变量违规');
const t = new Ticket({ id: 't1', title: '修空调' });
ok(t instanceof AggregateRoot && t instanceof Entity, '聚合根同时是聚合根与实体');
eq(t.status, 'draft', '初始状态');
eq(t.isNew, true, '新建聚合为未落库');

// 2) 业务动作 + 事件缓冲：事件只进内存，带类型校验与冻结拷贝
t.rename('修洗衣机');
eq(t.pendingEvents().length, 1, '业务动作产生一条事件');
eq(t.pendingEvents()[0].type, 'ticket.renamed', '事件 type 正确');
eq(Object.isFrozen(t.pendingEvents()[0]), true, '缓冲中的事件已冻结');
const rich = new Ticket({ id: 't-rich', title: '富载荷' });
rich.raise({ type: 'ticket.attached', meta: { tags: ['加急'], by: { id: 'u1' } } });
const recorded = rich.pendingEvents()[0];
ok(Object.isFrozen(recorded.meta) && Object.isFrozen(recorded.meta.tags) && Object.isFrozen(recorded.meta.by), '事件嵌套载荷深冻结，外部不可篡改');
throws(() => rich.raise({ title: '没有 type' }), InvariantViolation, '无 type 事件应拒绝');
throws(() => t.raise('not-an-object'), TypeError, '非对象事件应拒绝');
const copy = t.pendingEvents();
copy.push({ type: 'fake' });
eq(t.pendingEvents().length, 1, 'pendingEvents 返回副本，外部推入不影响缓冲');
const pulled = t.pullEvents();
eq(pulled.length, 1, 'pullEvents 取走事件');
eq(t.hasPendingEvents(), false, '取走后缓冲清空');
eq(t.pendingEvents().length, 0, '清空后无残留');
t.submit();
eq(t.status, 'submitted', '合法迁移成功');
t.close();
eq(t.status, 'closed', '终态迁移成功');
let illegal = null;
try { t.submit(); } catch (e) { illegal = e; }
eq(illegal?.code, 'STATE_TRANSITION_ILLEGAL', '终态再次迁移被拒且保状态');
eq(t.status, 'closed', '非法迁移不改状态');
t.clearEvents();
eq(t.hasPendingEvents(), false, 'clearEvents 丢弃待发事件');

// 3) 多条不变量同时违规：构造时先失败于非法状态与空标题组合
let multi = null;
try { new Ticket({ id: 't2', title: '', status: 'bad' }); } catch (e) { multi = e; }
ok(multi instanceof InvariantViolation, '多规则违规抛 InvariantViolation');
eq(multi.details.violations.length, 2, '多条违规一次收集到明细');

// 4) 版本推进 + 事件与版本互不干扰
eq(t.version, 1, '新建版本 1');
t.markPersisted();
eq(t.persisted, true, '首次落库 persisted=true');
eq(t.version, 1, '新行落库版本保持 1');
t.raise({ type: 'ticket.touched' });
t.markPersisted();
eq(t.version, 2, '更新落库版本 +1');
eq(t.pendingEvents().length, 1, '保存后事件仍待应用层取走（Outbox 同事务落库）');

// 5) 聚合根边界守卫
eq(isAggregateRoot(t), true, '聚合根判真');
eq(isAggregateRoot(new Entity({ id: 'e1' })), false, '普通实体不算聚合根');
throws(() => assertAggregateRoot({ id: 'x' }), InvariantViolation, '非聚合根不能单独持久化');

if (failures.length) throw new Error(`D02 聚合根测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);