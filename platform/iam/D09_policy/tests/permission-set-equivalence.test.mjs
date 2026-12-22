/**
 * D09 权限套等价测试（R-SEM-01/02 第四道）。
 * 证明两件事：
 *   1) scaffold / cooladmin 两套按各自原生授权事实，经意图词桥接后对同一组基础动作判定一致；
 *   2) 换权限套时业务动作声明零改动（同一份冻结对象、同一段业务代码，两次派发结果快照一致）。
 * 注意：这里不是在测试里自造玩具鉴权，而是调 D09 生产桥接 createIntentAuthorizer 与两套原生判定函数。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIntentAuthorizer, resolvePermissionSet } from '../src/permission-sets.mjs';
import INTENT_VOCAB from '../src/intent-vocabulary.json' with { type: 'json' };

// 两套各自的原生授权事实：scaffold 用 roleCodes/CRUD 权限点，cooladmin 用 roleIds/菜单权限点
const GRANTS = {
  scaffold: {
    admin: { roleCodes: ['super_admin'] },
    editor: { permissions: ['business:view', 'business:write', 'manage:view'] },
    viewer: { permissions: ['business:view', 'manage:view'] },
  },
  cooladmin: {
    admin: { roleIds: [1] },
    editor: { permissions: ['base:sys:user:page', 'base:sys:user:add', 'base:sys:role:page'] },
    viewer: { permissions: ['base:sys:user:page', 'base:sys:role:page'] },
  },
};
const COOLADMIN_MAPPING = {
  'business:view': 'base:sys:user:page',
  'business:write': 'base:sys:user:add',
  'manage:view': 'base:sys:role:page',
  'manage:write': 'base:sys:role:add',
};

const authorizers = {
  scaffold: (role) => createIntentAuthorizer('scaffold', GRANTS.scaffold[role]),
  cooladmin: (role) => createIntentAuthorizer('cooladmin', GRANTS.cooladmin[role], COOLADMIN_MAPPING),
};

const PAIRS = INTENT_VOCAB.sections.flatMap((section) =>
  INTENT_VOCAB.intents.map((intent) => [intent, section]));

test('选型门面按配置解析两套且缺省回退基线', () => {
  assert.equal(resolvePermissionSet({ permissionSet: 'scaffold' }).name, 'scaffold');
  assert.equal(resolvePermissionSet({ permissionSet: 'cooladmin' }).name, 'cooladmin');
  assert.equal(resolvePermissionSet({}).name, 'scaffold');
  assert.equal(resolvePermissionSet({ permissionSet: 'unknown' }).name, 'scaffold');
});

test('权限套等价：scaffold 与 cooladmin 对 admin/editor/viewer 的意图判定逐格一致', () => {
  const expected = {
    admin: Object.fromEntries(PAIRS.map(([intent, section]) => [`${section}:${intent}`, true])),
    editor: { 'business:view': true, 'business:write': true, 'manage:view': true, 'manage:write': false },
    viewer: { 'business:view': true, 'business:write': false, 'manage:view': true, 'manage:write': false },
  };
  for (const role of ['admin', 'editor', 'viewer']) {
    const scaffoldCan = authorizers.scaffold(role);
    const cooladminCan = authorizers.cooladmin(role);
    for (const [intent, section] of PAIRS) {
      const key = `${section}:${intent}`;
      assert.equal(scaffoldCan(intent, section), expected[role][key], `scaffold ${role} ${key}`);
      assert.equal(cooladminCan(intent, section), expected[role][key], `cooladmin ${role} ${key}`);
    }
  }
});

test('封闭词表默认拒绝：词表外意图词与分区在两套下均不可放行', () => {
  for (const name of ['scaffold', 'cooladmin']) {
    const can = authorizers[name]('admin');
    assert.equal(can('delete', 'business'), false);
    assert.equal(can('write', 'tenant'), false);
  }
  assert.throws(() => createIntentAuthorizer('missing'), /未知权限套/);
});

test('换权限套业务零改动：同一份业务动作声明在两套下派发结果快照逐项一致', () => {
  // 业务侧只认意图词，完全不出现角色码、权限套名、超管 ID 或存储实现概念
  const BUSINESS_ACTIONS = Object.freeze({
    'catalog.list': { require: ['view', 'business'], run: () => 'catalog:rows' },
    'catalog.save': { require: ['write', 'business'], run: () => 'catalog:saved' },
    'system.audit': { require: ['view', 'manage'], run: () => 'audit:rows' },
    'system.settings': { require: ['write', 'manage'], run: () => 'settings:saved' },
  });
  const before = JSON.stringify(BUSINESS_ACTIONS);
  const dispatch = (can, role, action) => {
    const def = BUSINESS_ACTIONS[action];
    const [intent, section] = def.require;
    return can(intent, section) ? def.run() : 'FORBIDDEN';
  };
  const snapshot = (name) => {
    const can = authorizers[name];
    return Object.fromEntries(['admin', 'editor', 'viewer'].map((role) => [
      role,
      Object.fromEntries(Object.keys(BUSINESS_ACTIONS).map((action) => [action, dispatch(can(role), role, action)])),
    ]));
  };
  const scaffoldSnapshot = snapshot('scaffold');
  const cooladminSnapshot = snapshot('cooladmin');
  assert.deepEqual(cooladminSnapshot, scaffoldSnapshot);
  assert.equal(JSON.stringify(BUSINESS_ACTIONS), before, '业务动作声明在换套前后逐字节未变');
  assert.equal(scaffoldSnapshot.viewer['catalog.save'], 'FORBIDDEN');
  assert.equal(scaffoldSnapshot.editor['system.settings'], 'FORBIDDEN');
  assert.equal(scaffoldSnapshot.admin['system.settings'], 'settings:saved');
});
