/**
 * 随包零依赖 JSON Schema 校验器 + 项目上下文 kaiwu.project-context/1 校验辅助。
 * 支持 schema 子集：type / const / enum / pattern / minLength / maxLength / minimum / maximum /
 * minItems / maxItems / uniqueItems / items / properties / required / additionalProperties / minProperties / $ref(#/$defs/*)。
 * 路径存在性、模块图、命令 argv、能力副本等语义校验在 admission.ts / validate-v2.ts / checks.ts 完成。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type JsonSchema = Record<string, unknown>;

function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

function matchesType(value: unknown, expected: string): boolean {
  const actual = typeOf(value);
  if (expected === 'number') return actual === 'number' || actual === 'integer';
  if (expected === 'integer') return actual === 'integer';
  return actual === expected;
}

function resolveRef(root: JsonSchema, ref: string): JsonSchema {
  if (!ref.startsWith('#/')) throw new Error('仅支持本地 $ref：' + ref);
  let cursor: unknown = root;
  for (const raw of ref.slice(2).split('/')) {
    const key = raw.replaceAll('~1', '/').replaceAll('~0', '~');
    if (cursor === null || typeof cursor !== 'object' || !(key in (cursor as Record<string, unknown>))) {
      throw new Error('无法解析 $ref：' + ref);
    }
    cursor = (cursor as Record<string, unknown>)[key];
  }
  if (cursor === null || typeof cursor !== 'object') throw new Error('$ref 目标不是 schema：' + ref);
  return cursor as JsonSchema;
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function validateSchema(value: unknown, schema: JsonSchema, root: JsonSchema = schema, at = '$'): string[] {
  const errors: string[] = [];
  let effective = schema;
  if (typeof effective.$ref === 'string') effective = resolveRef(root, effective.$ref);

  if (typeof effective.type === 'string' && !matchesType(value, effective.type)) {
    errors.push(`${at} 类型错误：期望 ${effective.type}，实际 ${typeOf(value)}`);
    return errors;
  }
  if ('const' in effective && !sameJson(value, effective.const)) {
    errors.push(`${at} 必须等于 ${JSON.stringify(effective.const)}`);
  }
  if (Array.isArray(effective.enum) && !effective.enum.some((item) => sameJson(item, value))) {
    errors.push(`${at} 取值不在允许枚举中：${JSON.stringify(value)}`);
  }

  if (typeof value === 'string') {
    if (typeof effective.minLength === 'number' && value.length < effective.minLength) {
      errors.push(`${at} 长度小于 ${effective.minLength}`);
    }
    if (typeof effective.maxLength === 'number' && value.length > effective.maxLength) {
      errors.push(`${at} 长度超过 ${effective.maxLength}`);
    }
    if (typeof effective.pattern === 'string') {
      const re = new RegExp(effective.pattern);
      if (!re.test(value)) errors.push(`${at} 不匹配模式 ${effective.pattern}`);
    }
  }

  if (typeof value === 'number') {
    if (typeof effective.minimum === 'number' && value < effective.minimum) errors.push(`${at} 小于最小值 ${effective.minimum}`);
    if (typeof effective.maximum === 'number' && value > effective.maximum) errors.push(`${at} 大于最大值 ${effective.maximum}`);
  }

  if (Array.isArray(value)) {
    if (typeof effective.minItems === 'number' && value.length < effective.minItems) errors.push(`${at} 至少需要 ${effective.minItems} 项`);
    if (typeof effective.maxItems === 'number' && value.length > effective.maxItems) errors.push(`${at} 最多允许 ${effective.maxItems} 项`);
    if (effective.uniqueItems === true) {
      const seen = new Set<string>();
      for (const item of value) {
        const key = JSON.stringify(item);
        if (seen.has(key)) { errors.push(`${at} 存在重复项：${key}`); break; }
        seen.add(key);
      }
    }
    if (effective.items && typeof effective.items === 'object') {
      const itemSchema = effective.items as JsonSchema;
      value.forEach((item, index) => errors.push(...validateSchema(item, itemSchema, root, `${at}[${index}]`)));
    }
  }

  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    const props = (effective.properties && typeof effective.properties === 'object'
      ? effective.properties as Record<string, JsonSchema>
      : {});
    if (Array.isArray(effective.required)) {
      for (const key of effective.required as string[]) {
        if (!Object.hasOwn(obj, key)) errors.push(`${at} 缺少必填字段：${key}`);
      }
    }
    if (typeof effective.minProperties === 'number' && Object.keys(obj).length < effective.minProperties) {
      errors.push(`${at} 至少需要 ${effective.minProperties} 个字段`);
    }
    for (const [key, child] of Object.entries(obj)) {
      if (Object.hasOwn(props, key)) {
        errors.push(...validateSchema(child, props[key] as JsonSchema, root, `${at}.${key}`));
      } else if (effective.additionalProperties === false) {
        errors.push(`${at} 不允许未知字段：${key}`);
      } else if (effective.additionalProperties && typeof effective.additionalProperties === 'object') {
        errors.push(...validateSchema(child, effective.additionalProperties as JsonSchema, root, `${at}.${key}`));
      }
    }
  }
  return errors;
}

/* ---------- 项目上下文 kaiwu.project-context/1 ---------- */

