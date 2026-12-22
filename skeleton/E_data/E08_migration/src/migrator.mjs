/**
 * E08 迁移层 · 版本化迁移账本（顺序执行 / 校验和防篡改 / 每步与记账同事务）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E08_数据库迁移层层内结构标准.md
 * 迁移源：foundation/kernel/domain/relational.ts（runSchemaMigrations）
 * 契约锚：D_domain/D08_port/contracts/multi-source.md（allow_migrate 式：迁移按写 store 路由，由 stores.mjs 负责）
 */

export class MigrationError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'MigrationError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

const MIGRATION_ID = /^[a-zA-Z0-9._-]+$/;
const TABLE_IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** 校验迁移清单：id 白名单、不重复、必须按 id 升序、up 为函数。返回浅拷贝列表。 */
export function validateMigrations(migrations) {
  if (!Array.isArray(migrations)) throw new MigrationError('MIGRATIONS_INVALID', 'migrations 必须是数组');
  const seen = new Set();
  for (let i = 0; i < migrations.length; i += 1) {
    const m = migrations[i];
    if (!m || typeof m !== 'object') throw new MigrationError('MIGRATION_INVALID', `第 ${i} 条迁移必须是对象`);
    if (typeof m.id !== 'string' || !MIGRATION_ID.test(m.id)) {
      throw new MigrationError('MIGRATION_ID_INVALID', `迁移 id 不合法：${String(m.id)}（只允许字母/数字/点/下划线/连字符）`);
    }
    if (seen.has(m.id)) throw new MigrationError('MIGRATION_ID_DUPLICATE', `迁移 id 重复：${m.id}`);
    seen.add(m.id);
    if (i > 0 && migrations[i - 1].id > m.id) {
      throw new MigrationError('MIGRATION_ORDER_INVALID', `迁移未按 id 升序排列：${m.id}（前一条 ${migrations[i - 1].id}）`);
    }
    if (typeof m.up !== 'function') throw new MigrationError('MIGRATION_UP_INVALID', `迁移 ${m.id} 缺少 up(txSql) 函数`);
  }
  return [...migrations];
}

/**
 * 顺序执行待执行迁移，并把每一步与 schema_migrations 记录放在同一事务里。
 *  - 已执行：校验 checksum（缺省按 id 占位），不一致直接报错（历史迁移不可修改，只能新增）；
 *  - 未执行：事务内再次确认未执行 → await up(tx) → 写记录；失败回滚且不记账；
 *  - store 不支持事务：退化为顺序执行，仍保证失败不写记录。
 * @param {{ exec: Function, transaction?: Function }} sql
 * @param {{ migrations: object[], historyTable?: string, now?: () => number }} options
 * @returns {Promise<{ applied: string[], skipped: string[] }>}
 */
export async function runSchemaMigrations(sql, options = {}) {
  if (!sql || typeof sql.exec !== 'function') throw new TypeError('runSchemaMigrations 需要 SqlStore 形状（exec）');
  const { migrations = [], historyTable = 'schema_migrations' } = options;
  const now = options.now ?? (() => Date.now());
  if (typeof historyTable !== 'string' || !TABLE_IDENT.test(historyTable)) {
    throw new MigrationError('HISTORY_TABLE_INVALID', `历史表名不合法：${String(historyTable)}`);
  }
  const list = validateMigrations(migrations);
  await sql.exec(`CREATE TABLE IF NOT EXISTS ${historyTable} (id TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at INTEGER NOT NULL)`, []);

  const report = { applied: [], skipped: [] };
  for (const migration of list) {
    const checksum = migration.checksum ?? migration.id;
    const existing = await sql.exec(`SELECT checksum FROM ${historyTable} WHERE id = ?`, [migration.id]);
    if (existing && existing[0]) {
      if (String(existing[0].checksum ?? '') !== checksum) {
        throw new MigrationError('MIGRATION_CHECKSUM_MISMATCH', `迁移校验和不一致：${migration.id}（历史迁移不可修改，请新增迁移）`, { id: migration.id });
      }
      report.skipped.push(migration.id);
      continue;
    }
    const apply = async (tx) => {
      const again = await tx.exec(`SELECT checksum FROM ${historyTable} WHERE id = ?`, [migration.id]);
      if (again && again[0]) {
        if (String(again[0].checksum ?? '') !== checksum) {
          throw new MigrationError('MIGRATION_CHECKSUM_MISMATCH', `迁移校验和不一致：${migration.id}（历史迁移不可修改，请新增迁移）`, { id: migration.id });
        }
        return false;
      }
      await migration.up(tx);
      await tx.exec(`INSERT INTO ${historyTable} (id, checksum, applied_at) VALUES (?, ?, ?)`, [migration.id, checksum, now()]);
      return true;
    };
    const didApply = typeof sql.transaction === 'function' ? await sql.transaction(apply) : await apply(sql);
    if (didApply) report.applied.push(migration.id);
    else report.skipped.push(migration.id);
  }
  return report;
}
