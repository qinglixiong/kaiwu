/** 数据范围（行级可见性）纯规则：编译、判空、单行判定、与查询规格叠加。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyScope, decideScope, describeScope, inScope, scopeFilter, } from './scope.mjs';
const admin = { actorId: 'u-admin', global: true };
const member = { actorId: 'u1', memberships: { project: ['cockpit', 'floorplan'] } };
const outsider = { actorId: 'u2', memberships: { project: [] } };
test('未声明范围：不过滤；无主体：拒绝（失败关闭）', () => {
    assert.deepEqual(decideScope(null, member), { allow: true, filter: null });
    assert.deepEqual(decideScope(undefined, admin), { allow: true, filter: null });
    const denied = decideScope({ kind: 'member' }, null);
    assert.equal(denied.allow, false);
    assert.match(denied.allow ? '' : denied.reason, /缺少主体/);
});
test('all 与 global 等价：不按行过滤', () => {
    assert.deepEqual(decideScope({ kind: 'all' }, outsider), { allow: true, filter: null });
    assert.deepEqual(decideScope({ kind: 'member' }, admin), { allow: true, filter: null });
    assert.deepEqual(decideScope({ kind: 'own', field: 'ownerId' }, admin), { allow: true, filter: null });
});
test('member：按成员集合生成 in 条件；空集合拒绝而不是放开', () => {
    const scope = { kind: 'member' };
    assert.deepEqual(decideScope(scope, member), {
        allow: true,
        filter: { field: 'projectId', op: 'in', value: ['cockpit', 'floorplan'] },
    });
    const denied = decideScope(scope, outsider);
    assert.equal(denied.allow, false);
    assert.match(denied.allow ? '' : denied.reason, /不属于任何 project/);
    // 自定义维度与字段
    const tenant = { actorId: 'u3', memberships: { tenant: ['t-1'] } };
    assert.deepEqual(decideScope({ kind: 'member', field: 'tenantId', dimension: 'tenant' }, tenant), {
        allow: true,
        filter: { field: 'tenantId', op: 'in', value: ['t-1'] },
    });
    assert.equal(decideScope({ kind: 'member', dimension: 'tenant' }, member).allow, false);
});
test('own：按主体标识过滤；缺字段或无标识拒绝', () => {
    assert.deepEqual(decideScope({ kind: 'own', field: 'createdBy' }, member), {
        allow: true,
        filter: { field: 'createdBy', op: 'in', value: ['u1'] },
    });
    assert.equal(decideScope({ kind: 'own' }, member).allow, false);
    assert.equal(decideScope({ kind: 'own', field: 'createdBy' }, { actorId: '  ' }).allow, false);
});
test('运行期脏规则拒绝，并给出可读描述', () => {
    const dirty = { kind: 'tenant' };
    const denied = decideScope(dirty, member);
    assert.equal(denied.allow, false);
    assert.match(denied.allow ? '' : denied.reason, /未知数据范围规则/);
    assert.equal(describeScope(null), 'none');
    assert.equal(describeScope({ kind: 'member' }), 'member:projectId:project');
    assert.equal(describeScope({ kind: 'own', field: 'ownerId' }), 'own:ownerId');
});
test('scopeFilter 三态：条件 / null / deny', () => {
    assert.deepEqual(scopeFilter({ kind: 'member' }, member), { field: 'projectId', op: 'in', value: ['cockpit', 'floorplan'] });
    assert.equal(scopeFilter(null, member), null);
    assert.equal(scopeFilter({ kind: 'member' }, outsider), 'deny');
});
test('applyScope 叠加调用方条件，deny 原样传播', () => {
    const spec = { filters: [{ field: 'status', op: 'eq', value: 'open' }], limit: 20 };
    const merged = applyScope(spec, { kind: 'member' }, member);
    assert.notEqual(merged, 'deny');
    if (merged === 'deny')
        return;
    assert.equal(merged.limit, 20);
    assert.deepEqual(merged.filters?.map((f) => f.field), ['status', 'projectId']);
    assert.equal(applyScope(spec, { kind: 'member' }, outsider), 'deny');
    assert.deepEqual(applyScope(undefined, null, member), {});
});
test('inScope 与过滤条件语义一致', () => {
    assert.equal(inScope(null, member, { projectId: 'anything' }), true);
    assert.equal(inScope({ kind: 'member' }, member, { projectId: 'cockpit' }), true);
    assert.equal(inScope({ kind: 'member' }, member, { projectId: 'other' }), false);
    assert.equal(inScope({ kind: 'member' }, member, null), false);
    assert.equal(inScope({ kind: 'member' }, outsider, { projectId: 'cockpit' }), false);
    assert.equal(inScope({ kind: 'own', field: 'createdBy' }, member, { createdBy: 'u1' }), true);
    assert.equal(inScope({ kind: 'own', field: 'createdBy' }, member, { createdBy: 'u9' }), false);
});
