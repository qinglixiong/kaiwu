/**
 * G06 Agent 与工具编排层 · 工具参数校验（JSON Schema 常用子集，零依赖）
 * 支持：type(object/array/string/number/integer/boolean/null)、required、properties、additionalProperties(含 false)、
 *       enum、minimum、maximum、minLength、maxLength、minItems、maxItems、items。
 * 权威来源：OpenAI Function calling 工具定义（parameters 为 JSON Schema，strict 模式要求 additionalProperties:false 且全部字段 required）。
 */
import { AgentError } from './errors.mjs';

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

function typeMatches(expected, value) {
  const actual = typeOf(value);
  if (expected === 'number') return actual === 'number' || actual === 'integer';
  return actual === expected;
}

function check(schema, value, path, errors) {
  if (!schema || typeof schema !== 'object') return;
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => typeMatches(t, value))) {
      errors.push({ path, message: `期望类型 ${types.join('|')}，实际 ${typeOf(value)}` });
      return;
    }
  }
  if (schema.enum !== undefined && Array.isArray(schema.enum) && !schema.enum.some((e) => Object.is(e, value))) {
    errors.push({ path, message: `不在允许取值内：${JSON.stringify(schema.enum)}` });
  }
  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) errors.push({ path, message: `小于最小值 ${schema.minimum}` });
    if (typeof schema.maximum === 'number' && value > schema.maximum) errors.push({ path, message: `大于最大值 ${schema.maximum}` });
  }
  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) errors.push({ path, message: `长度小于 ${schema.minLength}` });
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) errors.push({ path, message: `长度大于 ${schema.maxLength}` });
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) errors.push({ path, message: `元素个数小于 ${schema.minItems}` });
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) errors.push({ path, message: `元素个数大于 ${schema.maxItems}` });
    if (schema.items && typeof schema.items === 'object') {
      value.forEach((item, i) => check(schema.items, item, `${path}[${i}]`, errors));
    }
  }
  if (typeOf(value) === 'object') {
    const props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    if (Array.isArray(schema.required)) {
      for (const key of schema.required) {
        if (!(key in value)) errors.push({ path: path ? `${path}.${key}` : key, message: '必填字段缺失' });
      }
    }
    for (const key of Object.keys(value)) {
      if (key in props) {
        check(props[key], value[key], path ? `${path}.${key}` : key, errors);
      } else if (schema.additionalProperties === false) {
        errors.push({ path: path ? `${path}.${key}` : key, message: '不允许的额外字段' });
      }
    }
  }
}

/**
 * @returns {{ valid: boolean, errors: Array<{ path: string, message: string }> }}
 */
export function validateArgs(schema, value) {
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) {
    throw new AgentError('INVALID_ARGUMENT', '参数 schema 必须是对象');
  }
  const errors = [];
  check(schema, value, '', errors);
  return { valid: errors.length === 0, errors };
}

/** 校验不通过时抛 ARGS_INVALID（details.errors 带全部违规明细）。 */
export function assertArgs(schema, value, context = '') {
  const res = validateArgs(schema, value);
  if (!res.valid) {
    const summary = res.errors.map((e) => `${e.path || '(root)'}: ${e.message}`).join('; ');
    throw new AgentError('ARGS_INVALID', `${context ? `${context} ` : ''}参数校验失败：${summary}`, { errors: res.errors });
  }
  return value;
}
