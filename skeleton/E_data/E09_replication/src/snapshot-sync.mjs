/**
 * E09 数据同步与复制层 · 快照同步（全量基线，可断点续跑）
 * 层内标准：J_governance/J02_docs/层内结构/E09_数据同步与复制层层内结构标准.md
 * 契约锚：D_domain/D08_port/contracts/consistency.md（CDC 可选、至少一次、一致性校验）、data-source.md（实体带 id；list 键集游标）。
 *
 * 语义（对标 Debezium 初始一致性快照 + 断点续跑）：
 *  阶段一 copy：按 source.id 升序键集游标分批读 → target.save（幂等 upsert）；每批成功写检查点 { phase:'copy', cursor }；
 *  阶段二 prune（可选）：扫 target 键集游标，source.get(id) 为空的删掉；每批成功写检查点 { phase:'prune', cursor }；
 *  全部完成后写 { phase:'done', cursor:null }；任何失败不前进检查点，重跑从上次批次继续（重复 save 幂等）。
 */
import { SyncError, assertDataSourceLike, listPage } from './errors.mjs';

/**
 * 全量快照同步：source → target。
 * @param {{
 *   source: object, target: object,
 *   name?: string,
 *   batchSize?: number,
 *   checkpointStore?: object,
 *   prune?: boolean,
 *   onBatch?: (info: object) => void,
 * }} options
 */
export async function runSnapshotSync({
  source,
  target,
  name = 'snapshot',
  batchSize = 100,
  checkpointStore,
  prune = true,
  onBatch,
} = {}) {
  assertDataSourceLike(source, 'source');
  assertDataSourceLike(target, 'target');
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new SyncError('BATCH_SIZE_INVALID', `batchSize 必须是 >=1 的整数：${String(batchSize)}`);
  }
  const saved = checkpointStore ? await checkpointStore.load(name) : null;
  let phase = saved?.phase === 'copy' || saved?.phase === 'prune' || saved?.phase === 'done' ? saved.phase : 'copy';
  let cursor = saved?.cursor ?? null;
  const resumedFrom = saved ? { phase: saved.phase, cursor: saved.cursor ?? null } : null;
  let copied = 0;
  let pruned = 0;
  let batches = 0;

  const persist = async (nextPhase, nextCursor) => {
    phase = nextPhase;
    cursor = nextCursor;
    if (checkpointStore) await checkpointStore.save(name, { phase, cursor });
  };

  if (phase === 'copy') {
    for (;;) {
      const page = await listPage(source, { cursor, limit: batchSize });
      for (const row of page.rows) {
        await target.save(structuredClone(row));
        copied += 1;
      }
      batches += 1;
      const next = page.nextCursor ?? null;
      const done = page.rows.length === 0 || !next;
      if (done) {
        await persist(prune ? 'prune' : 'done', null);
        onBatch?.({ phase: 'copy', count: page.rows.length, cursor: null });
        break;
      }
      await persist('copy', next);
      onBatch?.({ phase: 'copy', count: page.rows.length, cursor: next });
    }
  }

  if (phase === 'prune' && prune) {
    for (;;) {
      const page = await listPage(target, { cursor, limit: batchSize });
      for (const row of page.rows) {
        const exists = await source.get(row.id);
        if (exists === null || exists === undefined) {
          await target.remove(row.id);
          pruned += 1;
        }
      }
      batches += 1;
      const next = page.nextCursor ?? null;
      const done = page.rows.length === 0 || !next;
      await persist(done ? 'done' : 'prune', done ? null : next);
      onBatch?.({ phase: 'prune', count: page.rows.length, cursor: next });
      if (done) break;
    }
  }

  return { copied, pruned, batches, phase, resumedFrom };
}
