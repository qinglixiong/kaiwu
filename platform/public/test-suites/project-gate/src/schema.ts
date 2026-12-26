/**
 * 随包零依赖 JSON Schema 校验器 + 项目上下文 kaiwu.project-context/1 校验辅助。
 *
 * 支持 schema 子集：type / const / enum / pattern / format(uuid) / minLength / maxLength / minimum / maximum /
 * minItems / maxItems / uniqueItems / items / properties / required / additionalProperties(both forms) /
 * propertyNames / minProperties / oneOf / allOf / if-then / $ref（本地 `#/$defs/*` 与跨文档 `urn:...#/$defs/*`）。
 *
 * 跨文档解析通过 `SchemaRegistry`（$id → schema）完成，用于随包冻结的 S03 校验核心
 * （`data/schemas/project.schema.json` + `data/schemas/common.schema.json`，与
 * `platform/public/contracts/project-model/schemas/` 保持逐字节一致，由平台测试守护）。
 * 路径存在性、模块图、命令 argv、能力副本等语义校验在 admission.ts / declaration.ts / checks.ts 完成。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type JsonSchema = Record<string, unknown>;
/** `$id` → schema 的跨文档引用表。 */
export type SchemaRegistry = Record<string, JsonSchema>;

interface ResolvedSchema {
  schema: JsonSchema;
  documentRoot: JsonSchema;
}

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

function pointerGet(document: JsonSchema, pointer: string): JsonSchema {
  let cursor: unknown = document;
  for (const raw of pointer.split('/')) {
    if (raw === '') continue;
    const key = raw.replaceAll('~1', '/').replaceAll('~0', '~');
    if (cursor === null || typeof cursor !== 'object' || !(key in (cursor as Record<string, unknown>))) {
      throw new Error('无法解析 $ref：' + pointer);
    }
    cursor = (cursor as Record<string, unknown>)[key];
  }
  if (cursor === null || typeof cursor !== 'object') throw new Error('$ref 目标不是 schema：' + pointer);
  return cursor as JsonSchema;
}

