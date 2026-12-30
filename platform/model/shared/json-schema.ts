/**
 * 轻量 JSON Schema（Draft 2020-12 常用子集）类型与纯函数校验器。
 * 让规范模型中的 Props / Event Payload / ApiRequest / ApiResponse / ExternalPort 契约都是可机器校验的一等公民，
 * 不依赖任何第三方运行时库，也不执行动态代码。
 */

export type JsonSchemaType = 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';

export interface JsonSchema {
  readonly $ref?: string;
  readonly type?: JsonSchemaType | readonly JsonSchemaType[];
  readonly title?: string;
  readonly format?: string;
  readonly description?: string;
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean | JsonSchema;
  readonly items?: JsonSchema;
  readonly minItems?: number;
  readonly maxItems?: number;
  readonly enum?: readonly unknown[];
  readonly const?: unknown;
  readonly anyOf?: readonly JsonSchema[];
  readonly allOf?: readonly JsonSchema[];
  readonly oneOf?: readonly JsonSchema[];
  readonly minimum?: number;
  readonly maximum?: number;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: string;
  readonly default?: unknown;
  readonly $defs?: Readonly<Record<string, JsonSchema>>;
}

const VALID_TYPES = new Set<string>(['object', 'array', 'string', 'number', 'integer', 'boolean', 'null']);

/** 校验 JSON Schema 结构自身是否良构（可用来防止规范里写错契约）。 */
export function validateJsonSchemaShape(schema: JsonSchema, path = '$', seen = new Set<object>()): string[] {
  if (!schema || typeof schema !== 'object') return [`${path}: schema 必须是对象`];
  if (seen.has(schema)) return [];
  seen.add(schema);
  const errors: string[] = [];
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    for (const t of types) {
      if (!VALID_TYPES.has(t)) errors.push(`${path}.type: 非法类型 ${String(t)}`);
    }
  }
  if (schema.enum !== undefined && !Array.isArray(schema.enum)) errors.push(`${path}.enum 必须是数组`);
  if (schema.required !== undefined) {
    if (!Array.isArray(schema.required) || schema.required.some((r) => typeof r !== 'string')) {
      errors.push(`${path}.required 必须是字符串数组`);
    } else if (schema.properties) {
      for (const key of schema.required) {
        if (!(key in schema.properties)) errors.push(`${path}.required 字段 ${key} 不在 properties 中`);
      }
    }
  }
  if (schema.properties) {
    for (const [k, sub] of Object.entries(schema.properties)) {
      errors.push(...validateJsonSchemaShape(sub, `${path}.properties.${k}`, seen));
    }
  }
  if (schema.items) errors.push(...validateJsonSchemaShape(schema.items, `${path}.items`, seen));
  if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
    errors.push(...validateJsonSchemaShape(schema.additionalProperties, `${path}.additionalProperties`, seen));
  }
  for (const kw of ['anyOf', 'allOf', 'oneOf'] as const) {
    const list = schema[kw];
    if (list !== undefined) {
      if (!Array.isArray(list) || list.length === 0) errors.push(`${path}.${kw} 必须是非空数组`);
      else list.forEach((sub, i) => errors.push(...validateJsonSchemaShape(sub, `${path}.${kw}[${i}]`, seen)));
    }
  }
  seen.delete(schema);
  return errors;
}

function resolveRef(root: JsonSchema, ref: string): JsonSchema | undefined {
  if (!ref.startsWith('#/')) return undefined;
  let cur: unknown = root;
  for (const raw of ref.slice(2).split('/')) {
    const seg = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    if (!cur || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur && typeof cur === 'object' ? (cur as JsonSchema) : undefined;
}

function matchesType(value: unknown, type: JsonSchemaType): boolean {
  switch (type) {
    case 'null': return value === null;
    case 'object': return typeof value === 'object' && value !== null && !Array.isArray(value);
    case 'array': return Array.isArray(value);
    case 'string': return typeof value === 'string';
    case 'boolean': return typeof value === 'boolean';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': return typeof value === 'number' && Number.isInteger(value);
  }
}

/** 用 JSON Schema 校验一个真实业务值；返回错误描述数组（空数组表示通过）。 */
export function validateValueAgainstSchema(value: unknown, schema: JsonSchema, path = '$', root: JsonSchema = schema): string[] {
  if (schema.$ref) {
    const target = resolveRef(root, schema.$ref);
    if (!target) return [`${path}: 无法解析 $ref ${schema.$ref}`];
    return validateValueAgainstSchema(value, target, path, root);
  }
  const errors: string[] = [];
  if (schema.const !== undefined && JSON.stringify(value) !== JSON.stringify(schema.const)) {
    errors.push(`${path}: 必须等于常量 ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) {
    errors.push(`${path}: 值 ${JSON.stringify(value)} 不在枚举内`);
  }
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(value, t))) {
      return [...errors, `${path}: 期望类型 ${types.join('|')}，实际为 ${value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value}`];
    }
  }
  if (schema.anyOf && !schema.anyOf.some((s) => validateValueAgainstSchema(value, s, path, root).length === 0)) {
    errors.push(`${path}: 不满足 anyOf 任一候选`);
  }
  for (const s of schema.allOf ?? []) errors.push(...validateValueAgainstSchema(value, s, path, root));
  if (schema.oneOf) {
    const hits = schema.oneOf.filter((s) => validateValueAgainstSchema(value, s, path, root).length === 0).length;
    if (hits !== 1) errors.push(`${path}: 不满足 oneOf 恰一个候选（命中 ${hits}）`);
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: 字符串长度小于 minLength=${schema.minLength}`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${path}: 字符串长度大于 maxLength=${schema.maxLength}`);
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: 不匹配 pattern ${schema.pattern}`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: 小于 minimum=${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: 大于 maximum=${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: 数组长度小于 minItems=${schema.minItems}`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: 数组长度大于 maxItems=${schema.maxItems}`);
    if (schema.items) value.forEach((item, i) => errors.push(...validateValueAgainstSchema(item, schema.items!, `${path}[${i}]`, root)));
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const key of schema.required ?? []) {
      if (!(key in obj) || obj[key] === undefined) errors.push(`${path}.${key}: 缺少必填字段`);
    }
    for (const [k, sub] of Object.entries(schema.properties ?? {})) {
      if (k in obj && obj[k] !== undefined) errors.push(...validateValueAgainstSchema(obj[k], sub, `${path}.${k}`, root));
    }
    if (schema.additionalProperties === false && schema.properties) {
      for (const k of Object.keys(obj)) {
        if (!(k in schema.properties)) errors.push(`${path}.${k}: 存在未声明字段`);
      }
    }
  }
  return errors;
}
