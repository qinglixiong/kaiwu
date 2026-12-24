/** 契约声明驱动的轻量输入校验（只读取 contracts/*.json，无运行时契约逻辑共享）。 */
import userSchema from '../contracts/user.schema.json' with { type: 'json' };
import roleSchema from '../contracts/role.schema.json' with { type: 'json' };
import type { ErrorCode } from '../contracts/types.d.ts';

export interface ValidationResult {
  code?: ErrorCode;
  message?: string;
}

export function validateSchema(schema: { required?: string[]; properties?: Record<string, { type?: string; enum?: unknown[]; minLength?: number; maxLength?: number }> }, body: unknown): ValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { code: 'VALIDATION_FAILED', message: '请求体必须是对象' };
  const record = body as Record<string, unknown>;
  for (const key of schema.required ?? []) {
    if (record[key] === undefined || record[key] === null || record[key] === '') return { code: 'VALIDATION_FAILED', message: `缺少必填字段：${key}` };
  }
  for (const [key, spec] of Object.entries(schema.properties ?? {})) {
    const value = record[key];
    if (value === undefined) continue;
    if (spec.type === 'string' && typeof value !== 'string') return { code: 'VALIDATION_FAILED', message: `${key} 必须是字符串` };
    if (typeof value === 'string') {
      if (spec.minLength !== undefined && value.length < spec.minLength) return { code: 'VALIDATION_FAILED', message: `${key} 过短` };
      if (spec.maxLength !== undefined && value.length > spec.maxLength) return { code: 'VALIDATION_FAILED', message: `${key} 过长` };
    }
    if (spec.enum && !spec.enum.includes(value)) return { code: 'VALIDATION_FAILED', message: `${key} 不在允许集合中` };
  }
  return {};
}

export const validateUser = (body: unknown): ValidationResult => validateSchema(userSchema, body);
export const validateRole = (body: unknown): ValidationResult => validateSchema(roleSchema, body);
