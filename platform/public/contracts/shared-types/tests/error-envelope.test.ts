import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ERROR_CODES } from '../src/ids.ts';
import {
  ERROR_CODE_META,
  assertErrorEnvelope,
  isErrorEnvelope,
  toErrorEnvelope,
} from '../src/errors.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(HERE, '..', rel), 'utf8'));

describe('统一错误模型', () => {
  it('每个错误码都有且只有一条映射，且状态码落在 4xx/5xx', () => {
    assert.deepEqual(Object.keys(ERROR_CODE_META).sort(), [...ERROR_CODES].sort());
    for (const [code, meta] of Object.entries(ERROR_CODE_META)) {
      assert.ok(meta.httpStatus >= 400 && meta.httpStatus <= 599, `${code} 状态码越界`);
      assert.equal(typeof meta.retryable, 'boolean', `${code} retryable 必须是布尔`);
    }
  });

  it('三处码表不得漂移：常量 / error-codes.json / 信封 schema', () => {
    const fromJson = Object.keys(read('data/error-codes.json')).sort();
    const fromSchema = [...read('data/error-envelope.schema.json').properties.error.properties.code.enum].sort();
    assert.deepEqual(fromJson, [...ERROR_CODES].sort());
    assert.deepEqual(fromSchema, [...ERROR_CODES].sort());
  });

  it('工厂产出的信封自带类别、状态码与可重试性，并通过校验', () => {
    const envelope = toErrorEnvelope('VALIDATION_FAILED', '邮箱格式不正确', {
      details: [{ path: 'email', message: '需要包含 @' }],
      traceId: 'trace-1',
    });
    assert.equal(envelope.ok, false);
    assert.equal(envelope.error.category, 'validation');
    assert.equal(envelope.error.httpStatus, 422);
    assert.equal(envelope.error.retryable, false);
    assert.equal(envelope.error.details?.[0]?.path, 'email');
    assert.ok(isErrorEnvelope(envelope));
    assert.equal(assertErrorEnvelope(envelope), envelope);
  });

  it('拒绝未知错误码、空 message 与 hand-rolled 映射', () => {
    assert.throws(() => toErrorEnvelope('NOPE' as never, 'x'), RangeError);
    assert.throws(() => toErrorEnvelope('NOT_FOUND', '   '), TypeError);
    // 手写状态码与类目不一致的信封必须被拒（防止各层自己编映射）
    const handRolled: unknown = { ok: false, error: { code: 'NOT_FOUND', message: 'x', category: 'server', httpStatus: 404, retryable: false } };
    assert.equal(isErrorEnvelope(handRolled), false);
    assert.throws(() => assertErrorEnvelope(handRolled), TypeError);
  });

  it('服务端错误默认标记可重试，认证类不可重试', () => {
    assert.equal(toErrorEnvelope('INTERNAL_ERROR', '服务器异常').error.retryable, true);
    assert.equal(toErrorEnvelope('UNAUTHORIZED', '需要登录').error.retryable, false);
  });
});
