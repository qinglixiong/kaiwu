/**
 * D08 端口 · capability-declaration.schema.json 单测（实例级 @2）
 * 正例过、坏例红。层内自包含最小校验子集，口径与门禁共享 schema-lite
 * （governance/J03_rules/门禁/lib/schema-lite.mjs）一致；本层测试不反向 import J03。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.join(here, '..', 'contracts', 'capability-declaration.schema.json');
const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));

const typeOf = (v) => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
};

/** 与 schema-lite 同口径的最小校验：type/const/enum/required/properties/additionalProperties/items/minItems/minLength/pattern。 */
function localValidate(data, s, root = s, at = '$') {
  const errs = [];
  if (!s || typeof s !== 'object') return errs;

  if (s.const !== undefined && data !== s.const) errs.push(`${at}: 必须是 ${JSON.stringify(s.const)}`);
  if (s.enum && !s.enum.includes(data)) errs.push(`${at}: 不在允许取值内（${s.enum.join(' / ')}）`);

  if (s.type) {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    if (!types.includes(typeOf(data))) errs.push(`${at}: 类型应为 ${types.join('|')}，实际 ${typeOf(data)}`);
  }

  if (typeOf(data) === 'string') {
    if (s.minLength && data.length < s.minLength) errs.push(`${at}: 长度不足 ${s.minLength}`);
    if (s.pattern && !new RegExp(s.pattern).test(data)) errs.push(`${at}: 不匹配 ${s.pattern}`);
  }

  if (typeOf(data) === 'array') {
    if (s.minItems && data.length < s.minItems) errs.push(`${at}: 至少 ${s.minItems} 项`);
    if (s.items) data.forEach((v, i) => errs.push(...localValidate(v, s.items, root, `${at}[${i}]`)));
  }

  if (typeOf(data) === 'object') {
    const keys = Object.keys(data);
    for (const k of s.required || []) if (!(k in data)) errs.push(`${at}: 缺少必填键 ${k}`);
    for (const k of keys) {
      const sub = (s.properties || {})[k];
      if (sub) errs.push(...localValidate(data[k], sub, root, `${at}.${k}`));
      else if (s.additionalProperties === false) errs.push(`${at}: 不允许的键 ${k}`);
      else if (s.additionalProperties && typeof s.additionalProperties === 'object') {
        errs.push(...localValidate(data[k], s.additionalProperties, root, `${at}.${k}`));
      }
    }
  }
  return errs;
}

/** 语义校验：同一声明内 adapter 实例键不得重复。 */
function duplicateAdapterIds(data) {
  const ids = (data.instances || []).map((i) => i && i.adapter);
  const seen = new Set();
  const dup = [];
  for (const id of ids) {
    if (id === undefined) continue;
    if (seen.has(id)) dup.push(id);
    seen.add(id);
  }
  return dup;
}

const valid = {
  schema: 'd08/capability-declaration@2',
  instances: [
    {
      adapter: 'local',
      port: 'store',
      kind: 'primary',
      engine: 'indexeddb',
      requires: { browser: true },
      tags: ['writable', 'browser-local'],
      limits: { runtime: '浏览器原生 IndexedDB' },
      contractTest: { path: 'platform/data/E04_persistence/tests/data-source-contract.test.mjs', suite: 'local' },
      status: 'verified',
    },
    {
      adapter: 'memory',
      port: 'auth',
      kind: 'identity-provider',
      engine: 'memory',
      requires: {},
      tags: ['local-password', 'session'],
      limits: ['内存会话/账号，进程结束即失'],
      contractTest: { path: 'platform/iam/F04_auth/tests/auth-contract.test.mjs' },
      status: 'verified',
    },
  ],
};

test('schema 文档自身：JSON Schema 2020-12 对象，必填字段齐全', () => {
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(schema.type, 'object');
  for (const key of ['schema', 'instances']) {
    assert.ok(schema.required.includes(key), `schema.required 应含 ${key}`);
  }
  const instanceSchema = schema.properties.instances.items;
  for (const key of ['adapter', 'port', 'kind', 'requires', 'tags', 'status']) {
    assert.ok(instanceSchema.required.includes(key), `实例 required 应含 ${key}`);
  }
});

