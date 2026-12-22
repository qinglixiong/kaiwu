/** D06 不变量守卫纯单测（node --test 直接跑，无 node 内置依赖）。 */
import { InvariantViolation, allOf, anyOf, assertAll, collectViolations, ensure, invariant } from '../src/invariant.mjs';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const eq = (a, b, msg) => ok(Object.is(a, b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);

const BALANCE_OK = invariant('BALANCE_NEGATIVE', '余额不得为负', (a) => a.balance >= 0);
const LIMIT_OK = invariant('LIMIT_EXCEEDED', '单笔不得超过 10000', (a) => a.balance <= 10000);

// 1) 规则基本判定
const good = { balance: 100 };
const bad = { balance: -5 };
eq(BALANCE_OK.isSatisfiedBy(good), true, '满足规则返回 true');
eq(BALANCE_OK.isSatisfiedBy(bad), false, '违反规则返回 false');
eq(BALANCE_OK.assert(good), good, 'assert 通过原样返回主体');
let caught = null;
try { BALANCE_OK.assert(bad); } catch (e) { caught = e; }
ok(caught instanceof InvariantViolation, '违规应抛 InvariantViolation');
eq(caught.code, 'BALANCE_NEGATIVE', '违规带稳定 code');
eq(caught.message, '余额不得为负', '违规带人话 message');

// 2) check 内部抛错也要失败关闭，并保留原因
const CRASHING = invariant('CRASH', '检查函数异常', () => { throw new Error('boom'); });
const v = CRASHING.validate(good);
ok(v instanceof InvariantViolation, '检查函数抛错也要转成违规');
eq(v.details.cause, 'boom', '保留原始错误原因');
const NESTED = invariant('NESTED', '嵌套抛违规', () => { throw new InvariantViolation('INNER', '内层'); });
eq(NESTED.validate(good).code, 'INNER', '检查函数主动抛的 InvariantViolation 原样保留');

// 3) ensure 守卫
ensure(true, 'NEVER', '不该抛');
let ensured = null;
try { ensure(false, 'EMPTY_ID', 'ID 不能为空', { field: 'id' }); } catch (e) { ensured = e; }
ok(ensured instanceof InvariantViolation, 'ensure 条件不成立应抛错');
eq(ensured.code, 'EMPTY_ID', 'ensure 错误码');
eq(ensured.details.field, 'id', 'ensure 明细透传');

// 4) 批量收集与 assertAll
const violations = collectViolations({ balance: 20000 }, [BALANCE_OK, LIMIT_OK]);
eq(violations.length, 1, '只收集到违反的那一条');
eq(violations[0].code, 'LIMIT_EXCEEDED', '收集到的违规码正确');
const multi = collectViolations({ balance: -1 }, [
  BALANCE_OK,
  invariant('TOO_LOW', '不得低于 -0.01', (a) => a.balance >= 0),
]);
eq(multi.length, 2, '一次收集全部违规不中途停');
eq(assertAll(good, [BALANCE_OK, LIMIT_OK]), good, 'assertAll 全满足返回主体');
let multiErr = null;
try { assertAll(bad, [BALANCE_OK, LIMIT_OK]); } catch (e) { multiErr = e; }
eq(multiErr.code, 'BALANCE_NEGATIVE', '单条违规抛该违规');
let combined = null;
try {
  assertAll({ balance: -1 }, [BALANCE_OK, invariant('TOO_LOW', '不得低于 -1', (a) => a.balance >= 0)]);
} catch (e) { combined = e; }
ok(combined instanceof InvariantViolation, '多条违规合并抛一条');
eq(combined.details.violations.length, 2, '合并错误里保留全部违规明细');

// 5) 组合规则：allOf / anyOf
const CONTACT = anyOf('CONTACT_MISSING', '邮箱或手机至少填一个', [
  invariant('HAS_EMAIL', '有邮箱', (u) => Boolean(u.email)),
  invariant('HAS_PHONE', '有手机', (u) => Boolean(u.phone)),
]);
eq(CONTACT.isSatisfiedBy({ email: 'a@b.c' }), true, 'anyOf 任一满足即可');
eq(CONTACT.isSatisfiedBy({ phone: '13800000000' }), true, 'anyOf 第二个满足也可');
eq(CONTACT.isSatisfiedBy({}), false, 'anyOf 全不满足即违规');
const BOTH = allOf('INVALID', '同时满足余额上下限', [BALANCE_OK, LIMIT_OK]);
eq(BOTH.isSatisfiedBy(good), true, 'allOf 全满足');
eq(BOTH.isSatisfiedBy({ balance: 20000 }), false, 'allOf 任一不满足即违规');

// 6) 形状非法直接拒绝
let shapeErr = false;
try { invariant('', 'x', () => true); } catch { shapeErr = true; }
ok(shapeErr, '缺 code 应抛 TypeError');
let checkErr = false;
try { invariant('X', 'x', null); } catch { checkErr = true; }
ok(checkErr, '缺 check 函数应抛 TypeError');

if (failures.length) throw new Error(`D06 不变量测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);