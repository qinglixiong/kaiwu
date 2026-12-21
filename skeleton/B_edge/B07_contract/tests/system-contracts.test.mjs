import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defineResourceContract, systemAdminContracts, systemAdminContractsByName,
  virtualFieldsOf, aiToolsFromContract, allVerbsOf, ContractError,
} from '../src/index.mjs';

test('S28 系统域契约套件：9 类固定顺序、密码虚拟字段、审计只读', () => {
  assert.deepEqual(systemAdminContracts.map((c) => c.name), [
    'users', 'roles', 'menus', 'organizations', 'departments',
    'dictionaries', 'parameters', 'notification-templates', 'audit-logs',
  ]);
  assert.equal(Object.keys(systemAdminContractsByName).length, 9);
  const users = systemAdminContractsByName.users;
  const password = users.fields.find((f) => f.name === 'password');
  assert.equal(password.persist, false);
  assert.equal(password.form, true);
  assert.equal(password.list, false);
  assert.deepEqual(virtualFieldsOf(users).map((f) => f.name), ['password']);
  assert.equal(users.fields.some((f) => f.name === 'account' && f.unique), true);
  const audit = systemAdminContractsByName['audit-logs'];
  assert.equal(audit.readOnly, true);
  assert.equal(audit.fields.every((f) => f.readonly === true), true);
});

test('S28 readOnly 契约：写工具被过滤，查询类工具保留', () => {
  const audit = systemAdminContractsByName['audit-logs'];
  const tools = aiToolsFromContract(audit);
  const verbs = tools.map((t) => t.verb);
  for (const write of ['add', 'update', 'remove', 'restore', 'purge', 'batchUpdate', 'batchRemove', 'import']) {
    assert.equal(verbs.includes(write), false, `只读契约不应暴露 ${write}`);
  }
  assert.ok(verbs.includes('list'));
  assert.ok(verbs.includes('page'));
  const usersTools = aiToolsFromContract(systemAdminContractsByName.users);
  assert.ok(usersTools.some((t) => t.verb === 'add'));
  assert.ok(allVerbsOf(audit).includes('add'), '动作面仍保留以交由服务端 403');
});

test('S28 契约校验：readOnly 非布尔、persist 非布尔均拒绝', () => {
  assert.throws(() => defineResourceContract({
    name: 'x', fields: [{ name: 'a', type: 'string' }], readOnly: 'yes',
  }), (e) => e instanceof ContractError);
  assert.throws(() => defineResourceContract({
    name: 'x', fields: [{ name: 'a', type: 'string', persist: 'no' }],
  }), (e) => e instanceof ContractError);
  const contract = defineResourceContract({
    name: 'draft', title: '草稿', readOnly: true,
    fields: [{ name: 'a', type: 'string', readonly: true }],
  });
  assert.equal(contract.readOnly, true);
  assert.equal(contract.fields[0].readonly, true);
});
