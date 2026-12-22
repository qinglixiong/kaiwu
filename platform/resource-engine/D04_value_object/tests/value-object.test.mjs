/**
 * D04 值对象纯单测（不启数据库、不依赖 node 内置模块，node --test 直接跑）。
 * 断言失败即抛错，进程非零退出 → node --test 判红。
 */
import { ValueObject, deepEqual, deepFreeze } from '../src/value-object.mjs';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const eq = (a, b, msg) => ok(Object.is(a, b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);

class Money extends ValueObject {
  constructor(amount, currency = 'CNY') {
    if (!Number.isInteger(amount) || amount < 0) throw new Error('金额必须是非负整数分');
    super({ amount, currency });
  }
}

class Point extends ValueObject {
  constructor(x, y, tag = { label: 'origin', nested: [1, 2] }) {
    super({ x, y, tag });
  }
}

// 1) 不可变：构造即深度冻结
const m = new Money(1200, 'CNY');
ok(Object.isFrozen(m), '值对象应被冻结');
const p = new Point(1, 2);
ok(Object.isFrozen(p.tag), '嵌套对象应被冻结');
ok(Object.isFrozen(p.tag.nested), '嵌套数组应被冻结');
let threw = false;
try { m.amount = 9999; } catch { threw = true; }
ok(threw || m.amount === 1200, '修改值对象字段不得生效');

// 2) 结构相等：同类型同值 = 相等；不同类型/不同值 = 不等
eq(new Money(1200, 'CNY').equals(new Money(1200, 'CNY')), true, '同值同类型应相等');
eq(new Money(1200, 'CNY').equals(new Money(1201, 'CNY')), false, '不同金额应不等');
eq(new Money(1200, 'CNY').equals({ amount: 1200, currency: 'CNY' }), false, '与普通对象不应相等（类型不同）');
eq(new Money(0).equals(null), false, '与 null 不应相等');
eq(new Point(1, 2).equals(new Point(1, 2)), true, '嵌套字段按值比较');
eq(new Point(1, 2).equals(new Point(1, 3)), false, '嵌套字段不同应不等');

// 3) deepEqual / deepFreeze 边界
eq(deepEqual(NaN, NaN), true, 'NaN 应视为相等');
eq(deepEqual([1, { a: 2 }], [1, { a: 2 }]), true, '嵌套数组与对象结构相等');
eq(deepEqual({ a: 1 }, { a: 1, b: undefined }), false, '键数量不同应不等');
eq(deepEqual(undefined, null), false, 'undefined 与 null 不等');
const cyclic = { name: 'loop' };
cyclic.self = cyclic;
deepFreeze(cyclic);
ok(Object.isFrozen(cyclic.self), '循环引用冻结不爆栈且逐层冻结');

// 4) 构造即合法（校验在 super 之前，避免半成品值对象）
let rejected = false;
try { new Money(-1, 'CNY'); } catch { rejected = true; }
ok(rejected, '非法金额应在构造阶段拒绝');

// 5) toJSON 导出稳定值
eq(JSON.stringify(new Money(1200, 'CNY').toJSON()), '{"amount":1200,"currency":"CNY"}', 'toJSON 应导出字段值');

if (failures.length) throw new Error(`D04 值对象测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);