test('合法声明通过校验（无错误，无重复实例键）', () => {
  assert.deepEqual(localValidate(valid, schema), []);
  assert.deepEqual(duplicateAdapterIds(valid), []);
});

test('坏例：实例缺 kind 被拒', () => {
  const bad = {
    schema: 'd08/capability-declaration@2',
    instances: [{ ...valid.instances[0] }],
  };
  delete bad.instances[0].kind;
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('缺少必填键 kind')), errs.join('\n'));
});

test('坏例：status 枚举外取值被拒', () => {
  const bad = { ...valid, instances: [{ ...valid.instances[0], status: 'beta' }] };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('不在允许取值内')), errs.join('\n'));
});

test('坏例：未知顶层键被拒', () => {
  const bad = { ...valid, unknown: 1 };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('不允许的键 unknown')), errs.join('\n'));
});

test('坏例：port / kind 枚举外取值被拒', () => {
  const badPort = { ...valid, instances: [{ ...valid.instances[0], port: 'cache' }] };
  assert.ok(localValidate(badPort, schema).some((e) => e.includes('不在允许取值内')), '非法 port 应被拒');
  const badKind = { ...valid, instances: [{ ...valid.instances[0], kind: 'replica-primary' }] };
  assert.ok(localValidate(badKind, schema).some((e) => e.includes('不在允许取值内')), '非法 kind 应被拒');
});

test('坏例：adapter 须匹配 kebab-case', () => {
  const bad = { ...valid, instances: [{ ...valid.instances[0], adapter: 'SQLite' }] };
  assert.ok(localValidate(bad, schema).some((e) => e.includes('不匹配')), '大写实例键应被拒');
});

test('坏例：requires 值必须为布尔', () => {
  const bad = {
    ...valid,
    instances: [{ ...valid.instances[0], requires: { persistentFs: 'yes' } }],
  };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('类型应为 boolean')), errs.join('\n'));
});

test('坏例：requires 未知能力键被拒', () => {
  const bad = {
    ...valid,
    instances: [{ ...valid.instances[0], requires: { gpu: true } }],
  };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('不允许的键 gpu')), errs.join('\n'));
});

test('坏例：多实例重复 adapter 键被拒', () => {
  const bad = {
    schema: 'd08/capability-declaration@2',
    instances: [valid.instances[0], { ...valid.instances[0], port: 'store' }],
  };
  assert.deepEqual(duplicateAdapterIds(bad), ['local']);
  assert.ok(duplicateAdapterIds(bad).length > 0, '重复实例键应被语义校验拦下');
});

test('坏例：contractTest 只允许 path/suite，缺 path 被拒', () => {
  const bad = {
    ...valid,
    instances: [{ ...valid.instances[0], contractTest: { suite: 'local', extra: 1 } }],
  };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('不允许的键 extra')), errs.join('\n'));
  const noPath = {
    ...valid,
    instances: [{ ...valid.instances[0], contractTest: { suite: 'local' } }],
  };
  assert.ok(localValidate(noPath, schema).some((e) => e.includes('缺少必填键 path')), '缺 path 应被拒');
});

test('坏例：limits 数组项必须为非空字符串', () => {
  const bad = {
    ...valid,
    instances: [{ ...valid.instances[0], limits: ['ok', 42] }],
  };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('类型应为 string')), errs.join('\n'));
  const empty = {
    ...valid,
    instances: [{ ...valid.instances[0], limits: [''] }],
  };
  assert.ok(localValidate(empty, schema).some((e) => e.includes('长度不足')), '空字符串限制项应被拒');
});

test('坏例：instances 空数组被拒', () => {
  const bad = { schema: 'd08/capability-declaration@2', instances: [] };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('至少 1 项')), errs.join('\n'));
});

test('坏例：schema 标识不符被拒', () => {
  const bad = { ...valid, schema: 'd08/capability-declaration@1' };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('必须是')), errs.join('\n'));
});
