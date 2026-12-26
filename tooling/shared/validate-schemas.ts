#!/usr/bin/env node
// I01 开发契约 Schema 校验器（零第三方依赖；JSON Schema 2020-12 子集，覆盖当前 D08_port 22 份 Schema 实际使用的关键字）
// 覆盖关键字：$schema/$id/title/type/required/properties/additionalProperties/items/const/enum/minItems/minProperties/minimum/pattern/minLength
// 用法：
//   node validate-schemas.ts --file <json> --schema <manifest|use-case|entity|policy>
//   node validate-schemas.ts --self-test
//   node validate-schemas.ts --ci        # 4 份 Schema 自身合法性 + fixtures/manifest.json + fixtures/use-cases.json
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SCHEMA_DIR = path.join(HERE, 'schemas');
export const FIXTURES_DIR = path.join(HERE, 'fixtures');
export const SCHEMA_NAMES = [
  'manifest', 'use-case', 'entity', 'policy',
  'kaiwu-project', 'asset', 'catalog', 'kaiwu-assets-lock', 'provenance',
  'repository-verification', 'project-registration', 'publication-decision',
  'workflow-identity', 'registration-intent-request', 'registration-intent-response',
  'registration-status', 'verification-attempt', 'catalog-sync', 'api-error',
  'github-installation-grant', 'repository-facts', 'webhook-delivery',
];
export const DRAFT = 'https://json-schema.org/draft/2020-12/schema';

/** 4 份 Schema 实际使用的全部关键字（含根元信息与注解） */
export const SUPPORTED_KEYWORDS = new Set([
  '$schema', '$id', 'title', 'description', '$comment', 'type', 'required', 'properties',
  'additionalProperties', 'items', 'const', 'enum', 'minItems', 'minProperties', 'minimum', 'pattern', 'minLength',
  'allOf', 'if', 'then',
]);
const JSON_TYPES = new Set(['object', 'array', 'string', 'number', 'integer', 'boolean', 'null']);
type JsonRecord = Record<string, unknown>;
const isPlain = (v: unknown): v is JsonRecord => v !== null && typeof v === 'object' && !Array.isArray(v);
const jsonType = (v: unknown): string => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'number' ? (Number.isInteger(v) ? 'integer' : 'number') : typeof v;
const equal = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const oa = a as JsonRecord, ob = b as JsonRecord;
  const ka = Object.keys(oa), kb = Object.keys(ob);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(ob, k) && equal(oa[k], ob[k]));
};
const q = (v: unknown): string => JSON.stringify(v);

