/** D06 乐观并发守卫纯单测（node --test 直接跑，无 node 内置依赖）。 */
import {
  ConflictError,
  VERSION_FIELD,
  assertVersion,
  initialVersion,
  isConflict,
  isValidVersion,
  nextVersion,
  versionMatches,
} from '../src/optimistic-concurrency.mjs';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const eq = (a, b, msg) => ok(Object.is(a, b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);

// 1) 版本口径与 data-source / consistency 契约一致
eq(VERSION_FIELD, 'version', '版本字段名固定为 version');
eq(initialVersion(), 1, '新行初始版本为 1');
eq(nextVersion(undefined), 1, '未声明版本按 0 起算 → 1');
eq(nextVersion(1), 2, '成功写入后 +1');
eq(nextVersion(7), 8, '递增保持整数');
eq(nextVersion(3.9), 4, '非整数先截断再 +1');
eq(versionMatches(undefined, 1), true, '未声明版本的行按初始版本 1 匹配');
eq(versionMatches(1, 1), true, '版本一致匹配');
eq(versionMatches(2, 1), false, '版本不一致不匹配');
eq(isValidVersion(undefined), true, '缺省版本合法');
eq(isValidVersion(1), true, '正整数版本合法');
eq(isValidVersion(0), false, '版本 0 非法');
eq(isValidVersion(1.5), false, '小数版本非法');

// 2) 不匹配抛 ConflictError（409），不静默覆盖
eq(assertVersion(3, 3), true, '版本一致静默通过');
let caught = null;
try { assertVersion(4, 3, '订单'); } catch (e) { caught = e; }
ok(caught instanceof ConflictError, '版本不一致抛 ConflictError');
eq(caught.status, 409, '冲突状态码 409');
eq(caught.expected, 3, '带期望版本');
eq(caught.actual, 4, '带当前实际版本');
ok(caught.message.includes('订单') && caught.message.includes('期望版本 3'), '错误消息可读且指出主体');
eq(isConflict(caught), true, 'isConflict 识别 ConflictError');
eq(isConflict(new Error('x')), false, '普通错误不算冲突');
let missingCaught = null;
try { assertVersion(undefined, 2); } catch (e) { missingCaught = e; }
eq(missingCaught.actual, 1, '未声明版本的行冲突时 actual 按 1 报告');

if (failures.length) throw new Error(`D06 乐观并发测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);