export const PROJECT_CONTEXT_SCHEMA_ID = 'kaiwu.project-context/1';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONTEXT_SCHEMA_PATH = path.resolve(HERE, '../data/project-context.schema.json');

let cachedSchema: JsonSchema | null = null;

export function loadProjectContextSchema(): JsonSchema {
  if (!cachedSchema) cachedSchema = JSON.parse(fs.readFileSync(CONTEXT_SCHEMA_PATH, 'utf8')) as JsonSchema;
  return cachedSchema;
}

export interface ProjectContextValidation {
  ok: boolean;
  errors: string[];
  entries: number;
  acceptance: number;
  evidence: number;
}

function contextSemanticErrors(value: Record<string, unknown>): string[] {
  const errors: string[] = [];
  const entries = Array.isArray(value.entries) ? value.entries as Array<Record<string, unknown>> : [];
  const ids = new Set<string>();
  for (const entry of entries) {
    const id = typeof entry.id === 'string' ? entry.id : '';
    if (ids.has(id)) errors.push(`上下文条目 id 重复：${id}`);
    ids.add(id);
    if (entry.kind === 'approved-decision') {
      if (typeof entry.approvedBy !== 'string' || !entry.approvedBy.trim()) errors.push(`已批准决策必须记录 approvedBy：${id}`);
      if (entry.status !== 'approved' && entry.status !== 'superseded') errors.push(`已批准决策的 status 必须为 approved 或 superseded：${id}`);
    }
    if ((entry.kind === 'ai-suggestion' || entry.kind === 'assumption') && entry.status === 'approved') {
      errors.push(`${entry.kind} 不得标记为 approved；用户批准后应改为 approved-decision 并记录 approvedBy：${id}`);
    }
  }
  const acceptance = Array.isArray(value.acceptance) ? value.acceptance as Array<Record<string, unknown>> : [];
  const acceptanceIds = new Set<string>();
  for (const item of acceptance) {
    const id = typeof item.id === 'string' ? item.id : '';
    if (acceptanceIds.has(id)) errors.push(`验收项 id 重复：${id}`);
    acceptanceIds.add(id);
  }
  return errors;
}

export function validateProjectContext(value: unknown, expectedProjectId?: string): ProjectContextValidation {
  const errors = validateSchema(value, loadProjectContextSchema());
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (expectedProjectId && obj.projectId !== expectedProjectId) {
      errors.push(`项目上下文 projectId 与产品声明不一致：${String(obj.projectId)} ≠ ${expectedProjectId}`);
    }
    errors.push(...contextSemanticErrors(obj));
  }
  const record = value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {
    ok: errors.length === 0,
    errors,
    entries: Array.isArray(record.entries) ? record.entries.length : 0,
    acceptance: Array.isArray(record.acceptance) ? record.acceptance.length : 0,
    evidence: Array.isArray(record.evidence) ? record.evidence.length : 0,
  };
}

export function readProjectContext(root: string, relativePath: string): { path: string; value: unknown; validation: ProjectContextValidation } {
  const abs = path.resolve(root, relativePath);
  let value: unknown;
  try {
    value = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (error) {
    return {
      path: relativePath,
      value: null,
      validation: { ok: false, errors: [`项目上下文无法读取或 JSON 无效：${relativePath}（${error instanceof Error ? error.message : String(error)}）`], entries: 0, acceptance: 0, evidence: 0 },
    };
  }
  return { path: relativePath, value, validation: validateProjectContext(value) };
}