/**
 * H08 隐私合规 · PII 登记 / 留存策略 / 删除权测试（PT-14）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPiiRegistry, PiiRegistryError,
  evaluateRetention, selectExpired, RetentionPolicyError,
  createDeletionRequests, erasePii, DeletionRequestError,
} from '../src/index.mjs';

const DAY = 24 * 60 * 60 * 1000;
const T0 = 1_800_000_000_000;

function buildRegistry() {
  return createPiiRegistry([
    { field: 'email', type: 'email', sensitivity: 'high', purpose: 'account', retentionDays: 365, maskedBy: 'mask' },
    { field: 'phone', type: 'phone', sensitivity: 'high', purpose: 'account', retentionDays: 365, maskedBy: 'mask' },
    { field: 'nationalId', type: 'identifier', sensitivity: 'high', purpose: 'compliance', retentionDays: 0, maskedBy: 'drop' },
    { field: 'sessionRef', type: 'string', sensitivity: 'low', purpose: 'support', retentionDays: null, maskedBy: 'hash' },
  ]);
}

test('PII 登记：合法条目可查；重复/未知类型/敏感度/留存天数/脱敏策略拒绝', () => {
  const registry = buildRegistry();
  assert.deepEqual(registry.fields(), ['email', 'phone', 'nationalId', 'sessionRef']);
  assert.equal(registry.get('email').sensitivity, 'high');
  assert.equal(registry.has('note'), false);

  assert.throws(() => createPiiRegistry([{ field: 'a', field2: 'x' }]), PiiRegistryError);
  assert.throws(() => createPiiRegistry([{ field: 'email', type: 'card', sensitivity: 'high', purpose: 'p' }]), PiiRegistryError);
  assert.throws(() => createPiiRegistry([{ field: 'email', type: 'email', sensitivity: 'ultra', purpose: 'p' }]), PiiRegistryError);
  assert.throws(() => createPiiRegistry([{ field: 'email', type: 'email', sensitivity: 'low', purpose: 'p', retentionDays: -1 }]), PiiRegistryError);
  assert.throws(() => createPiiRegistry([{ field: 'email', type: 'email', sensitivity: 'low', purpose: 'p', maskedBy: 'encrypt' }]), PiiRegistryError);
  assert.throws(() => createPiiRegistry([
    { field: 'email', type: 'email', sensitivity: 'low', purpose: 'p' },
    { field: 'email', type: 'email', sensitivity: 'low', purpose: 'p' },
  ]), PiiRegistryError);
});

test('留存评估：到期判 expired，未到期 active；未声明策略不自动判到期', () => {
  const expired = evaluateRetention({ createdAt: T0 - 400 * DAY, now: T0, retainDays: 365 });
  assert.equal(expired.status, 'expired');
  assert.equal(expired.ageMs, 400 * DAY);
  const active = evaluateRetention({ createdAt: T0 - 10 * DAY, now: T0, retainDays: 365 });
  assert.equal(active.status, 'active');
  assert.throws(() => evaluateRetention({ createdAt: T0, retainDays: -1 }), RetentionPolicyError);

  const records = [
    { id: 1, purpose: 'account', createdAt: T0 - 400 * DAY },
    { id: 2, purpose: 'account', createdAt: T0 - 10 * DAY },
    { id: 3, purpose: 'marketing', createdAt: T0 - 1000 * DAY },
  ];
  const rules = [{ purpose: 'account', retainDays: 365 }];
  const expiredIds = selectExpired(records, rules, { now: T0 }).map((r) => r.id);
  assert.deepEqual(expiredIds, [1], '未知目的营销记录不自动判到期');
});

test('删除请求：requested → erased/rejected 留痕；未知请求拒绝；列表可按状态过滤', () => {
  const requests = createDeletionRequests({ now: () => T0 });
  const req = requests.request({ userId: 'u-1', scope: 'all', reason: '被遗忘权' });
  assert.equal(req.status, 'requested');
  assert.equal(requests.list().length, 1);

  const erased = requests.markErased(req.id, { erasedFields: ['email', 'phone'] });
  assert.equal(erased.status, 'erased');
  assert.deepEqual(erased.erasedFields, ['email', 'phone']);
  assert.equal(erased.resolvedAt, T0);

  const req2 = requests.request({ userId: 'u-2' });
  requests.reject(req2.id, { reason: '法定留存期内' });
  assert.equal(requests.get(req2.id).status, 'rejected');
  assert.equal(requests.list({ status: 'erased' }).length, 1);
  assert.throws(() => requests.markErased('no-such'), DeletionRequestError);
});

test('erasePii：按登记表策略擦除；未登记字段保留；返回擦除字段清单', () => {
  const registry = buildRegistry();
  const record = {
    email: 'alice@example.com',
    phone: '13800000000',
    nationalId: 'X12345678',
    sessionRef: 's-9',
    note: '保留备注',
  };
  const { erased, erasedFields } = erasePii(record, registry);
  assert.deepEqual(erasedFields, ['email', 'phone', 'nationalId', 'sessionRef']);
  assert.notEqual(erased.email, 'alice@example.com');
  assert.ok(erased.email.includes('@example.com'));
  assert.notEqual(erased.phone, '13800000000');
  assert.ok(!('nationalId' in erased), 'drop 策略删除字段');
  assert.match(erased.sessionRef, /^[0-9a-f]{16}$/);
  assert.equal(erased.note, '保留备注', '未登记字段不动');
});
