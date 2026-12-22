/**
 * E09 数据同步与复制层 · 一致性校验与差异计算
 * 层内标准：J_governance/J02_docs/层内结构/E09_数据同步与复制层层内结构标准.md
 * 对标：Debezium/数据复制的一致性校验（逐行比对 + 校验和摘要）；差异计算用于小数据量或回归核对。
 */
import { SyncError, assertDataSourceLike, canonical, fnv1aHex, listPage } from './errors.mjs';

/** 读全量行（键集游标分页，id 升序）。 */
async function readAllRows(dataSource, { batchSize = 100 } = {}) {
  const rows = [];
  let cursor = null;
  for (;;) {
    const page = await listPage(dataSource, { cursor, limit: batchSize });
    rows.push(...page.rows);
    if (!page.nextCursor || page.rows.length === 0) break;
    cursor = page.nextCursor;
  }
  return rows;
}

/**
 * 逐行一致性校验：source vs target。
 * @param {{ source: object, target: object, batchSize?: number, compare?: (a: object, b: object) => boolean }} options
 * @returns {Promise<{ ok: boolean, sourceCount: number, targetCount: number, missingInTarget: string[], extraInTarget: string[], differing: string[], sourceChecksum: string, targetChecksum: string }>}
 */
export async function verifyConsistency({ source, target, batchSize = 100, compare } = {}) {
  assertDataSourceLike(source, 'source');
  assertDataSourceLike(target, 'target');
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new SyncError('BATCH_SIZE_INVALID', `batchSize 必须是 >=1 的整数：${String(batchSize)}`);
  }
  if (compare !== undefined && typeof compare !== 'function') {
    throw new SyncError('COMPARE_INVALID', 'compare 必须是函数');
  }
  const sourceRows = await readAllRows(source, { batchSize });
  const targetRows = await readAllRows(target, { batchSize });
  const sourceMap = new Map(sourceRows.map((r) => [r.id, r]));
  const targetMap = new Map(targetRows.map((r) => [r.id, r]));
  const missingInTarget = [];
  const extraInTarget = [];
  const differing = [];
  for (const [id, row] of sourceMap) {
    if (!targetMap.has(id)) {
      missingInTarget.push(id);
      continue;
    }
    const other = targetMap.get(id);
    const same = compare ? Boolean(compare(structuredClone(row), structuredClone(other))) : canonical(row) === canonical(other);
    if (!same) differing.push(id);
  }
  for (const id of targetMap.keys()) {
    if (!sourceMap.has(id)) extraInTarget.push(id);
  }
  missingInTarget.sort();
  extraInTarget.sort();
  differing.sort();
  const checksumOf = (map) => fnv1aHex([...map.keys()].sort().map((id) => canonical(map.get(id))).join('\n'));
  const sourceChecksum = checksumOf(sourceMap);
  const targetChecksum = checksumOf(targetMap);
  return {
    ok: missingInTarget.length === 0 && extraInTarget.length === 0 && differing.length === 0,
    sourceCount: sourceMap.size,
    targetCount: targetMap.size,
    missingInTarget,
    extraInTarget,
    differing,
    sourceChecksum,
    targetChecksum,
  };
}

/**
 * 纯差异计算（两组行数组）：
 * @returns {{ upserts: object[], deletes: object[] }} upserts=源有且目标缺失或内容不同；deletes=目标多出的行
 */
export function diffRows(sourceRows, targetRows, { compare } = {}) {
  if (!Array.isArray(sourceRows) || !Array.isArray(targetRows)) {
    throw new SyncError('ROWS_INVALID', 'diffRows 需要两个行数组');
  }
  if (compare !== undefined && typeof compare !== 'function') {
    throw new SyncError('COMPARE_INVALID', 'compare 必须是函数');
  }
  const targetMap = new Map(targetRows.map((r) => [r.id, r]));
  const sourceIds = new Set();
  const upserts = [];
  for (const row of sourceRows) {
    sourceIds.add(row.id);
    const existing = targetMap.get(row.id);
    const same = existing !== undefined && (compare ? Boolean(compare(row, existing)) : canonical(row) === canonical(existing));
    if (!same) upserts.push(row);
  }
  const deletes = targetRows.filter((row) => !sourceIds.has(row.id));
  return { upserts, deletes };
}