function resolveRefDocument(documentRoot: JsonSchema, registry: SchemaRegistry, ref: string): ResolvedSchema {
  const hashAt = ref.indexOf('#');
  const documentRef = hashAt < 0 ? ref : ref.slice(0, hashAt);
  const pointer = hashAt < 0 ? '#/' : ref.slice(hashAt);
  if (!pointer.startsWith('#/')) throw new Error('仅支持含 JSON Pointer 的 $ref：' + ref);
  let document = documentRoot;
  if (documentRef) {
    const found = registry[documentRef];
    if (!found) throw new Error('无法解析跨文档 $ref：' + ref);
    document = found;
  }
  return { schema: pointerGet(document, pointer.slice(2)), documentRoot: document };
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

const FORMAT_CHECKS: Record<string, RegExp> = {
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
};

interface ValidateContext {
  registry: SchemaRegistry;
  documentRoot: JsonSchema;
}

function validateNode(value: unknown, schema: JsonSchema, context: ValidateContext, at: string, errors: string[]): void {
  let effective = schema;
  let documentRoot = context.documentRoot;
  if (typeof effective.$ref === 'string') {
    const resolved = resolveRefDocument(documentRoot, context.registry, effective.$ref);
    effective = resolved.schema;
    documentRoot = resolved.documentRoot;
  }
  const inner: ValidateContext = { registry: context.registry, documentRoot };

  if (typeof effective.type === 'string' && !matchesType(value, effective.type)) {
    errors.push(`${at} 类型错误：期望 ${effective.type}，实际 ${typeOf(value)}`);
    return;
  }
  if ('const' in effective && !sameJson(value, effective.const)) {
    errors.push(`${at} 必须等于 ${JSON.stringify(effective.const)}`);
  }
  if (Array.isArray(effective.enum) && !effective.enum.some((item) => sameJson(item, value))) {
    errors.push(`${at} 取值不在允许枚举中：${JSON.stringify(value)}`);
  }

  if (Array.isArray(effective.allOf)) {
    for (const branch of effective.allOf as JsonSchema[]) validateNode(value, branch, inner, at, errors);
  }
  if (effective.not !== undefined) {
    const innerErrors: string[] = [];
    validateNode(value, effective.not as JsonSchema, inner, at, innerErrors);
    if (innerErrors.length === 0) errors.push(`${at} 命中了 not 分支（禁止出现的形态）`);
  }
  if (Array.isArray(effective.oneOf)) {
    const matches = (effective.oneOf as JsonSchema[]).filter((branch) => {
      const branchErrors: string[] = [];
      validateNode(value, branch, inner, at, branchErrors);
      return branchErrors.length === 0;
    });
    if (matches.length !== 1) errors.push(`${at} 必须且只能匹配一个 oneOf 分支（当前匹配 ${matches.length} 个）`);
  }
  if (effective.if !== undefined) {
    const conditionErrors: string[] = [];
    validateNode(value, effective.if as JsonSchema, inner, at, conditionErrors);
    if (conditionErrors.length === 0 && effective.then !== undefined) {
      validateNode(value, effective.then as JsonSchema, inner, at, errors);
    }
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
    if (typeof effective.format === 'string') {
      const check = FORMAT_CHECKS[effective.format];
      if (check && !check.test(value)) errors.push(`${at} 不符合格式 ${effective.format}`);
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
      value.forEach((item, index) => validateNode(item, itemSchema, inner, `${at}[${index}]`, errors));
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
    const propertyNames = effective.propertyNames;
    if (propertyNames && typeof propertyNames === 'object') {
      for (const key of Object.keys(obj)) {
        const keyErrors: string[] = [];
        validateNode(key, propertyNames as JsonSchema, inner, `${at}.${key}(字段名)`, keyErrors);
        if (keyErrors.length > 0) errors.push(`${at} 字段名不合规：${key}`);
      }
    }
    for (const [key, child] of Object.entries(obj)) {
      if (Object.hasOwn(props, key)) {
        validateNode(child, props[key] as JsonSchema, inner, `${at}.${key}`, errors);
      } else if (effective.additionalProperties === false) {
        errors.push(`${at} 不允许未知字段：${key}`);
      } else if (effective.additionalProperties && typeof effective.additionalProperties === 'object') {
        validateNode(child, effective.additionalProperties as JsonSchema, inner, `${at}.${key}`, errors);
      }
    }
  }
}

/** 单文档校验（兼容旧入口：本地 `#/` 引用在传入的 root 内解析）。 */
export function validateSchema(value: unknown, schema: JsonSchema, root: JsonSchema = schema, at = '$'): string[] {
  const errors: string[] = [];
  const registry: SchemaRegistry = {};
  if (typeof root.$id === 'string') registry[root.$id] = root;
  validateNode(value, schema, { registry, documentRoot: root }, at, errors);
  return errors;
}

/** 多文档校验：`registry` 提供 `$id` → schema，用于随包冻结的 S03 校验核心。 */
export function validateSchemaInRegistry(value: unknown, schema: JsonSchema, registry: SchemaRegistry, at = '$'): string[] {
  const errors: string[] = [];
  validateNode(value, schema, { registry, documentRoot: schema }, at, errors);
  return errors;
}

/* ---------- 随包冻结的 S03 校验核心 ---------- */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, '../data');
const SCHEMA_DIR = path.join(DATA, 'schemas');
const PROJECT_SCHEMA_PATH = path.join(SCHEMA_DIR, 'project.schema.json');
const COMMON_SCHEMA_PATH = path.join(SCHEMA_DIR, 'common.schema.json');

let cachedRegistry: SchemaRegistry | null = null;

function readSchema(file: string): JsonSchema {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as JsonSchema;
}

/** 读出随包 S03 校验核心（`kaiwu.project/1` + 公共定义），键为各 schema 的 `$id`。 */
export function loadProjectModelRegistry(): SchemaRegistry {
  if (!cachedRegistry) {
    const project = readSchema(PROJECT_SCHEMA_PATH);
    const common = readSchema(COMMON_SCHEMA_PATH);
    const registry: SchemaRegistry = {};
    for (const schema of [project, common]) {
      const id = typeof schema.$id === 'string' ? schema.$id : '';
      if (id) registry[id] = schema;
    }
    cachedRegistry = registry;
  }
  return cachedRegistry;
}

/** 随包冻结的 S03 主 schema（`urn:kaiwu:schema:project:1`）。 */
export function loadProjectManifestSchema(): { schema: JsonSchema; registry: SchemaRegistry } {
  const registry = loadProjectModelRegistry();
  const schema = registry['urn:kaiwu:schema:project:1'];
  if (!schema) throw new Error('随包 S03 校验核心缺失 urn:kaiwu:schema:project:1');
  return { schema, registry };
}

/* ---------- 项目上下文 kaiwu.project-context/1 ---------- */

export const PROJECT_CONTEXT_SCHEMA_ID = 'kaiwu.project-context/1';

const CONTEXT_SCHEMA_PATH = path.join(DATA, 'project-context.schema.json');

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
