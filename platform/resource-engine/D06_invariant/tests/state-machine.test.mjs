/** D06 状态机守卫纯单测（node --test 直接跑，无 node 内置依赖）。 */
import { InvariantViolation } from '../src/invariant.mjs';
import { assertTransition, canTransition, createStateMachine, nextState } from '../src/state-machine.mjs';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const eq = (a, b, msg) => ok(Object.is(a, b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);

const T = {
  draft: ['submitted', 'cancelled'],
  submitted: ['approved', 'rejected'],
  approved: [],
  rejected: [],
  cancelled: [],
};

// 1) 纯判定：声明内允许、同状态幂等、未声明一律拒绝
eq(canTransition(T, 'draft', 'submitted'), true, '声明内的迁移允许');
eq(canTransition(T, 'draft', 'draft'), true, '同状态视为幂等允许');
eq(canTransition(T, 'draft', 'approved'), false, '跳过中间状态不允许');
eq(canTransition(T, 'ghost', 'draft'), false, '未声明状态拒绝');
eq(canTransition({}, 'a', 'b'), false, '空表拒绝');

// 2) 断言：合法返回 to，非法抛具名 InvariantViolation
eq(assertTransition(T, 'draft', 'submitted'), 'submitted', '合法迁移返回目标状态');
eq(nextState(T, 'submitted', 'approved', '审批'), 'approved', 'nextState 同义');
let caught = null;
try { assertTransition(T, 'approved', 'draft', '审批'); } catch (e) { caught = e; }
ok(caught instanceof InvariantViolation, '非法迁移抛 InvariantViolation');
eq(caught.code, 'STATE_TRANSITION_ILLEGAL', '错误码稳定');
ok(caught.message.includes('审批') && caught.message.includes('approved → draft'), '错误消息说明标签与方向');
eq(caught.details.allowed.length, 0, '终态允许列表为空');

// 3) 状态机持有器：所有迁移走同一守卫，表外改动不影响已创建实例
const machine = createStateMachine({ transitions: T, initial: 'draft', label: '订单' });
eq(machine.state, 'draft', '初始状态');
eq(machine.can('submitted'), true, '可迁往声明目标');
eq(machine.can('approved'), false, '不可跳级');
machine.transition('submitted');
eq(machine.state, 'submitted', '迁移后状态更新');
let illegal = false;
try { machine.transition('cancelled'); } catch { illegal = true; }
ok(illegal, '非法迁移抛错且不改变状态');
eq(machine.state, 'submitted', '失败后状态保持原值');
T.submitted.push('cancelled');
eq(machine.can('cancelled'), false, '外部修改原迁移表不影响已创建状态机（创建时拷贝冻结）');
machine.transition('approved');
eq(machine.is('approved'), true, 'is 判定当前状态');
eq(machine.allowed().length, 0, '终态 allowed 为空');

if (failures.length) throw new Error(`D06 状态机测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);