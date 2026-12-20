/**
 * 单库版本化迁移（E08 数据库迁移层）：
 *  - 幂等：已应用且校验和一致的跳过；重跑安全；
 *  - 校验和：已应用迁移的 checksum 与脚本不一致立即拒绝（历史迁移不可改）；
 *  - 事务：每个迁移在目标库本地事务内执行；失败整步回滚且不写历史记录；
 *  - 可回滚：提供 down 的迁移可按倒序回滚并删除历史记录；
 *  - 只依赖注入的 SqlStore（exec / batch / transaction），不认识具体驱动。
 */
const MIGRATION_ID_RE = /^[a-zA-Z0-9._-]+$/;
const TABLE_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function safeHistoryTable(name) {
  if (typeof name !== 'string' || !TABLE_RE.test(name)) throw new Error(`迁移历史表名不合法：${String(name)}`);
  return name;
}

export function defineMigration(def) {
  if (!def || typeof def !== 'object') throw new Error('迁移定义必须是对象');
  const { id, description, checksum, stores, collection, aggregate, tables, up, down } = def;
  if (typeof id !== 'string' || !MIGRATION_ID_RE.test(id)) throw new Error(`迁移 id 不合法：${String(id)}`);
  if (typeof up !== 'function') throw new Error(`迁移 ${id} 缺 up(tx) 函数`);
  if (down != null && typeof down !== 'function') throw new Error(`迁移 ${id} 的 down 必须是函数`);
  if (checksum != null && (typeof checksum !== 'string' || !checksum)) throw new Error(`迁移 ${id} 的 checksum 必须是非空字符串`);
  if (stores != null && (!Array.isArray(stores) || stores.some((s) => typeof s !== 'string' || !s))) {
    throw new Error(`迁移 ${id} 的 stores 必须是 store 名数组`);
  }
  return Object.freeze({
    id,
    description: description ?? id,
    checksum: checksum ?? id,
    stores: stores ? Object.freeze([...stores]) : undefined,
    collection: collection ?? undefined,
    aggregate: aggregate ?? undefined,
    tables: tables ? Object.freeze([...tables]) : undefined,
    up,
    down: down ?? undefined,
  });
}

/** 校验迁移清单：id 合法、唯一、严格按 id 升序注册（乱序/重复在动手前一次性报错）。 */
export function validateMigrations(migrations) {
  if (!Array.isArray(migrations)) throw new Error('migrations 必须是数组');
  const seen = new Set();
  let previous = null;
  const list = [];
  for (const raw of migrations) {
    const m = raw && raw.id && raw.up ? defineMigration(raw) : raw;
    if (!m || typeof m.id !== 'string' || typeof m.up !== 'function') throw new Error('迁移清单含非法条目（需 defineMigration 产物）');
    if (seen.has(m.id)) throw new Error(`迁移 id 重复：${m.id}`);
    if (previous !== null && !(m.id > previous)) {
      throw new Error(`迁移必须按 id 升序注册：${m.id} 排在 ${previous} 之后`);
    }
    seen.add(m.id);
    previous = m.id;
    list.push(m);
  }
  return list;
}

async function ensureHistory(sql, historyTable) {
  await sql.exec(`CREATE TABLE IF NOT EXISTS ${historyTable} (id TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at INTEGER NOT NULL)`);
}

async function appliedRows(sql, historyTable) {
  const rows = await sql.exec(`SELECT id, checksum, applied_at FROM ${historyTable} ORDER BY id ASC`);
  return rows.map((r) => ({ id: String(r.id), checksum: String(r.checksum), appliedAt: Number(r.applied_at) }));
}

async function withStoreTx(sql, work) {
  return sql.transaction ? sql.transaction(work) : work(sql);
}

function annotate(error, migrationId, phase) {
  const wrapped = new Error(`迁移 ${migrationId} ${phase}失败：${error instanceof Error ? error.message : String(error)}`);
  wrapped.cause = error;
  wrapped.migrationId = migrationId;
  return wrapped;
}

