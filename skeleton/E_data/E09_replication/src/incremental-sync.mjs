/**
 * E09 数据同步与复制层 · 增量同步（CDC 变更流消费，断点续跑 + 幂等 + 冲突策略）
 * 层内标准：J_governance/J02_docs/层内结构/E09_数据同步与复制层层内结构标准.md
 * 语义（对标 Debezium 变更流 + Kafka consumer offset + 版本防回退）：
 *  - feed.readChanges({ since, limit }) → { changes: [{ position, op:'upsert'|'delete', id, row? }], nextPosition, head? }
 *  - 批内按 position 严格升序；整批应用成功后检查点才前移到末条 position（或 nextPosition）；失败不前移，重放幂等；
 *  - 版本冲突（目标行与来源行 version 相同但内容不同）：source-wins 覆盖 / target-wins 保留目标 / fail 抛 SYNC_CONFLICT；
 *  - 来源 version 小于目标 version 判 stale 跳过（防旧变更回退新数据）；完全相同的行判 unchanged 跳过。
 */
import { SyncError, assertDataSourceLike, canonical } from './errors.mjs';

const POLICIES = new Set(['source-wins', 'target-wins', 'fail']);

/**
 * 应用单条变更到目标 DataSource。
 * @returns {{ status: 'applied'|'skipped', op?: 'upsert'|'delete', reason?: string, conflict?: boolean }}
 */
export async function applyChange(target, change, { conflictPolicy = 'source-wins', versionField = 'version' } = {}) {
  if (!POLICIES.has(conflictPolicy)) {
    throw new SyncError('CONFLICT_POLICY_INVALID', `conflictPolicy 只支持 source-wins/target-wins/fail：${String(conflictPolicy)}`);
  }
  if (!change || typeof change !== 'object') throw new SyncError('CHANGE_INVALID', '变更必须是对象');
  if (typeof change.id !== 'string' || change.id.trim() === '') {
    throw new SyncError('CHANGE_INVALID', `变更 id 必须是非空字符串：${String(change.id)}`);
  }
  const id = change.id;

  if (change.op === 'delete') {
    const existing = await target.get(id);
    if (existing === null || existing === undefined) return { status: 'skipped', reason: 'missing' };
    await target.remove(id);
    return { status: 'applied', op: 'delete' };
  }
  if (change.op !== 'upsert') {
    throw new SyncError('CHANGE_OP_INVALID', `变更 op 只支持 upsert/delete：${String(change.op)}`);
  }
  const row = change.row;
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw new SyncError('CHANGE_INVALID', 'upsert 变更必须带 row 对象');
  }
  if (row.id !== id) {
    throw new SyncError('CHANGE_INVALID', `upsert 变更的 row.id(${String(row.id)}) 与变更 id(${id}) 不一致`);
  }

  const existing = await target.get(id);
  if (existing === null || existing === undefined) {
    await target.save(structuredClone(row));
    return { status: 'applied', op: 'upsert' };
  }

  const incomingVersion = versionField ? row[versionField] : undefined;
  const existingVersion = versionField ? existing[versionField] : undefined;
  const bothVersioned = Number.isFinite(incomingVersion) && Number.isFinite(existingVersion);

  if (bothVersioned) {
    if (incomingVersion < existingVersion) {
      return { status: 'skipped', reason: 'stale' };
    }
    if (incomingVersion === existingVersion) {
      if (canonical(row) === canonical(existing)) return { status: 'skipped', reason: 'unchanged' };
      if (conflictPolicy === 'target-wins') return { status: 'skipped', reason: 'conflict' };
      if (conflictPolicy === 'fail') {
        throw new SyncError('SYNC_CONFLICT', `行 ${id} 版本同为 ${incomingVersion} 但内容不同`, { id, version: incomingVersion });
      }
      await target.save(structuredClone(row));
      return { status: 'applied', op: 'upsert', conflict: true };
    }
    await target.save(structuredClone(row));
    return { status: 'applied', op: 'upsert' };
  }

  // 无版本可比：按内容判是否变更（source-wins 语义）
  if (canonical(row) === canonical(existing)) return { status: 'skipped', reason: 'unchanged' };
  await target.save(structuredClone(row));
  return { status: 'applied', op: 'upsert' };
}