/** 校验 Schema 文档自身结构（不依赖外部 meta-schema，严格拒绝未知关键字） */
export function validateSchemaDefinition(schema: unknown, at = '$', rootType = 'object'): string[] {
  const errors: string[] = [];
  if (typeof schema === 'boolean') return errors;
  if (!isPlain(schema)) return [`${at}：Schema 必须是对象或布尔`];
  for (const key of Object.keys(schema)) {
    if (!SUPPORTED_KEYWORDS.has(key)) errors.push(`${at}：不支持的 Schema 关键字 ${key}`);
  }
  if (at === '$') {
    if (schema.$schema !== DRAFT) errors.push(`${at}.$schema 必须为 ${DRAFT}`);
    if (typeof schema.$id !== 'string' || !schema.$id.trim()) errors.push(`${at}.$id 必须为非空字符串`);
    if (typeof schema.title !== 'string' || !schema.title.trim()) errors.push(`${at}.title 必须为非空字符串`);
    if (schema.type !== rootType) errors.push(`${at}.type 必须为 ${rootType}（开发契约根类型）`);
  } else {
    for (const k of ['$schema', '$id', 'title']) if (k in schema) errors.push(`${at}.${k} 仅允许出现在根 Schema`);
  }
  if ('type' in schema) {
    const rawTypes = schema.type;
    const types: unknown[] = Array.isArray(rawTypes) ? rawTypes : [rawTypes];
    if (!types.length || types.some((t) => typeof t !== 'string' || !JSON_TYPES.has(t))) errors.push(`${at}.type 非法：${q(schema.type)}`);
  }
  if ('required' in schema) {
    const required = schema.required;
    if (!Array.isArray(required) || required.some((k) => typeof k !== 'string' || !k) || new Set(required).size !== required.length) {
      errors.push(`${at}.required 必须为无重复的非空字符串数组`);
    }
  }
  if ('properties' in schema) {
    const properties = schema.properties;
    if (!isPlain(properties)) errors.push(`${at}.properties 必须是对象`);
    else for (const [k, sub] of Object.entries(properties)) errors.push(...validateSchemaDefinition(sub, `${at}.properties.${k}`));
  }
  if ('items' in schema) errors.push(...validateSchemaDefinition(schema.items, `${at}.items`));
  if ('allOf' in schema) {
    const allOf = schema.allOf;
    if (!Array.isArray(allOf) || allOf.length === 0) errors.push(`${at}.allOf 必须为非空 Schema 数组`);
    else allOf.forEach((sub, i) => errors.push(...validateSchemaDefinition(sub, `${at}.allOf[${i}]`)));
  }
  for (const key of ['if', 'then'] as const) {
    if (key in schema) errors.push(...validateSchemaDefinition(schema[key], `${at}.${key}`));
  }
  if ('additionalProperties' in schema && typeof schema.additionalProperties !== 'boolean') {
    errors.push(...validateSchemaDefinition(schema.additionalProperties, `${at}.additionalProperties`));
  }
  if ('enum' in schema) {
    const enumValues = schema.enum;
    if (!Array.isArray(enumValues) || !enumValues.length) errors.push(`${at}.enum 必须为非空数组`);
  }
  for (const k of ['minItems', 'minLength', 'minProperties'] as const) {
    if (k in schema) {
      const value = schema[k];
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) errors.push(`${at}.${k} 必须为非负整数`);
    }
  }
  if ('minimum' in schema) {
    const minimum = schema.minimum;
    if (typeof minimum !== 'number' || !Number.isFinite(minimum)) errors.push(`${at}.minimum 必须为有限数字`);
  }
  if ('pattern' in schema) {
    const pattern = schema.pattern;
    if (typeof pattern !== 'string') errors.push(`${at}.pattern 必须为字符串`);
    else { try { new RegExp(pattern); } catch (e) { errors.push(`${at}.pattern 正则非法：${e instanceof Error ? e.message : String(e)}`); } }
  }
  return errors;
}

