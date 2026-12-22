/**
 * D09 权限内核 ABAC + 多 effect 契约测试（纯单测，node --test 直接跑）。
 * 覆盖：结构化属性条件匹配、deny-override、未开启时既有行为逐例不变、非法 AST fail-closed。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ABAC_MAX_DEPTH,
  ABAC_MAX_NODES,
  MODEL_ABAC,
  MODEL_ABAC_DENY_OVERRIDE,
  MODEL_RBAC,
  MODEL_RBAC_DOMAIN,
  compileCondition,
  createEnforcer,
  createPolicySet,
  enforceWith,
  evaluateCondition,
  resolveAttr,
  validateCondition,
  validateModel,
} from '../src/index.mjs';
import { createIntentAuthorizer } from '../src/permission-sets.mjs';

const attr = (p) => ({ attr: p });
const val = (v) => ({ value: v });
const cmp = (op, l, r) => ({ op, left: l, right: r });

// ── 1) 结构化属性条件 matcher ───────────────────────────────────────
test('属性条件匹配：等于/不等/包含/枚举/比较/存在性与逻辑组合', () => {
  const ps = createPolicySet();
  assert.equal(ps.addRule({
    sub: 'editor', obj: 'post', act: 'update',
    cond: {
      op: 'and',
      args: [
        cmp('eq', attr('r.attr.owner'), attr('r.sub')),
        cmp('in', attr('r.attr.level'), val([1, 2])),
      ],
    },
  }), true);
  assert.equal(ps.addRule({
    sub: 'viewer', obj: 'post', act: 'read',
    cond: {
      op: 'or',
      args: [
        cmp('eq', attr('r.attr.visibility'), val('public')),
        cmp('contains', attr('r.attr.tags'), val('team')),
      ],
    },
  }), true);
  assert.equal(ps.addRule({
    sub: 'analyst', obj: 'report', act: 'view',
    cond: {
      op: 'and',
      args: [
        cmp('gt', attr('r.attr.score'), val(60)),
        cmp('lte', attr('r.attr.score'), val(100)),
        { op: 'not', arg: cmp('eq', attr('r.attr.flagged'), val(true)) },
      ],
    },
  }), true);
  assert.equal(ps.addRule({
    sub: 'reviewer', obj: 'doc', act: 'comment',
    cond: {
      op: 'and',
      args: [
        cmp('gte', attr('r.attr.grade'), val('B')),
        cmp('lt', attr('r.attr.grade'), val('Z')),
      ],
    },
  }), true);
  assert.equal(ps.addRule({
    sub: 'guard', obj: 'vault', act: 'open',
    cond: {
      op: 'and',
      args: [
        cmp('ne', attr('r.attr.status'), val('locked')),
        { op: 'exists', attr: 'r.attr.badge' },
        { op: 'missing', attr: 'r.attr.suspended' },
        cmp('not_in', attr('r.attr.region'), val(['blocked', 'quarantine'])),
      ],
    },
  }), true);
  assert.equal(ps.addRule({
    sub: 'owner', obj: 'asset', act: 'read', attr: { owner: 'alice' },
    cond: cmp('eq', attr('r.attr.owner'), attr('p.attr.owner')),
  }), true);
  assert.equal(ps.addRule({
    sub: 'ops', obj: '*', act: '*',
    cond: cmp('eq', attr('r.attr.env'), val('prod')),
  }), true);
  ps.addRoleEdge('alice', 'editor');

  const e = createEnforcer(MODEL_ABAC, ps);
  assert.ok(e, '显式 abac 模型可创建判定器');
  assert.equal(e.abac, undefined, '返回面仍与 legacy 一致');

  // eq / in / 属性引用 / 角色继承
  assert.equal(e.enforce('editor', 'post', 'update', { owner: 'editor', level: 1 }), true);
  assert.equal(e.enforce('editor', 'post', 'update', { owner: 'other', level: 1 }), false);
  assert.equal(e.enforce('editor', 'post', 'update', { owner: 'editor', level: 3 }), false);
  assert.equal(e.enforce('editor', 'post', 'update', {}), false, '属性缺失失败关闭');
  assert.equal(e.enforce('alice', 'post', 'update', { owner: 'alice', level: 2 }), true, '继承角色下 ABAC 条件生效');
  assert.equal(e.enforce('alice', 'post', 'update', { owner: 'editor', level: 2 }), false, '继承角色不绕过属性条件');

  // or / contains（数组与字符串）
  assert.equal(e.enforce('viewer', 'post', 'read', { visibility: 'public' }), true);
  assert.equal(e.enforce('viewer', 'post', 'read', { tags: ['core', 'team'] }), true);
  assert.equal(e.enforce('viewer', 'post', 'read', { tags: 'subteam' }), true);
  assert.equal(e.enforce('viewer', 'post', 'read', { visibility: 'private', tags: ['core'] }), false);

  // 数值比较 / 类型不匹配失败关闭
  assert.equal(e.enforce('analyst', 'report', 'view', { score: 60 }), false, 'gt 严格大于');
  assert.equal(e.enforce('analyst', 'report', 'view', { score: 61 }), true);
  assert.equal(e.enforce('analyst', 'report', 'view', { score: 100 }), true);
  assert.equal(e.enforce('analyst', 'report', 'view', { score: 101 }), false);
  assert.equal(e.enforce('analyst', 'report', 'view', { score: 80, flagged: true }), false);
  assert.equal(e.enforce('analyst', 'report', 'view', { score: '80' }), false, '类型不匹配失败关闭');

  // 字符串比较
  assert.equal(e.enforce('reviewer', 'doc', 'comment', { grade: 'B' }), true);
  assert.equal(e.enforce('reviewer', 'doc', 'comment', { grade: 'A' }), false);
  assert.equal(e.enforce('reviewer', 'doc', 'comment', { grade: 'Z' }), false);

  // ne / exists / missing / not_in
  assert.equal(e.enforce('guard', 'vault', 'open', { status: 'active', badge: 'B1', region: 'eu' }), true);
  assert.equal(e.enforce('guard', 'vault', 'open', { status: 'active', badge: 'B1', region: 'eu', suspended: null }), true);
  assert.equal(e.enforce('guard', 'vault', 'open', { status: 'locked', badge: 'B1', region: 'eu' }), false);
  assert.equal(e.enforce('guard', 'vault', 'open', { status: 'active', region: 'eu' }), false);
  assert.equal(e.enforce('guard', 'vault', 'open', { status: 'active', badge: 'B1', region: 'blocked' }), false);
  assert.equal(e.enforce('guard', 'vault', 'open', {}), false);

  // p.attr 策略属性 + obj/act 通配与条件叠加
  assert.equal(e.enforce('owner', 'asset', 'read', { owner: 'alice' }), true);
  assert.equal(e.enforce('owner', 'asset', 'read', { owner: 'bob' }), false);
  assert.equal(e.enforce('ops', 'server-1', 'restart', { env: 'prod' }), true);
  assert.equal(e.enforce('ops', 'server-1', 'restart', { env: 'dev' }), false);
});

// ── 2) 多 effect 与 deny-override ───────────────────────────────────
test('deny-override：任一 deny 命中即拒绝，与规则顺序无关，支持条件化 deny', () => {
  const build = (denyFirst) => {
    const ps = createPolicySet({ domain: true });
    const allow = { sub: 'editor', dom: 't1', obj: 'post', act: '*' };
    const deny = {
      sub: 'editor', dom: 't1', obj: 'post', act: 'delete', effect: 'deny',
      cond: cmp('eq', attr('r.attr.locked'), val(true)),
    };
    if (denyFirst) { ps.addRule(deny); ps.addRule(allow); }
    else { ps.addRule(allow); ps.addRule(deny); }
    ps.addRule({ sub: 'banned', dom: 't1', obj: '*', act: '*', effect: 'deny' });
    return createEnforcer({ ...MODEL_ABAC_DENY_OVERRIDE, condition: { op: 'exists', attr: 'r.attr.tenant' } }, ps);
  };
  for (const denyFirst of [false, true]) {
    const e = build(denyFirst);
    assert.equal(e.enforce('editor', 't1', 'post', 'read', { tenant: 't1' }), true);
    assert.equal(e.enforce('editor', 't1', 'post', 'delete', { tenant: 't1', locked: false }), true);
    assert.equal(e.enforce('editor', 't1', 'post', 'delete', { tenant: 't1', locked: true }), false, 'deny 覆盖 allow');
    assert.equal(e.enforce('banned', 't1', 'post', 'read', { tenant: 't1' }), false, '无条件 deny 生效');
    assert.equal(e.enforce('editor', 't1', 'post', 'read', {}), false, '模型级条件不满足时失败关闭');
    assert.equal(e.enforce('editor', 't2', 'post', 'read', { tenant: 't2' }), false, 'domain 隔离仍生效');
  }
});

test('deny-override 的 permissionsOf 与 some(allow)+abac 下 deny 不参与', () => {
  const ps = createPolicySet();
  ps.addRule({ sub: 'user', obj: 'doc', act: 'read' });
  ps.addRule({ sub: 'user', obj: 'doc', act: 'write' });
  ps.addRule({
    sub: 'user', obj: 'doc', act: 'write', effect: 'deny',
    cond: cmp('eq', attr('r.attr.locked'), val(true)),
  });
  const eDeny = createEnforcer({ ...MODEL_ABAC, effect: 'deny-override' }, ps);
  assert.equal(eDeny.enforce('user', 'doc', 'write', { locked: true }), false);
  assert.equal(eDeny.enforce('user', 'doc', 'write', { locked: false }), true);
  assert.deepEqual(eDeny.permissionsOf('user', 'doc', undefined, { locked: true }).sort(), ['read']);
  assert.deepEqual(eDeny.permissionsOf('user', 'doc', undefined, { locked: false }).sort(), ['read', 'write']);

  const eAllow = createEnforcer(MODEL_ABAC, ps);
  assert.equal(eAllow.enforce('user', 'doc', 'write', { locked: true }), true, 'some(allow) 语义下 deny 行不参与');
});

// ── 3) 未开启新能力时既有行为逐例不变 ───────────────────────────────
test('显式开启门禁：未 abac=true 时新 effect/条件一律拒绝，内建模型不变', () => {
  assert.deepEqual(MODEL_RBAC, {
    request: ['sub', 'obj', 'act'],
    policy: ['sub', 'obj', 'act'],
    role: { arity: 2, domain: false },
    effect: 'some(allow)',
    matcher: 'g(r.sub,p.sub) && r.obj==p.obj && r.act==p.act',
  });
  assert.equal(Object.isFrozen(MODEL_RBAC), true);
  assert.equal(Object.isFrozen(MODEL_RBAC_DOMAIN), true);
  assert.equal(validateModel(MODEL_RBAC).ok, true);
  assert.equal(validateModel(MODEL_RBAC_DOMAIN).ok, true);
  assert.equal(validateModel(MODEL_ABAC).ok, true);
  assert.equal(validateModel(MODEL_ABAC_DENY_OVERRIDE).ok, true);
  assert.equal(validateModel({ ...MODEL_RBAC, effect: 'deny' }).ok, false);
  assert.equal(validateModel({ ...MODEL_RBAC, effect: 'deny-override' }).ok, false, '多 effect 须显式开启');
  assert.equal(validateModel({ ...MODEL_RBAC, abac: true, effect: 'deny' }).ok, false);
  assert.equal(validateModel({ ...MODEL_RBAC, abac: 'yes' }).ok, false);
  assert.equal(validateModel({ ...MODEL_RBAC, abac: false }).ok, false);
  assert.equal(validateModel({ ...MODEL_RBAC, condition: cmp('eq', attr('r.sub'), val('a')) }).ok, false);
  assert.equal(validateModel({ ...MODEL_ABAC, effect: 'bogus' }).ok, false);
  assert.equal(validateModel({ ...MODEL_ABAC, condition: { op: 'bogus' } }).ok, false);
});

test('legacy some(allow) 逐例回归：ABAC 规则加入同一策略集亦不改变旧判定', () => {
  const ps = createPolicySet();
  ps.addPolicy('admin', 'data1', 'read');
  ps.addPolicy('viewer', 'data2', 'read');
  ps.addPolicy('root', 'data9', '*');
  ps.addPolicy('reader', '*', 'read');
  ps.addRoleEdge('alice', 'admin');
  ps.addRoleEdge('bob', 'alice');
  ps.addRoleEdge('roleA', 'roleB');
  ps.addRoleEdge('roleB', 'roleA');
  ps.addPolicy('roleA', 'data', 'read');

  const CASES = [
    [['admin', 'data1', 'read'], true],
    [['alice', 'data1', 'read'], true],
    [['bob', 'data1', 'read'], true],
    [['alice', 'data2', 'read'], false],
    [['alice', 'data1', 'write'], false],
    [['ghost', 'data1', 'read'], false],
    [['alice', 'data1'], false],
    [['root', 'data9', 'delete'], true],
    [['root', 'data8', 'read'], false],
    [['reader', 'any-obj', 'read'], true],
    [['reader', 'any-obj', 'write'], false],
    [['roleB', 'data', 'read'], true],
  ];
  const e = createEnforcer('rbac', ps);
  const before = CASES.map(([args]) => e.enforce(...args));
  assert.deepEqual(before, CASES.map(([, expected]) => expected), 'legacy 期望真值表逐例一致');

  // 向同一策略集加入无条件 allow 与 deny 规则；legacy 判定器必须完全无感
  assert.equal(ps.addRule({ sub: 'ghost', obj: '*', act: '*' }), true);
  assert.equal(ps.addRule({ sub: 'admin', obj: 'data1', act: 'read', effect: 'deny' }), true);
  const after = CASES.map(([args]) => createEnforcer('rbac', ps).enforce(...args));
  assert.deepEqual(after, before, '新增 ABAC 规则不改变未开启新能力的判定');
  assert.equal(ps.size(), 5, 'size 仍只计 legacy p 行');
  assert.equal(ps.snapshotPolicies().length, 5, 'snapshotPolicies 不含 ABAC 规则');
  assert.equal(ps.snapshotRules().length, 2, 'ABAC 规则可通过显式快照读取');

  // enforceWith legacy 与保护面语义
  assert.equal(enforceWith('rbac', [['admin', 'd', 'read']], [['u', 'admin']], ['u', 'd', 'read']), true);
  assert.equal(enforceWith('rbac', [['admin', 'd', 'read']], [], ['u', 'd', 'read']), false);
  assert.equal(enforceWith('ghost', [], [], ['u', 'd', 'read']), false);
  assert.equal(createIntentAuthorizer('scaffold', { roleCodes: ['super_admin'] })('write', 'manage'), true);
});

test('legacy domain 模型逐例回归', () => {
  const pd = createPolicySet({ domain: true });
  pd.addPolicy('admin', 't1', 'data1', 'read');
  pd.addPolicy('admin', 't2', 'data2', 'read');
  pd.addRoleEdge('alice', 'admin', 't1');
  pd.addRoleEdge('carol', 'admin', 't2');
  const ed = createEnforcer('rbac-domain', pd);
  assert.deepEqual([
    ed.enforce('alice', 't1', 'data1', 'read'),
    ed.enforce('alice', 't2', 'data2', 'read'),
    ed.enforce('carol', 't2', 'data2', 'read'),
    ed.enforce('carol', 't1', 'data1', 'read'),
    ed.enforce('alice', 't1', 'data1', 'read', 'extra'),
  ], [true, false, true, false, false]);
  pd.addRule({ sub: 'alice', dom: 't2', obj: '*', act: '*' });
  const ed2 = createEnforcer('rbac-domain', pd);
  assert.deepEqual([
    ed2.enforce('alice', 't1', 'data1', 'read'),
    ed2.enforce('alice', 't2', 'data2', 'read'),
  ], [true, false]);
});

// ── 4) 非法 AST 拒绝（fail-closed） ─────────────────────────────────
test('非法 AST 拒绝：未知 op、字符串表达式、越界路径、类型污染、超深超长', () => {
  const tooDeep = (() => {
    let node = cmp('eq', attr('r.sub'), val('a'));
    for (let i = 0; i <= ABAC_MAX_DEPTH; i++) node = { op: 'not', arg: node };
    return node;
  })();
  const tooWide = {
    op: 'or',
    args: Array.from({ length: ABAC_MAX_NODES + 1 }, () => cmp('eq', attr('r.sub'), val('a'))),
  };
  const BAD = [
    'r.attr.owner == r.sub',                                     // 字符串表达式绝不解析
    { op: 'eval', left: attr('r.sub'), right: val('a') },
    { op: 'function', arg: cmp('eq', attr('r.sub'), val('a')) },
    { op: 'eq', left: attr('r.sub'), right: val('a'), extra: 1 },
    { op: 'eq', left: 'r.attr.owner', right: val('a') },         // 非 Term
    { op: 'eq', left: attr('r.attr.__proto__.polluted'), right: val(1) },
    { op: 'eq', left: attr('constructor'), right: val(1) },
    { op: 'eq', left: attr('r.attr.a'), right: val(() => true) },
    { op: 'eq', left: attr('r.attr.a'), right: val(NaN) },
    { op: 'and', args: [] },
    { op: 'or', args: 'not-an-array' },
    { op: 'not', args: [cmp('eq', attr('r.sub'), val('a'))] },
    { op: 'exists', attr: 'r.attr.a', extra: true },
    { op: 'in', left: attr('r.attr.a'), right: val('abc') },
    { op: 'not_in', left: attr('r.attr.a'), right: val([1, () => 2]) },
    null,
    [],
    42,
    tooDeep,
    tooWide,
  ];
  for (const ast of BAD) {
    assert.equal(validateCondition(ast).ok, false, `应拒绝非法 AST：${JSON.stringify(ast)?.slice(0, 80)}`);
    assert.equal(evaluateCondition(ast, { sub: 'a', attr: { owner: 'a' } }), false, '非法 AST 判定必须失败关闭');
    assert.equal(compileCondition(ast).ok, false);
  }
  assert.equal(validateCondition(cmp('eq', attr('r.sub'), val('a'))).ok, true, '合法 AST 通过校验');
  assert.equal(resolveAttr('r.attr.__proto__.polluted', { attr: {} }), undefined, '原型链路径不可解析');
});

test('非法规则/模型在内核入口 fail-closed', () => {
  const ps = createPolicySet();
  const badAst = { op: 'eval', expr: 'true' };
  assert.equal(ps.addRule({ sub: 'a', obj: 'o', act: 'r', cond: badAst }), false);
  assert.equal(ps.addRule({ sub: 'a', obj: 'o', act: 'r', effect: 'grant' }), false);
  assert.equal(ps.addRule({ sub: 'a', obj: 'o', act: 'r', attr: JSON.parse('{"__proto__":{"x":1}}') }), false);
  assert.equal(ps.addRule({ sub: 'a', obj: 'o', act: 'r', attr: { fn: () => 1 } }), false);
  assert.equal(ps.addRule({ sub: '', obj: 'o', act: 'r' }), false);
  assert.equal(ps.snapshotRules().length, 0, '非法规则均不入库');

  assert.equal(createEnforcer(MODEL_ABAC, { rolesOf: () => [], snapshotPolicies: () => [] }), null, '缺 snapshotRules 返回 null');
  assert.equal(createEnforcer({ ...MODEL_ABAC, condition: badAst }, ps), null, '非法模型级条件返回 null');
  assert.equal(enforceWith(MODEL_ABAC, [], [], ['u', 'd', 'r', {}], [{ sub: 'u', obj: 'd', act: 'r', cond: badAst }]), false, 'enforceWith 非法规则失败关闭');
  assert.equal(enforceWith(MODEL_ABAC, [], [], ['u', 'd', 'r', {}], [{ sub: 'u', obj: 'd', act: 'r', cond: cmp('eq', attr('r.sub'), val('u')) }]), true);
  assert.equal(ps.snapshotRules().length, 0, '非法规则均未入库');
});
