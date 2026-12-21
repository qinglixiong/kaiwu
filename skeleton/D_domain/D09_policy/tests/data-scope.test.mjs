/**
 * D09 数据范围套 · 等价证据（纯断言 harness，零 node: 依赖，过内核纯性门禁）。
 * control 规格＝scaffold-master SystemDataScopeResolver + selectUsers 数据范围 WHERE；candidate＝本套纯函数。
 * Golden Master 锁种子三用户；plant-violation 自证子树展开路径覆盖；双跑确定性；纯函数不改入参。
 */
import {
  DATA_SCOPE, isDataScope, deptAndChildIds, allScope, selfOnly, limited,
  resolveDataScope, rowInScope, filterByScope,
} from '../src/sets/scaffold/data-scope.mjs';
import { DEPTS, ROLES, USERS, ROLE_DEPTS, activeRolesOf, userById } from './scaffold-seed.mjs';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const eq = (a, b, msg) => ok(Object.is(a, b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);
const deepEq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);

const resolveFor = (userId) => resolveDataScope({ user: userById(userId), roles: activeRolesOf(userId), depts: DEPTS, roleDepts: ROLE_DEPTS });
const ids = (rows) => rows.map((r) => r.id);

// 词表封闭
for (const v of ['ALL', 'DEPT', 'DEPT_AND_CHILD', 'CUSTOM', 'SELF']) ok(isDataScope(v), `范围 ${v} 合法`);
ok(!isDataScope('ALL_DATA'), '未知范围非法');
ok(!isDataScope(undefined), 'undefined 非法');
eq(Object.keys(DATA_SCOPE).length, 5, '五种范围');

// 子树（FIND_IN_SET 语义）
deepEq(deptAndChildIds(2, DEPTS), [2, 5, 6, 7], 'dept2 子树');
deepEq(deptAndChildIds(1, DEPTS), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'dept1 子树＝全部');
deepEq(deptAndChildIds(5, DEPTS), [5], 'dept5 无子');
deepEq(deptAndChildIds(null, DEPTS), [], 'null 子树空');

// Golden Master · admin
deepEq(resolveFor(1), { allScope: true, userId: null, deptIds: [] }, 'admin 判据＝全部');
deepEq(ids(filterByScope(USERS, resolveFor(1))), [1, 2, 3], 'admin 可见全部用户');

// Golden Master · chensy（DEPT_AND_CHILD，dept5 无子）
deepEq(resolveFor(2), { allScope: false, userId: 2, deptIds: [5] }, 'chensy 判据');
deepEq(ids(filterByScope(USERS, resolveFor(2))), [1, 2], 'chensy 可见 1,2');

// Golden Master · wumin（DEPT，dept6）
deepEq(resolveFor(3), { allScope: false, userId: 3, deptIds: [6] }, 'wumin 判据');
deepEq(ids(filterByScope(USERS, resolveFor(3))), [3], 'wumin 仅可见 3');

// 行过滤判据（三者 OR）
const c = limited(9, [5]);
ok(rowInScope({ id: 9, deptId: 99 }, c), '本人行放行（部门不在范围）');
ok(rowInScope({ id: 1, deptId: 5 }, c), '部门命中放行');
ok(!rowInScope({ id: 1, deptId: 6 }, c), '都不命中拒绝');
ok(rowInScope({ id: 1, deptId: 6 }, allScope()), '全部范围放行');
ok(!rowInScope(null, c), '空行拒绝');

// 边界
deepEq(resolveDataScope({}), selfOnly(null), '无用户→仅本人空');
deepEq(resolveDataScope({ user: null }), selfOnly(null), 'null 用户→仅本人空');
deepEq(resolveDataScope({ user: { id: 7, deptId: 5 }, roles: [] }), limited(7, []), '无角色→仅本人');
deepEq(resolveDataScope({ user: { id: 7, deptId: 5 }, roles: [{ id: 4, dataScope: 'SELF' }], depts: DEPTS }), { allScope: false, userId: 7, deptIds: [] }, 'SELF 不收集部门');
deepEq(ids(filterByScope(USERS, selfOnly(7))), [], '仅本人空集（种子无 id7）');

// CUSTOM 与去重
const roleDepts = [{ roleId: 5, deptId: 3 }, { roleId: 5, deptId: 4 }, { roleId: 5, deptId: 3 }, { roleId: 5, deptId: null }];
deepEq(resolveDataScope({ user: { id: 8, deptId: 9 }, roles: [{ id: 5, dataScope: 'CUSTOM' }], depts: DEPTS, roleDepts }), { allScope: false, userId: 8, deptIds: [3, 4] }, 'CUSTOM 收集去重滤空');
deepEq(resolveDataScope({ user: { id: 8, deptId: 5 }, roles: [{ id: 3, dataScope: 'DEPT' }, { id: 9, dataScope: 'DEPT' }], depts: DEPTS }).deptIds, [5], '多角色同部门去重');

// 任一启用角色 ALL 即全部
deepEq(resolveDataScope({ user: { id: 2, deptId: 5 }, roles: [{ id: 2, dataScope: 'DEPT' }, { id: 1, dataScope: 'ALL' }], depts: DEPTS }), allScope(), 'ALL 优先');

// plant-violation 自证：子树展开路径被覆盖（破坏即红）
const user = { id: 20, deptId: 2 };
const correct = resolveDataScope({ user, roles: [{ id: 2, dataScope: 'DEPT_AND_CHILD' }], depts: DEPTS });
const plantedBug = resolveDataScope({ user, roles: [{ id: 2, dataScope: 'DEPT' }], depts: DEPTS });
deepEq(correct.deptIds, [2, 5, 6, 7], '正确展开子树');
deepEq(plantedBug.deptIds, [2], '故意退化 DEPT 只给本部门');
ok(JSON.stringify(correct.deptIds) !== JSON.stringify(plantedBug.deptIds), '基线能区分 bug→覆盖成立');
const rows = [{ id: 20, deptId: 2 }, { id: 21, deptId: 5 }, { id: 22, deptId: 6 }, { id: 23, deptId: 8 }];
deepEq(ids(filterByScope(rows, correct)), [20, 21, 22], '正确含子部门用户');
deepEq(ids(filterByScope(rows, plantedBug)), [20], 'bug 漏子部门用户');

// 双跑确定性
for (const uid of [1, 2, 3]) {
  deepEq(resolveFor(uid), resolveFor(uid), `uid${uid} 判据双跑一致`);
  deepEq(filterByScope(USERS, resolveFor(uid)), filterByScope(USERS, resolveFor(uid)), `uid${uid} 过滤双跑一致`);
}

// 纯函数不改入参
const deptsCopy = DEPTS.map((d) => ({ ...d }));
const cj = resolveFor(2);
ok(Object.isFrozen(cj), '判据冻结');
ok(Object.isFrozen(cj.deptIds), 'deptIds 冻结');
deepEq(deptsCopy, DEPTS.map((d) => ({ ...d })), '部门数组未被改');

if (failures.length) throw new Error(`D09 数据范围套测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);