/** 按已支持的 JSON Schema 子集校验实例；返回错误列表（空数组＝通过） */
export function validate(instance: unknown, schema: unknown, at = '$'): string[] {
  if (schema === true) return [];
  if (schema === false) return [`${at}：此位置不允许任何值`];
  if (!isPlain(schema)) throw new Error(`非法 Schema 节点：${at}`);
  for (const key of Object.keys(schema)) {
    if (!SUPPORTED_KEYWORDS.has(key)) throw new Error(`不支持的 Schema 关键字：${key}（${at}）`);
  }
  const errors: string[] = [];
  const t = jsonType(instance);
  if ('type' in schema) {
    const rawTypes = schema.type;
    const allowed: unknown[] = Array.isArray(rawTypes) ? rawTypes : [rawTypes];
    const ok = allowed.some((a) => a === t || (a === 'number' && t === 'integer'));
    if (!ok) errors.push(`${at}：期望类型 ${allowed.join('|')}，实际 ${t}`);
  }
  if ('const' in schema && !equal(instance, schema.const)) errors.push(`${at}：必须等于 ${q(schema.const)}，实际 ${q(instance)}`);
  if ('enum' in schema) {
    const enumValues = schema.enum;
    if (!Array.isArray(enumValues)) throw new Error(`非法 Schema enum：${at}`);
    if (!enumValues.some((v) => equal(instance, v))) errors.push(`${at}：值 ${q(instance)} 不在枚举 ${q(schema.enum)} 内`);
  }
  if ('minLength' in schema && typeof instance === 'string') {
    const minLength = schema.minLength;
    if (typeof minLength === 'number' && Array.from(instance).length < minLength) {
      errors.push(`${at}：字符串长度不足 ${minLength}`);
    }
  }
  if ('pattern' in schema && typeof instance === 'string') {
    const pattern = schema.pattern;
    if (typeof pattern === 'string' && !new RegExp(pattern).test(instance)) {
      errors.push(`${at}：${q(instance)} 不匹配模式 ${pattern}`);
    }
  }
  if ('minimum' in schema && typeof instance === 'number') {
    const minimum = schema.minimum;
    if (typeof minimum === 'number' && instance < minimum) {
      errors.push(`${at}：${instance} 小于最小值 ${minimum}`);
    }
  }
  if (Array.isArray(instance)) {
    if ('minItems' in schema) {
      const minItems = schema.minItems;
      if (typeof minItems === 'number' && instance.length < minItems) errors.push(`${at}：数组长度不足 ${minItems}`);
    }
    if ('items' in schema) instance.forEach((item, i) => errors.push(...validate(item, schema.items, `${at}[${i}]`)));
  }
  if ('allOf' in schema) {
    const allOf = schema.allOf;
    if (!Array.isArray(allOf)) throw new Error(`非法 Schema allOf：${at}`);
    for (const sub of allOf) errors.push(...validate(instance, sub, at));
  }
  if ('if' in schema && 'then' in schema) {
    if (validate(instance, schema.if, at).length === 0) errors.push(...validate(instance, schema.then, at));
  }
  if (isPlain(instance)) {
    const props = isPlain(schema.properties) ? schema.properties : {};
    if ('required' in schema) {
      const required = schema.required;
      if (!Array.isArray(required)) throw new Error(`非法 Schema required：${at}`);
      for (const key of required) {
        if (typeof key === 'string' && !Object.prototype.hasOwnProperty.call(instance, key)) {
          errors.push(`${at}：缺少必填字段 ${key}`);
        }
      }
    }
    if ('minProperties' in schema) {
      const minProperties = schema.minProperties;
      if (typeof minProperties === 'number' && Object.keys(instance).length < minProperties) {
        errors.push(`${at}：对象属性数不足 ${minProperties}`);
      }
    }
    for (const [key, value] of Object.entries(instance)) {
      if (Object.prototype.hasOwnProperty.call(props, key)) errors.push(...validate(value, props[key], `${at}.${key}`));
      else if ('additionalProperties' in schema) {
        if (schema.additionalProperties === false) errors.push(`${at}：不允许额外字段 ${key}`);
        else errors.push(...validate(value, schema.additionalProperties, `${at}.${key}`));
      }
    }
  }
  return errors;
}

/** 按名称加载 4 份 Schema（拒绝路径穿越） */
export function loadSchema(name: string): JsonRecord {
  const base = String(name).replace(/\.schema\.json$/, '');
  if (!SCHEMA_NAMES.includes(base)) throw new Error(`未知 Schema：${name}（可选 ${SCHEMA_NAMES.join('|')}）`);
  const parsed: unknown = JSON.parse(fs.readFileSync(path.join(SCHEMA_DIR, `${base}.schema.json`), 'utf8'));
  if (!isPlain(parsed)) throw new Error(`Schema 文件顶层必须为对象：${name}`);
  return parsed;
}

/** fixtures/use-cases.json 是「用例绑定」数组，其 id/conflictPolicy 约束直接派生自 use-case.schema.json */
export function useCaseBindingSchema(useCaseSchema: JsonRecord = loadSchema('use-case')): JsonRecord {
  const defs = validateSchemaDefinition(useCaseSchema);
  if (defs.length) throw new Error(`use-case.schema.json 自身非法：${defs.join('；')}`);
  const useCaseProps = isPlain(useCaseSchema.properties) ? useCaseSchema.properties : {};
  return {
    $schema: DRAFT,
    $id: 'https://kaiwu.local/contracts/D08_port/use-case-binding.schema.json',
    title: 'Kaiwu Use Case Binding（fixtures/use-cases.json 样例，派生自 use-case.schema.json）',
    type: 'array',
    items: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'module', 'uses', 'conflictPolicy'],
      properties: {
        id: useCaseProps.id,
        module: { type: 'string' },
        uses: { type: 'array', minItems: 1, items: { type: 'string' } },
        conflictPolicy: useCaseProps.conflictPolicy,
      },
    },
  };
}

