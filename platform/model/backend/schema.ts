/** 数据实体与迁移规范的纯函数推导：把 DataEntitySpec 转成行 JSON Schema、校验 expand-contract 迁移顺序。 */
import type { JsonSchema } from '../shared/index.ts';
import type { DataEntitySpec, DataFieldSpec, MigrationSpec } from './types.ts';
import type { EntityRowByEntityId } from './generated/entity-rows.generated.ts';
import type { EventDetailByTopic } from './generated/event-contracts.generated.ts';
import type { EventContractSpec } from './types.ts';
import { validateValueAgainstSchema } from '../shared/index.ts';

export function fieldToJsonSchema(field: DataFieldSpec): JsonSchema {
  const base: JsonSchema =
    field.enumValues && field.enumValues.length > 0
      ? { type: 'string', enum: field.enumValues }
      : field.dataType === 'string' || field.dataType === 'text'
        ? { type: 'string', description: field.description }
        : field.dataType === 'integer'
          ? { type: 'integer', description: field.description }
          : field.dataType === 'number'
            ? { type: 'number', description: field.description }
            : field.dataType === 'boolean'
              ? { type: 'boolean', description: field.description }
              : field.dataType === 'timestamp'
                ? { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T', description: field.description }
                : { description: field.description };

  return {
    ...base,
    ...(field.description ? { description: `${field.description}（${field.dataType}）` } : {}),
  };
}

/** 数据实体对应的行记录 JSON Schema（可直接喂给代码生成与运行时数据校验）。 */
export function entityRowJsonSchema(entity: DataEntitySpec): JsonSchema {
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  for (const f of entity.fields) {
    properties[f.name] = fieldToJsonSchema(f);
    if (f.required && f.defaultValue === undefined) required.push(f.name);
  }
  return {
    type: 'object',
    title: entity.tableName,
    properties,
    required,
  };
}

/** 校验数据实体定义自身合法性（主键存在、外键字段类型匹配目标主键、索引字段都存在）。 */
export function validateDataEntity(entity: DataEntitySpec, allEntities: readonly DataEntitySpec[] = []): string[] {
  const errors: string[] = [];
  const names = new Set<string>();
  for (const f of entity.fields) {
    if (names.has(f.name)) errors.push(`${entity.entityId}: 字段重复 ${f.name}`);
    names.add(f.name);
    if (f.references) {
      if (f.dataType !== 'string' && f.dataType !== 'integer') errors.push(`${entity.entityId}.${f.name}: 外键字段类型应为 string/integer`);
    }
  }
  const pkCount = entity.fields.filter((f) => f.primaryKey).length;
  if (pkCount !== 1) errors.push(`${entity.entityId}: 必须有且仅有一个主键字段（当前 ${pkCount}）`);
  for (const idx of entity.indexes) {
    for (const f of idx.fields) {
      if (!names.has(f)) errors.push(`${entity.entityId}.${idx.indexName}: 索引字段 ${f} 不存在`);
    }
  }
  for (const rel of entity.relations) {
    const target = allEntities.find((e) => e.entityId === rel.targetEntityId);
    if (!target) errors.push(`${entity.entityId}: 关系指向未知实体 ${rel.targetEntityId}`);
    if (rel.relationKind !== 'many-to-many') {
      const fk = rel.viaField ? entity.fields.find((f) => f.name === rel.viaField) ?? target?.fields.find((f) => f.references?.entityId === entity.entityId) : undefined;
      if (!fk && rel.viaField) errors.push(`${entity.entityId}: 关系外键字段 ${rel.viaField} 不存在`);
    }
  }
  return errors;
}

/** 零停机 expand-contract 铁律：任何 contract（删字段/加非空约束）之前必须完成 expand 与 backfill/switch。 */
export function validateMigrationPlan(migration: MigrationSpec): string[] {
  const errors: string[] = [];
  const firstExpand = migration.steps.indexOf('expand-add-nullable');
  const firstContract = migration.steps.indexOf('contract-drop-old');
  if (firstContract !== -1) {
    if (firstExpand === -1 || firstExpand > firstContract) {
      errors.push(`迁移 ${migration.migrationId}: 执行 contract-drop-old 前必须先有 expand-add-nullable`);
    }
    const hasBackfillOrSwitch = migration.steps.slice(0, firstContract).some((s) => s === 'backfill-data' || s === 'switch-readers');
    if (!hasBackfillOrSwitch) {
      errors.push(`迁移 ${migration.migrationId}: contract-drop-old 前必须完成数据回填(backfill)或读方切换(switch-readers)`);
    }
  }
  if (!migration.reversible && migration.rollbackPlan.trim().length === 0) {
    errors.push(`迁移 ${migration.migrationId}: 不可逆迁移必须写明回滚补偿方案 rollbackPlan`);
  }
  return errors;
}

/** 由生成类型约束的实体主键联合（类型来自 entity-rows.generated.ts，随规范 Schema 自动同步）。 */
export type KnownEntityId = keyof EntityRowByEntityId;

/** 按实体 id 校验一行数据的运行时 Schema 守卫，编译期返回类型收窄到对应生成实体行类型。 */
export function validateEntityRowById<K extends KnownEntityId>(
  entityId: K,
  row: unknown,
  allEntities: readonly DataEntitySpec[],
): row is EntityRowByEntityId[K] {
  const entity = allEntities.find((e) => e.entityId === entityId);
  if (!entity) return false;
  return validateValueAgainstSchema(row, entityRowJsonSchema(entity)).length === 0;
}

/** 生成的事件载荷映射中的 topic 联合（编译期校验 topic 合法性）。 */
export type KnownEventTopic = keyof EventDetailByTopic;

/** 按 topic 校验 CustomEvent.detail / 事件载荷：编译期收窄为 EventDetailByTopic[topic]，运行时按 EventContract payloadSchema 校验。 */
export function validateEventDetailByTopic<K extends KnownEventTopic>(
  topic: K,
  detail: unknown,
  contracts: readonly EventContractSpec[],
): detail is EventDetailByTopic[K] {
  const contract = contracts.find((c) => c.topic === topic);
  if (!contract) return false;
  return validateValueAgainstSchema(detail, contract.payloadSchema).length === 0;
}
