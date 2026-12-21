/**
 * 驾驶舱数据层运行时登记：把生成物里的表声明按集合名映射给 DataSource。
 * 运行时只读生成物；手写入口不维护表清单，避免与声明的单一真相源漂移。
 */
import { RelationalSqlDataSource, type TableSchema } from '@kernel/domain/relational.ts'
import type { Entity } from '@kernel/ports/data-source.ts'
import type { SqlStore } from '@kernel/ports/server.ts'
import { TABLES } from './tables.generated.ts'

export interface RelationalSchemaEntry {
  schema: TableSchema
  jsonFields?: string[]
  boolFields?: string[]
  intFields?: string[]
}

/** 集合名 → 关系表适配配置；壳自管表（无 collection）和旧表不进入 DataSource 映射。 */
export const RELATIONAL_SCHEMAS: Record<string, RelationalSchemaEntry> = Object.fromEntries(
  TABLES
    .filter((table) => Boolean(table.collection))
    .map((table) => [
      table.collection!,
      {
        schema: table.schema,
        jsonFields: [...(table.jsonFields ?? [])],
        boolFields: [...(table.boolFields ?? [])],
        intFields: [...(table.intFields ?? [])],
      },
    ]),
)

/** source 工厂：有表声明的集合走关系表；未登记的集合由调用方的 KV 兜底接住。 */
export function createRelationalSource(sql: SqlStore) {
  return <T extends Entity>(collection: string): RelationalSqlDataSource<T> | null => {
    const def = RELATIONAL_SCHEMAS[collection]
    if (!def) return null
    return new RelationalSqlDataSource<T>({
      sql,
      schema: def.schema,
      jsonFields: def.jsonFields,
      boolFields: def.boolFields,
      intFields: def.intFields,
    }) as RelationalSqlDataSource<T>
  }
}
