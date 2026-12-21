/**
 * 项目数据表与迁移登记（生成物）：由 foundation/tools/build-project-schema.mjs 生成，项目「cockpit」。
 * 禁手改；新增/修改 shared/data/tables 下表声明或 migrations 下迁移后重跑 npm run gen。
 */

import type { SchemaMigration, TableDefinition } from '@kernel/domain/relational.ts'
import { table as t_0 } from './tables/account/project-policy.table.ts'
import { table as t_1 } from './tables/account/relation.table.ts'
import { table as t_2 } from './tables/account/role-permission.table.ts'
import { table as t_3 } from './tables/account/role.table.ts'
import { table as t_4 } from './tables/account/table-view.table.ts'
import { table as t_5 } from './tables/artifact/artifact.table.ts'
import { table as t_6 } from './tables/help/help-atom.table.ts'
import { table as t_7 } from './tables/identity/credential.table.ts'
import { table as t_8 } from './tables/ledger/ledger-category.table.ts'
import { table as t_9 } from './tables/ledger/ledger.table.ts'
import { table as t_10 } from './tables/progress/progress.table.ts'
import { table as t_11 } from './tables/project/project.table.ts'
import { table as t_12 } from './tables/service/project-config.table.ts'
import { table as t_13 } from './tables/service/service-binding.table.ts'
import { table as t_14 } from './tables/service/service-history.table.ts'
import { table as t_15 } from './tables/service/service.table.ts'
import { table as t_16 } from './tables/shell/ai-token.table.ts'
import { table as t_17 } from './tables/shell/audit-log.table.ts'
import { table as t_18 } from './tables/shell/idempotency-key.table.ts'
import { migration as m_0 } from './migrations/202612180001-baseline.ts'
import { migration as m_1 } from './migrations/202612180002-audit-event-model.ts'
import { migration as m_2 } from './migrations/202612180003-relations.ts'

/** 表声明指纹：表文件内容变化自动触发声明式同步，不再依赖手写版本号。 */
export const SCHEMA_FINGERPRINT = 'c41664de9093d7c960fdd70a9325048ba42b4d1db7b803a8cf198800cde913f8'

export const TABLES: TableDefinition[] = [
  t_0,
  t_1,
  t_2,
  t_3,
  t_4,
  t_5,
  t_6,
  t_7,
  t_8,
  t_9,
  t_10,
  t_11,
  t_12,
  t_13,
  t_14,
  t_15,
  t_16,
  t_17,
  t_18,
]

export const MIGRATIONS: SchemaMigration[] = [
  { ...m_0, checksum: 'ba6cd09abfaabc18653a4a42ebc7ef8cdd26cbbe609706bc08bf306ba63764b3' },
  { ...m_1, checksum: '2d716e6b66a822934411772d33715e876a552dead44f7d0b4c9093389dee240e' },
  { ...m_2, checksum: '006466ee46732e4be182626593d82f00f59a2db4daeab71b23e1456afcfd4d6a' },
]