/** 内置自测：覆盖 4 份 Schema 实际用到的每个关键字与 Schema 自身合法性判定 */
export function selfTest(): void {
  const assert = (cond: boolean, msg: string): void => { if (!cond) throw new Error(`自测失败：${msg}`); };
  const sub = {
    type: 'object', additionalProperties: false,
    required: ['kind', 'count', 'tag', 'label', 'note'],
    properties: {
      kind: { enum: ['a', 'b'] },
      count: { type: 'integer', minimum: 1 },
      tag: { const: 'kaiwu' },
      label: { type: 'string', minLength: 3, pattern: '^[a-z]+$' },
      note: { type: ['string', 'null'] },
    },
  };
  const schema = {
    $schema: DRAFT, $id: 'self/test', title: 'self test', type: 'object',
    additionalProperties: false, required: ['id', 'items', 'map', 'subs'],
    properties: {
      id: { type: 'string', pattern: '^[a-z][a-z0-9]*(\\.[a-z0-9-]+)+$' },
      items: { type: 'array', minItems: 1, items: { type: 'string' } },
      map: { type: 'object', minProperties: 1, additionalProperties: { type: 'number', minimum: 0 } },
      subs: { type: 'array', items: sub },
    },
  };
  assert(validateSchemaDefinition(schema).length === 0, '合法 Schema 应通过');
  const firstSub = { kind: 'a', count: 2, tag: 'kaiwu', label: 'abc', note: null };
  const good = {
    id: 'order.create', items: ['a'], map: { x: 1 },
    subs: [firstSub],
  };
  assert(validate(good, schema).length === 0, '合法实例应通过');
  const badCases: Array<[unknown, string]> = [
    [{ ...good, extra: 1 }, 'additionalProperties:false'],
    [{ ...good, items: [] }, 'minItems'],
    [{ ...good, id: 'Order' }, 'pattern'],
    [{ ...good, map: {} }, 'minProperties'],
    [{ ...good, map: { x: -1 } }, 'additionalProperties schema + minimum'],
    [{ ...good, subs: [{ ...firstSub, kind: 'c' }] }, 'enum'],
    [{ ...good, subs: [{ ...firstSub, tag: 'other' }] }, 'const'],
    [{ ...good, subs: [{ ...firstSub, count: 1.5 }] }, 'integer'],
    [{ ...good, subs: [{ ...firstSub, label: 'ab' }] }, 'minLength'],
    [{ ...good, subs: [{ ...firstSub, extra: true }] }, '嵌套 additionalProperties:false'],
    [{ ...good, subs: [{ ...firstSub, count: 0 }] }, 'minimum'],
    [{ ...good, items: [1] }, 'items 元素类型'],
  ];
  for (const [inst, label] of badCases) assert(validate(inst, schema).length > 0, `应拦截 ${label}`);
  const { id, ...missing } = good;
  assert(validate(missing, schema).some((e) => e.includes('id')), 'required');
  assert(validateSchemaDefinition({ ...schema, unsupported: 1 }).some((e) => e.includes('unsupported')), '拒绝未知关键字');
  assert(validateSchemaDefinition({ ...schema, $schema: 'http://json-schema.org/draft-07/schema#' }).length > 0, '拒绝非 2020-12');
  assert(validateSchemaDefinition({ ...schema, properties: { x: { type: 'bogus' } } }).length > 0, '拒绝非法 type');
  assert(validateSchemaDefinition({ ...schema, properties: { x: { pattern: '[' } } }).length > 0, '拒绝非法 pattern');
  assert(validateSchemaDefinition({ ...schema, required: ['a', 'a'] }).length > 0, '拒绝重复 required');
  const conditional = {
    $schema: DRAFT, $id: 'self/conditional', title: 'conditional', type: 'object',
    properties: { visibility: { enum: ['public', 'private'] }, licenseSpdx: { type: 'string', minLength: 1 } },
    allOf: [{ if: { properties: { visibility: { const: 'public' } }, required: ['visibility'] }, then: { required: ['licenseSpdx'] } }],
  };
  assert(validateSchemaDefinition(conditional).length === 0, 'allOf/if/then Schema 结构合法');
  assert(validate({ visibility: 'private' }, conditional).length === 0, '条件不匹配时不执行 then');
  assert(validate({ visibility: 'public' }, conditional).some((e) => e.includes('licenseSpdx')), '条件匹配时执行 then');
  for (const name of SCHEMA_NAMES) {
    const s = loadSchema(name);
    assert(validateSchemaDefinition(s).length === 0, `${name} Schema 自身应合法`);
  }
  assert(validateSchemaDefinition(useCaseBindingSchema(), '$', 'array').length === 0, '派生绑定 Schema 自身合法');
  assert(validate([{ id: 'order.create', module: 'orders', uses: ['DocumentStore:orders'], conflictPolicy: 'server-rule' }], useCaseBindingSchema()).length === 0, '派生绑定 Schema 校验样例通过');
  console.log(`自测通过：覆盖 ${SUPPORTED_KEYWORDS.size} 个关键字、${badCases.length + 7} 个反例与 4 份 Schema 自身合法性`);
}

