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
import { ERROR_CODES, assertEntityId, assertErrorCode, isErrorCode, isValidEntityId } from '../src/ids.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));

describe('shared-types 契约测试', () => {
  it('错误码词表与 JSON 契约单源一致', () => {
    const codes = JSON.parse(fs.readFileSync(path.resolve(HERE, '../data/error-codes.json'), 'utf8'));
    assert.deepEqual([...ERROR_CODES], Object.keys(codes));
    assert.equal(isErrorCode('NOT_FOUND'), true);
    assert.equal(isErrorCode('NOPE'), false);
    assert.equal(assertErrorCode('BAD_JSON'), 'BAD_JSON');
    assert.throws(() => assertErrorCode('NOPE'), /未知错误码/);
  });
  it('实体 id 不变量与 entity-id.schema.json 一致', () => {
    const schema = JSON.parse(fs.readFileSync(path.resolve(HERE, '../data/entity-id.schema.json'), 'utf8'));
    assert.equal(schema.properties.id.minLength, 1);
    assert.equal(isValidEntityId('p1'), true);
    assert.equal(isValidEntityId(''), false);
    assert.equal(isValidEntityId(123), false);
    assert.equal(assertEntityId('p1'), 'p1');
    assert.throws(() => assertEntityId(''), /非空字符串/);
  });
});
