// B07 动作错误契约测试：稳定字符串错误码、HTTP 状态映射与冻结错误响应体。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTION_ERROR_CODES,
  ACTION_ERROR_SCHEMA,
  isActionErrorCode,
  httpStatusForActionCode,
  actionCodeForHttpStatus,
  actionErrorBody,
  isActionErrorBody,
} from '../src/index.mjs';

test('错误码词表封闭且映射到合法 HTTP 状态', () => {
  assert.equal(ACTION_ERROR_SCHEMA, 'action-error/1');
  const entries = Object.entries(ACTION_ERROR_CODES);
  assert.ok(entries.length >= 9);
  for (const [code, status] of entries) {
    assert.equal(typeof code, 'string');
    assert.ok(Number.isInteger(status) && status >= 400 && status <= 599, `${code} → ${status}`);
    assert.equal(isActionErrorCode(code), true);
    assert.equal(httpStatusForActionCode(code), status);
  }
  assert.equal(isActionErrorCode('404'), false);
  assert.equal(isActionErrorCode('NOT_A_CODE'), false);
  assert.equal(httpStatusForActionCode('NOT_A_CODE'), 500);
  assert.equal(actionCodeForHttpStatus(400), 'INVALID_ARGUMENT');
  assert.equal(actionCodeForHttpStatus(403), 'FORBIDDEN');
  assert.equal(actionCodeForHttpStatus(404), 'NOT_FOUND');
  assert.equal(actionCodeForHttpStatus(413), 'PAYLOAD_TOO_LARGE');
  assert.equal(actionCodeForHttpStatus(503), 'INTERNAL_ERROR');
});

test('错误响应体形状冻结：字符串 code、字段级 fields、requestId；5xx 不泄露内部文案', () => {
  const body = actionErrorBody({ code: 'VALIDATION_FAILED', message: '商品名称必填', fields: { name: '必填' } }, { requestId: 'req-12345678' });
  assert.deepEqual(body, { ok: false, error: { code: 'VALIDATION_FAILED', message: '商品名称必填', fields: { name: '必填' }, requestId: 'req-12345678' } });
  assert.equal(isActionErrorBody(body), true);
  assert.equal(isActionErrorBody({ ok: false, error: { code: 400, message: 'x' } }), false, '数字 code 不允许');
  assert.equal(isActionErrorBody({ ok: false, error: { code: 'NOPE', message: 'x' } }), false, '词表外 code 不允许');
  assert.equal(isActionErrorBody({ ok: true, data: {} }), false);

  const internal = actionErrorBody({ code: 'INTERNAL_ERROR', message: 'SQLITE_ERROR: table x 不存在，堆栈…' }, { requestId: 'req-12345678' });
  assert.equal(internal.error.code, 'INTERNAL_ERROR');
  assert.equal(internal.error.message, '服务器内部错误');
  assert.equal(internal.error.details, undefined);
});

test('未知码落回 400 INVALID_ARGUMENT，无码 5xx 落回 INTERNAL_ERROR', () => {
  assert.equal(actionErrorBody({ code: 'UNKNOWN_CODE', message: 'bad' }).error.code, 'INVALID_ARGUMENT');
  assert.equal(actionErrorBody({ message: 'boom', status: 500 }).error.code, 'INTERNAL_ERROR');
});