/**
 * 增量同步：消费变更流并推进检查点。
 * @param {{
 *   feed: { readChanges: (opts: { since: number, limit: number }) => Promise<{ changes: object[], nextPosition?: number, head?: number }> | { changes: object[], nextPosition?: number, head?: number } },
 *   target: object,
 *   name?: string,
 *   checkpointStore?: object,
 *   since?: number,
 *   batchSize?: number,
 *   maxBatches?: number,
 *   conflictPolicy?: 'source-wins'|'target-wins'|'fail',
 *   versionField?: string | null,
 *   onBatch?: (info: object) => void,
 * }} options
 */
function validateSyncOptions({ feed, target, batchSize, conflictPolicy }) {
  if (!feed || typeof feed.readChanges !== 'function') {
    throw new SyncError('FEED_INVALID', '变更流必须提供 readChanges({ since, limit })');
  }
  assertDataSourceLike(target, 'target');
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new SyncError('BATCH_SIZE_INVALID', `batchSize 必须是 >=1 的整数：${String(batchSize)}`);
  }
  if (!POLICIES.has(conflictPolicy)) {
    throw new SyncError('CONFLICT_POLICY_INVALID', `conflictPolicy 只支持 source-wins/target-wins/fail：${String(conflictPolicy)}`);
  }
}

function assertChangeOrder(changes) {
  let previous = null;
  for (const change of changes) {
    if (!change || !Number.isInteger(change.position) || change.position < 0) {
      throw new SyncError('CHANGE_INVALID', `变更缺少合法 position：${String(change?.position)}`);
    }
    if (previous !== null && change.position <= previous) {
      throw new SyncError('CHANGE_ORDER_INVALID', `变更未按 position 严格升序：${change.position} <= ${previous}`, { position: change.position, previous });
    }
    previous = change.position;
  }
}

export async function runIncrementalSync({
  feed,
  target,
  name = 'incremental',
  checkpointStore,
  since = 0,
  batchSize = 100,
  maxBatches = Infinity,
  conflictPolicy = 'source-wins',
  versionField = 'version',
  onBatch,
} = {}) {
  validateSyncOptions({ feed, target, batchSize, conflictPolicy });

  let checkpoint = since;
  let resumedFrom = null;
  if (checkpointStore) {
    const saved = await checkpointStore.load(name);
    if (saved && Number.isInteger(saved.position)) {
      checkpoint = saved.position;
      resumedFrom = saved.position;
    }
  }

  let upserts = 0;
  let deletes = 0;
  const skipped = { stale: 0, unchanged: 0, missing: 0, conflict: 0 };
  let conflicts = 0;
  let batches = 0;
  let head = null;

  while (batches < maxBatches) {
    const page = await feed.readChanges({ since: checkpoint, limit: batchSize });
    const changes = Array.isArray(page?.changes) ? page.changes : [];
    if (page && Number.isInteger(page.head)) head = page.head;
    if (changes.length === 0) {
      if (page && Number.isInteger(page.nextPosition) && page.nextPosition > checkpoint) {
        checkpoint = page.nextPosition;
        if (checkpointStore) await checkpointStore.save(name, { position: checkpoint });
      }
      break;
    }
    assertChangeOrder(changes);

    for (const change of changes) {
      const result = await applyChange(target, change, { conflictPolicy, versionField });
      if (result.status === 'applied') {
        if (result.op === 'upsert') upserts += 1;
        else deletes += 1;
        if (result.conflict) conflicts += 1;
      } else {
        skipped[result.reason] = (skipped[result.reason] ?? 0) + 1;
        if (result.reason === 'conflict') conflicts += 1;
      }
      checkpoint = change.position;
    }
    if (page && Number.isInteger(page.nextPosition) && page.nextPosition > checkpoint) {
      checkpoint = page.nextPosition;
    }
    batches += 1;
    if (checkpointStore) await checkpointStore.save(name, { position: checkpoint });
    onBatch?.({ batch: batches, count: changes.length, checkpoint, ...(head !== null ? { head } : {}) });
    if (changes.length < batchSize) break;
  }

  return {
    applied: { upsert: upserts, delete: deletes },
    skipped,
    conflicts,
    batches,
    checkpoint,
    head,
    resumedFrom,
  };
}
