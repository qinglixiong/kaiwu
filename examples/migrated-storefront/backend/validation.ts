/** 契约 JSON Schema 驱动的轻量校验（后端自有实现，不与前端共享）。 */
import type { JsonSchema, SchemaRule } from './types.d.ts';

function trim(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function checkRule(key: string, value: unknown, rule: SchemaRule): string | null {
  if (rule.type === 'string') {
    if (typeof value !== 'string') return `${key} 必须是字符串`;
    const text = value.trim();
    if (rule.minLength !== undefined && text.length < rule.minLength) return `${key} 不能为空`;
    if (rule.maxLength !== undefined && text.length > rule.maxLength) return `${key} 不能超过 ${rule.maxLength} 字`;
    if (rule.enum && !rule.enum.includes(value)) return `${key} 必须是 ${rule.enum.join(' / ')} 之一`;
    return null;
  }
  if (rule.type === 'number' || rule.type === 'integer') {
    const num = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(num)) return `${key} 需为有效数字`;
    if (rule.type === 'integer' && !Number.isInteger(num)) return `${key} 需为整数`;
    if (rule.minimum !== undefined && num < rule.minimum) return `${key} 需为不小于 ${rule.minimum} 的数字`;
    return null;
  }
  return null;
}

export function validateBody(schema: JsonSchema, input: unknown): string | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return '请求体必须是对象';
  const record = input as Record<string, unknown>;
  const props = schema.properties ?? {};
  if (schema.additionalProperties === false) {
    for (const key of Object.keys(record)) {
      if (!(key in props)) return `未声明字段：${key}`;
    }
  }
  for (const key of schema.required ?? []) {
    if (!(key in record) || trim(record[key]) === '' || record[key] === null || record[key] === undefined) {
      return `缺少必填字段：${key}`;
    }
  }
  for (const [key, rule] of Object.entries(props)) {
    if (!(key in record) || record[key] === undefined) continue;
    const problem = checkRule(key, record[key], rule);
    if (problem) return problem;
  }
  return null;
}
