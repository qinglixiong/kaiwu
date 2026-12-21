/** 项目运行配置：一行一条配置项，值或服务引用二选一。 */
import type { ConfigEntry } from '../../../domain/types.ts'
import { defineTable } from '@kernel/domain/relational.ts'

interface ConfigRow extends ConfigEntry {
  /** 旧格式 JSON 列：只供基线迁移读取，新写入不使用 */
  items?: string
}

export const table = defineTable<ConfigRow>({
  collection: 'configs',
  schema: {
    table: 'project_configs',
    columns: [
      { field: 'projectId', col: 'project_id', type: 'TEXT', filter: true },
      { field: 'key', col: 'config_key', type: 'TEXT', filter: true },
      { field: 'label', col: 'label', type: 'TEXT' },
      { field: 'value', col: 'value', type: 'TEXT' },
      { field: 'fromServiceId', col: 'from_service_id', type: 'TEXT', filter: true },
      { field: 'fromShared', col: 'from_shared', type: 'TEXT' },
      { field: 'note', col: 'note', type: 'TEXT' },
      { field: 'createdAt', col: 'created_at', type: 'INTEGER' },
      { field: 'updatedAt', col: 'updated_at', type: 'INTEGER', order: true },
      { field: 'items', col: 'items', type: 'TEXT' },
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_configs_project_key ON project_configs (project_id, config_key)`],
  },
  intFields: ['createdAt', 'updatedAt'],
})