/** CI：校验全部 Schema 自身 + 既有 fixtures + 开发者平台契约 fixtures 与公共目录投影不变量 */
export function runCi(): boolean {
  const errors: string[] = [];
  const defs: Record<string, JsonRecord> = Object.fromEntries(SCHEMA_NAMES.map((n) => [n, loadSchema(n)]));
  for (const [n, s] of Object.entries(defs)) {
    for (const e of validateSchemaDefinition(s)) errors.push(`${n}.schema.json：${e}`);
  }
  const readFixture = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), 'utf8'));
  const manifest = readFixture('manifest.json');
  for (const e of validate(manifest, defs.manifest, 'fixtures/manifest.json')) errors.push(e);
  const bindings = readFixture('use-cases.json');
  const useCaseSchema = defs['use-case'];
  if (!useCaseSchema) throw new Error('缺少 use-case Schema');
  const bindingSchema = useCaseBindingSchema(useCaseSchema);
  if (!Array.isArray(bindings)) errors.push('fixtures/use-cases.json：顶层必须为数组');
  else {
    for (const e of validate(bindings, bindingSchema, 'fixtures/use-cases.json')) errors.push(e);
    const bindingList: unknown[] = bindings;
    const manifestRecord = isPlain(manifest) ? manifest : {};
    const declaredCases: unknown[] = Array.isArray(manifestRecord.useCases) ? manifestRecord.useCases : [];
    const declared = new Set<unknown>(declaredCases.map((u) => (isPlain(u) ? u.id : undefined)));
    const bound = new Set<unknown>(bindingList.map((u) => (isPlain(u) ? u.id : undefined)));
    for (const id of declared) if (!bound.has(id)) errors.push(`fixtures/use-cases.json：缺少 manifest 声明的用例 ${id}`);
    for (const id of bound) if (!declared.has(id)) errors.push(`fixtures/use-cases.json：用例 ${id} 未在 manifest 中声明`);
  }
  /* 开发者平台契约 fixtures 与公共目录投影（Private 不进入产物 / Public opt-in 可索引） */
  const dp = path.join(FIXTURES_DIR, 'developer-platform');
  const validateJsonDir = (sub: string, schemaName: string): number => {
    if (!fs.existsSync(path.join(dp, sub))) { errors.push(`缺失 fixtures 目录：developer-platform/${sub}`); return 0; }
    const files = fs.readdirSync(path.join(dp, sub)).filter((f) => f.endsWith('.json')).sort();
    for (const f of files) {
      const inst = readFixture(path.join('developer-platform', sub, f));
      for (const e of validate(inst, defs[schemaName], `developer-platform/${sub}/${f}`)) errors.push(e);
    }
    return files.length;
  };
  const counts = {
    projects: validateJsonDir('projects', 'kaiwu-project'),
    locks: validateJsonDir('locks', 'kaiwu-assets-lock'),
    provenance: validateJsonDir('provenance', 'provenance'),
  };
  /* 阶段 1.1：独立登记/核验契约 fixtures 仅存于测试专用目录，显式注入 */
  const trustFixtures = path.resolve(HERE, '../public-catalog/test-fixtures');
  const validateTrustDir = (sub: string, schemaName: string): number => {
    if (!fs.existsSync(path.join(trustFixtures, sub))) { errors.push(`缺失测试 fixtures 目录：test-fixtures/${sub}`); return 0; }
    const files = fs.readdirSync(path.join(trustFixtures, sub)).filter((f) => f.endsWith('.json')).sort();
    for (const f of files) {
      const inst: unknown = JSON.parse(fs.readFileSync(path.join(trustFixtures, sub, f), 'utf8'));
      for (const e of validate(inst, defs[schemaName], `test-fixtures/${sub}/${f}`)) errors.push(e);
    }
    return files.length;
  };
  const trustCounts = {
    registrations: validateTrustDir('registrations', 'project-registration'),
    verifications: validateTrustDir('verifications', 'repository-verification'),
  };
  /* 阶段 2.0：10 份机器可读契约正例 fixtures（负例/边界在模拟器测试中验证） */
  const stage2Dir = path.join(dp, 'stage2');
  const stage2Schemas = SCHEMA_NAMES.slice(-10);
  if (!fs.existsSync(stage2Dir)) errors.push(`缺失阶段 2.0 fixtures 目录：developer-platform/stage2`);
  else {
    for (const name of stage2Schemas) {
      const file = path.join(stage2Dir, `${name}.json`);
      if (!fs.existsSync(file)) { errors.push(`缺失阶段 2.0 fixture：stage2/${name}.json`); continue; }
      const inst = readFixture(path.join('developer-platform', 'stage2', `${name}.json`));
      for (const e of validate(inst, defs[name], `stage2/${name}.json`)) errors.push(e);
    }
  }
  const builder = path.resolve(HERE, '../public-catalog/build.ts');
  if (!fs.existsSync(builder)) errors.push('缺失公共目录构建器：tooling/public-catalog/build.ts');
  else {
    const r = spawnSync(process.execPath, [builder, '--check', '--fixtures', dp, '--preview-test-adapter', trustFixtures], { encoding: 'utf8', timeout: 30000 });
    if (r.status !== 0) errors.push(`公共目录投影校验未通过：${String(r.stderr || r.stdout).trim()}`);
  }
  if (errors.length) {
    console.error(`✗ Schema 与样例校验未通过（${errors.length} 项）：\n- ` + errors.join('\n- '));
    return false;
  }
  const bindingCount = Array.isArray(bindings) ? bindings.length : 0;
  console.log(`Schema 与样例校验通过：${SCHEMA_NAMES.length} 份 Schema 自身合法；fixtures/manifest.json 与 fixtures/use-cases.json（${bindingCount} 条用例绑定）全部符合契约；开发者平台 fixtures（${counts.projects} 声明 / ${counts.locks} 消费锁 / ${counts.provenance} 副本凭证）与测试专用登记/核验 fixtures（${trustCounts.registrations} 登记 / ${trustCounts.verifications} 核验）及公共目录投影校验通过`);
  return true;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  const opt: { file?: string; schema?: string; selfTest?: boolean; ci?: boolean } = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === undefined) continue;
    const next = argv[i + 1];
    if (arg === '--file' && next) { opt.file = next; i += 1; }
    else if (arg === '--schema' && next) { opt.schema = next; i += 1; }
    else if (arg === '--self-test') opt.selfTest = true;
    else if (arg === '--ci') opt.ci = true;
    else if (arg === '--help' || arg === '-h') {
      console.log('用法：node validate-schemas.ts [--file <json> --schema <manifest|use-case|entity|policy> | --self-test | --ci]');
      process.exit(0);
    } else { console.error(`未知参数：${arg}`); process.exit(2); }
  }
  try {
    if (opt.selfTest) selfTest();
    if (opt.ci && !runCi()) process.exitCode = 1;
    if (opt.file || opt.schema) {
      if (!opt.file || !opt.schema) { console.error('--file 与 --schema 必须同时提供'); process.exit(2); }
      const schema = loadSchema(opt.schema);
      const defs = validateSchemaDefinition(schema);
      if (defs.length) { console.error('Schema 自身非法：\n- ' + defs.join('\n- ')); process.exit(1); }
      const instance: unknown = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), opt.file), 'utf8'));
      const errors = validate(instance, schema, path.basename(opt.file));
      if (errors.length) { console.error(`✗ ${opt.file} 不符合 ${opt.schema} Schema：\n- ` + errors.join('\n- ')); process.exitCode = 1; }
      else console.log(`✓ ${opt.file} 符合 ${opt.schema}.schema.json`);
    }
    if (!opt.selfTest && !opt.ci && !opt.file && !opt.schema) { console.error('请指定 --file/--schema、--self-test 或 --ci（--help 查看用法）'); process.exit(2); }
  } catch (e) { console.error(`✗ ${e instanceof Error ? e.message : String(e)}`); process.exitCode = 1; }
}
