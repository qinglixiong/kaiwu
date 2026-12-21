/**
 * 驾驶舱数据层启动同步：声明式表结构 + 版本化迁移。
 *
 * 1. 表声明（tables/ 下每个 *.table.ts）是当前期望结构：只做加法（建表、补列、补索引），不自动删改；
 * 2. 表声明指纹变化才重跑声明式同步，不再靠手写 SCHEMA_VERSION；
 * 3. 版本化迁移（migrations 下每个 *.ts）处理历史回填与破坏性演进：按 id 顺序执行、校验和防改写、
 *    单步与记录同事务；每次启动都校验是否有待执行迁移，避免漏跑；
 * 4. 真正需要删列/改类型时按 expand/contract：先加新列/新表并回填，代码切读后再新增迁移收尾。
 */
import type { SqlStore } from '@kernel/ports/server.ts'
import {
  runSchemaMigrations,
  syncTableSchemas,
} from '@kernel/domain/relational.ts'
import { MIGRATIONS, SCHEMA_FINGERPRINT, TABLES } from './tables.generated.ts'

const FINGERPRINT_KEY = 'schema_fingerprint'

export async function ensureHubSchema(sql: SqlStore): Promise<void> {
  await sql.exec(`CREATE TABLE IF NOT EXISTS hub_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`)
  const hit = await sql.exec(`SELECT value FROM hub_meta WHERE key = ?`, [FINGERPRINT_KEY])
  const currentFingerprint = String(hit[0]?.['value'] ?? '')
  if (currentFingerprint !== SCHEMA_FINGERPRINT) {
    await syncTableSchemas(sql, TABLES)
  }

  // 即使表指纹未变也要检查迁移：只新增数据迁移而不改表结构时同样必须执行。
  await runSchemaMigrations(sql, { migrations: MIGRATIONS, historyTable: 'schema_migrations' })

  if (currentFingerprint !== SCHEMA_FINGERPRINT) {
    await sql.exec(
      `INSERT INTO hub_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [FINGERPRINT_KEY, SCHEMA_FINGERPRINT],
    )
  }
}