/**
 * 执行待应用迁移。
 * @param {{ exec: Function, batch?: Function, transaction?: Function }} sql
 * @param {{ migrations: object[], historyTable?: string, now?: () => number }} options
 */
export async function runMigrations(sql, options) {
  const { migrations, now = () => Date.now(), historyTable = 'schema_migrations' } = options ?? {};
  safeHistoryTable(historyTable);
  const list = validateMigrations(migrations ?? []);
  await ensureHistory(sql, historyTable);
  const applied = new Map((await appliedRows(sql, historyTable)).map((row) => [row.id, row]));
  const report = { applied: [], skipped: [] };
  for (const m of list) {
    const existing = applied.get(m.id);
    if (existing) {
      if (existing.checksum !== m.checksum) {
        throw new Error(`迁移 ${m.id} 校验和不一致：库内 ${existing.checksum}，脚本 ${m.checksum}（历史迁移不可修改，请新增迁移）`);
      }
      report.skipped.push(m.id);
      continue;
    }
    try {
      await withStoreTx(sql, async (tx) => {
        await m.up(tx);
        await tx.exec(
          `INSERT INTO ${historyTable} (id, checksum, applied_at) VALUES (?, ?, ?)`,
          [m.id, m.checksum, now()],
        );
      });
    } catch (error) {
      throw annotate(error, m.id, '执行');
    }
    report.applied.push(m.id);
  }
  return report;
}

/** 只读计划：待应用 / 已应用 / 库内存在但脚本清单缺失（unknown）。 */
export async function planMigrations(sql, options) {
  const { migrations, historyTable = 'schema_migrations' } = options ?? {};
  safeHistoryTable(historyTable);
  const list = validateMigrations(migrations ?? []);
  await ensureHistory(sql, historyTable);
  const appliedRowsList = await appliedRows(sql, historyTable);
  const appliedMap = new Map(appliedRowsList.map((row) => [row.id, row]));
  const known = new Set(list.map((m) => m.id));
  return {
    pending: list.filter((m) => !appliedMap.has(m.id)).map((m) => m.id),
    applied: list.filter((m) => appliedMap.has(m.id)).map((m) => ({ id: m.id, checksum: appliedMap.get(m.id).checksum, appliedAt: appliedMap.get(m.id).appliedAt })),
    unknown: appliedRowsList.filter((row) => !known.has(row.id)).map((row) => row.id),
  };
}

/** 回滚：默认回滚最近 count 个已应用迁移；或传 to（回滚所有 id > to 的已应用迁移）。 */
export async function rollbackMigrations(sql, options) {
  const { migrations, now = () => Date.now(), historyTable = 'schema_migrations', count = 1, to = null } = options ?? {};
  safeHistoryTable(historyTable);
  const list = validateMigrations(migrations ?? []);
  const byId = new Map(list.map((m) => [m.id, m]));
  await ensureHistory(sql, historyTable);
  const applied = await appliedRows(sql, historyTable);
  const appliedDesc = applied.map((row) => row.id).reverse();
  let targets;
  if (to != null) targets = appliedDesc.filter((id) => id > to);
  else targets = appliedDesc.slice(0, Math.max(0, Math.trunc(count)));
  const report = { rolledBack: [] };
  for (const id of targets) {
    const m = byId.get(id);
    if (!m) throw new Error(`库内存在未知迁移 ${id}（脚本清单缺失），拒绝回滚`);
    if (!m.down) throw new Error(`迁移 ${id} 未提供 down，无法回滚`);
    try {
      await withStoreTx(sql, async (tx) => {
        await m.down(tx);
        await tx.exec(`DELETE FROM ${historyTable} WHERE id = ?`, [id]);
      });
    } catch (error) {
      throw annotate(error, id, '回滚');
    }
    report.rolledBack.push(id);
  }
  return report;
}