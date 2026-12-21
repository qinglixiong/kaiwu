/** 统一判定（PDP）：通道 / 权限点 / 条件 / 义务 / 版本，全部失败关闭。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, ipMatches, policyRevision } from './policy.mjs';
const user = (extra = {}) => ({
    id: 'u1', kind: 'user', roles: ['member'], permissions: ['ledger.read'], ...extra,
});
const service = { id: 'service:ai', kind: 'service', roles: [], permissions: ['*'] };
const policy = (extra = {}) => ({
    transport: 'any', permission: 'ledger.read', obligations: [{ kind: 'audit', mode: 'none' }], ...extra,
});
test('通道：公开免认证、凭证只认运行面、会话不认服务凭证', () => {
    assert.equal(decide(policy({ transport: 'public', permission: null }), null).allow, true);
    assert.equal(decide(policy({ transport: 'credential' }), null).status, 401);
    assert.equal(decide(policy({ transport: 'credential', permission: null }), { id: 'p1', kind: 'project', roles: [], permissions: [] }).allow, true);
    assert.equal(decide(policy({ transport: 'credential' }), user()).allow, false);
    assert.equal(decide(policy({ transport: 'session' }), service).allow, false);
    assert.equal(decide(policy({ transport: 'session' }), user()).allow, true);
    assert.equal(decide(policy({ transport: 'any' }), service).allow, true);
});
test('effect：deny 优先于一切允许', () => {
    const decision = decide(policy({ effect: 'deny' }), user({ permissions: ['*'], roles: ['admin'] }));
    assert.equal(decision.allow, false);
    assert.match(decision.reason ?? '', /显式禁止/);
});
test('权限点：缺点位拒绝，点号与冒号两种通配都生效', () => {
    assert.equal(decide(policy(), user({ permissions: [] })).allow, false);
    assert.equal(decide(policy(), user({ permissions: ['ledger:*'] })).allow, true);
    assert.equal(decide(policy(), user({ permissions: ['ledger.*'] })).allow, true);
    assert.equal(decide(policy(), user({ permissions: ['ledger.write'] })).allow, false);
    assert.equal(decide(policy({ permission: 'ledger.write' }), user()).allow, false);
});
test('条件：角色 / IP / 时段 / 二次验证 / 资源归属 / 属性，缺输入即拒绝', () => {
    const rolePolicy = policy({ conditions: [{ kind: 'roleIn', roles: ['admin'] }] });
    assert.equal(decide(rolePolicy, user()).allow, false);
    assert.equal(decide(rolePolicy, user({ roles: ['admin'] })).allow, true);
    const ipPolicy = policy({ conditions: [{ kind: 'ipIn', cidrs: ['10.0.0.0/8', '192.168.1.7'] }] });
    assert.equal(decide(ipPolicy, user()).allow, false, '没有 IP 上下文必须拒绝');
    assert.equal(decide(ipPolicy, user(), { ip: '10.2.3.4' }).allow, true);
    assert.equal(decide(ipPolicy, user(), { ip: '192.168.1.7' }).allow, true);
    assert.equal(decide(ipPolicy, user(), { ip: '11.0.0.1' }).allow, false);
    assert.equal(ipMatches('not-an-ip', ['10.0.0.0/8']), false);
    const timePolicy = policy({ conditions: [{ kind: 'timeWindow', from: 100, to: 200 }] });
    assert.equal(decide(timePolicy, user()).allow, false);
    assert.equal(decide(timePolicy, user(), { at: 150 }).allow, true);
    assert.equal(decide(timePolicy, user(), { at: 201 }).allow, false);
    const mfaPolicy = policy({ conditions: [{ kind: 'mfa' }] });
    assert.equal(decide(mfaPolicy, user()).allow, false);
    assert.equal(decide(mfaPolicy, user(), { mfa: true }).allow, true);
    const ownerPolicy = policy({ conditions: [{ kind: 'owner', field: 'ownerId' }] });
    assert.equal(decide(ownerPolicy, user()).allow, false, '缺资源上下文拒绝');
    assert.equal(decide(ownerPolicy, user(), {}, { type: 'doc', id: 'd1', attrs: { ownerId: 'u1' } }).allow, true);
    assert.equal(decide(ownerPolicy, user(), {}, { type: 'doc', id: 'd2', attrs: { ownerId: 'u2' } }).allow, false);
    const attrPolicy = policy({ conditions: [{ kind: 'attrEq', key: 'tenant', value: 't1' }] });
    assert.equal(decide(attrPolicy, user(), { tenant: 't1' }).allow, true);
    assert.equal(decide(attrPolicy, user(), { tenant: 't2' }).allow, false);
    const unknown = policy({ conditions: [{ kind: 'future' }] });
    assert.equal(decide(unknown, user()).allow, false, '未知条件失败关闭');
});
test('首登未改密：除本人动作外一律拦截', () => {
    const blocked = user({ mustChangePassword: true });
    assert.equal(decide(policy(), blocked).allow, false);
    assert.equal(decide(policy({ transport: 'self', permission: null }), blocked).allow, true);
});
test('义务随决策返回：审计粒度与脱敏交给执行层', () => {
    const decision = decide(policy({ obligations: [{ kind: 'audit', mode: 'all' }, { kind: 'mask', fields: ['phone'] }] }), user());
    assert.equal(decision.allow, true);
    assert.deepEqual(decision.obligations, [{ kind: 'audit', mode: 'all' }, { kind: 'mask', fields: ['phone'] }]);
});
test('多主体：任一通过即放行，原因按首个失败说明', () => {
    const stranger = user({ id: 'u9', permissions: [] });
    assert.equal(decide(policy(), [stranger, user()]).allow, true);
    const denied = decide(policy(), [stranger]);
    assert.equal(denied.allow, false);
    assert.match(denied.reason ?? '', /无权限/);
});
test('版本：内容变即变，顺序无关', () => {
    const a = policy({ permission: 'ledger.read' });
    const b = policy({ permission: 'ledger.write', obligations: [{ kind: 'audit', mode: 'write' }] });
    assert.equal(policyRevision({ x: a }), policyRevision({ x: { ...a } }));
    assert.notEqual(policyRevision({ x: a }), policyRevision({ x: b }));
    assert.equal(policyRevision({ a, b }), policyRevision({ b, a }));
});
