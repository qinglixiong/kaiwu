/**
 * D08 端口 · capability-declaration.schema.json 单测
 * 正例过、坏例红。层内自包含最小校验子集，口径与门禁共享 schema-lite
 * （governance/J03_rules/门禁/lib/schema-lite.mjs）一致；共享校验器由门禁/I03 契约测试复用。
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

/** 与 schema-lite 同口径的最小校验：type/const/enum/required/properties/additionalProperties/items/minLength/pattern。 */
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

const valid = {
  schema: 'd08/capability-declaration@1',
  adapter: 'sqlite',
  port: 'data-source',
  requires: { persistentFs: true, outboundHttp: false, websocket: false, browser: false },
  limits: ['值上限受平台约束'],
  contractTest: { path: 'platform/data/E04_persistence/tests/sql-adapters.test.mjs', suite: 'sqlite' },
  status: 'verified',
};

test('schema 文档自身：JSON Schema 2020-12 对象，必填字段齐全', () => {
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(schema.type, 'object');
  for (const key of ['schema', 'adapter', 'port', 'requires', 'limits', 'contractTest', 'status']) {
    assert.ok(schema.required.includes(key), `schema.required 应含 ${key}`);
  }
});

test('合法声明通过校验（无错误）', () => {
  assert.deepEqual(localValidate(valid, schema), []);
});

test('坏例：缺必填键被拒', () => {
  const bad = { ...valid };
  delete bad.adapter;
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('缺少必填键 adapter')), errs.join('\n'));
});

test('坏例：status 枚举外取值被拒', () => {
  const bad = { ...valid, status: 'beta' };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('不在允许取值内')), errs.join('\n'));
});

test('坏例：未知顶层键被拒', () => {
  const bad = { ...valid, unknown: 1 };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('不允许的键 unknown')), errs.join('\n'));
});

test('坏例：adapter/port 须匹配 kebab-case', () => {
  const badAdapter = { ...valid, adapter: 'SQLite' };
  assert.ok(localValidate(badAdapter, schema).some((e) => e.includes('不匹配')), '大写适配器键应被拒');
  const badPort = { ...valid, port: 'data_source' };
  assert.ok(localValidate(badPort, schema).some((e) => e.includes('不匹配')), '下划线端口名应被拒');
});

test('坏例：requires 值必须为布尔', () => {
  const bad = { ...valid, requires: { persistentFs: 'yes' } };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('类型应为 boolean')), errs.join('\n'));
});

test('坏例：contractTest 只允许 path/suite，缺 path 被拒', () => {
  const bad = { ...valid, contractTest: { suite: 'sqlite', extra: 1 } };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('不允许的键 extra')), errs.join('\n'));
  const noPath = { ...valid, contractTest: { suite: 'sqlite' } };
  assert.ok(localValidate(noPath, schema).some((e) => e.includes('缺少必填键 path')), '缺 path 应被拒');
});

test('坏例：limits 项必须为非空字符串', () => {
  const bad = { ...valid, limits: ['ok', 42] };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('类型应为 string')), errs.join('\n'));
  const empty = { ...valid, limits: [''] };
  assert.ok(localValidate(empty, schema).some((e) => e.includes('长度不足')), '空字符串限制项应被拒');
});

test('坏例：schema 标识不符被拒', () => {
  const bad = { ...valid, schema: 'd08/other@1' };
  const errs = localValidate(bad, schema);
  assert.ok(errs.some((e) => e.includes('必须是')), errs.join('\n'));
});
