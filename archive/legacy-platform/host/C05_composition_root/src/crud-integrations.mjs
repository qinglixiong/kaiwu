/**
 * C05 装配根 · 业务资源与 E 层引擎桥接（S27）。
 * E06 事件存储 sink / feed、E07 搜索桥、E05 读模型桥、E09 快照与增量复制桥。
 * 只做适配与接线，不重写引擎算法；所有事件信封沿用 {type, data, ...}。
 */
import { createProjection, createReadModel } from '#e05';
import { createSearchIndex } from '#e07';
import { runSnapshotSync, runIncrementalSync, verifyConsistency } from '#e09';

function checkContract(contract) {
  if (!contract || typeof contract.name !== 'string' || !Array.isArray(contract.fields)) {
    throw new TypeError('需要 B07 资源契约');
  }
}

function streamIdOf(event) {
  const tenant = event.tenant ? `${event.tenant}:` : '';
  return `${event.resource}:${tenant}${event.id}`;
}

/** C01 events 端口 → E06 事件存储：每条业务事件追加到 `${resource}:${tenant?}${id}` 流。 */
export function createCrudEventStoreSink(eventStore, { namespace = '' } = {}) {
  if (!eventStore || typeof eventStore.append !== 'function' || typeof eventStore.readAll !== 'function') {
    throw new TypeError('需要 E06 事件存储（append/readAll）');
  }
  return Object.freeze({
    async emit(event) {
      if (!event || typeof event !== 'object' || !event.resource || !event.id) throw new TypeError('业务事件必须含 resource/id');
      const streamId = `${namespace}${streamIdOf(event)}`;
      const stored = eventStore.append(streamId, [{ type: event.type ?? `${event.resource}.${event.action}`, data: event }]);
      return stored.events?.[0] ?? stored;
    },
    /** 读取业务事件（可按 resource 过滤）；返回 E06 原始信封（globalPosition 全局有序）。 */
    readAll({ from = 0, limit = Infinity, resource } = {}) {
      const result = eventStore.readAll({ from, ...(Number.isFinite(limit) ? { limit: Math.max(limit * 4, limit + 100) } : {}) });
      let events = result.events ?? [];
      if (resource) events = events.filter((e) => e.data?.resource === resource);
      if (Number.isFinite(limit)) events = events.slice(0, limit);
      return { events, head: result.head, nextFrom: result.nextFrom };
    },
  });
}

/** 契约可搜索字段（敏感/读权限字段默认不进搜索索引，防侧信道）。 */
export function searchFieldsOf(contract) {
  checkContract(contract);
  return contract.fields
    .filter((f) => (f.searchable || f.query === 'like') && !f.sensitive && !f.readPermission)
    .map((f) => f.name);
}

/**
 * 业务资源搜索桥：使用 E07 createSearchIndex；由 C01 事件增量更新，也可从 DataSource 全量重建。
 */
export function createCrudSearchBridge(contract, { index, fields } = {}) {
  checkContract(contract);
  const searchFields = fields ?? searchFieldsOf(contract);
  if (searchFields.length === 0) throw new TypeError(`资源 ${contract.name} 没有可搜索字段`);
  const searchIndex = index ?? createSearchIndex({ fields: searchFields, idField: 'id' });
  if (typeof searchIndex.upsert !== 'function' || typeof searchIndex.search !== 'function') {
    throw new TypeError('需要 E07 搜索索引（upsert/search）');
  }

  function isDeletedRow(row) {
    const sd = contract.softDelete;
    return Boolean(sd && row && row[sd.deletedField] === true);
  }

  function docOf(row) {
    const doc = { id: row.id };
    for (const f of searchFields) {
      const v = row?.[f];
      if (v !== undefined && v !== null) doc[f] = v;
    }
    return doc;
  }

  function applyEvent(crudEvent) {
    if (!crudEvent || crudEvent.resource !== contract.name) return { skipped: true };
    const action = crudEvent.action;
    const after = crudEvent.after;
    if (action === 'remove' || action === 'purge' || !after || isDeletedRow(after)) {
      searchIndex.remove?.(crudEvent.id);
      return { removed: crudEvent.id };
    }
    searchIndex.upsert(docOf(after));
    return { upserted: crudEvent.id };
  }

  async function rebuild(source) {
    if (!source || typeof source.list !== 'function') throw new TypeError('rebuild 需要 DataSource');
    if (typeof searchIndex.clear === 'function') searchIndex.clear();
    const result = await source.list({});
    const rows = (result?.rows ?? []).filter((r) => !isDeletedRow(r));
    for (const row of rows) searchIndex.upsert(docOf(row));
    return { indexed: rows.length };
  }

  return Object.freeze({
    contract: contract.name,
    fields: Object.freeze([...searchFields]),
    index: searchIndex,
    applyEvent,
    rebuild,
    search: (query, options) => searchIndex.search(query, options),
    stats: () => (typeof searchIndex.stats === 'function' ? searchIndex.stats() : null),
  });
}

/** E06 存储事件 → E05 读模型事件信封（position = globalPosition）。 */
export function toReadModelEvent(stored) {
  if (!stored || !Number.isInteger(stored.globalPosition)) throw new TypeError('需要 E06 存储事件（globalPosition）');
  return {
    position: stored.globalPosition,
    type: stored.type,
    data: stored.data,
    streamId: stored.streamId,
    revision: stored.revision,
    recordedAt: stored.recordedAt,
  };
}

/**
 * 业务资源读模型桥（E05）：事件驱动维护 state.rows 活动视图（软删除/彻底删除从视图移除）。
 */
export function createCrudReadModelBridge(contract) {
  checkContract(contract);
  const projection = createProjection({
    name: `${contract.name.replace(/-/g, '_')}_resource_view`,
    version: 1,
    initialState: { rows: {} },
    apply(state, event) {
      const data = event.data ?? {};
      if (data.resource && data.resource !== contract.name) return state;
      const row = data.after;
      const id = data.id ?? row?.id;
      if (!id) return state;
      const sd = contract.softDelete;
      const deleted = sd ? row?.[sd.deletedField] === true : false;
      if (data.action === 'remove' || data.action === 'purge' || !row || deleted) delete state.rows[id];
      else state.rows[id] = row;
      return state;
    },
  });
  const readModel = createReadModel(projection);
  function applyStored(stored) {
    return readModel.apply(toReadModelEvent(stored));
  }
  function applyAllFromStore(eventStore, { from = 0 } = {}) {
    if (!eventStore || typeof eventStore.readAll !== 'function') throw new TypeError('需要 E06 事件存储');
    const result = eventStore.readAll({ from });
    const events = (result.events ?? [])
      .filter((e) => !e.data?.resource || e.data.resource === contract.name)
      .map(toReadModelEvent);
    return { ...readModel.applyBatch(events), events: events.length };
  }
  return Object.freeze({
    contract: contract.name,
    projection,
    readModel,
    applyStored,
    applyAllFromStore,
    rows: () => Object.values(readModel.state.rows).map((r) => structuredClone(r)),
    get: (id) => (readModel.state.rows[id] ? structuredClone(readModel.state.rows[id]) : null),
    snapshot: () => readModel.snapshot(),
  });
}

/** E06 事件存储 → E09 增量同步 feed（行级 upsert/delete，position = globalPosition）。 */
export function createCrudEventFeed(eventStore, { resource } = {}) {
  if (!eventStore || typeof eventStore.readAll !== 'function') throw new TypeError('需要 E06 事件存储');
  return Object.freeze({
    async readChanges({ since = 0, limit = 100 } = {}) {
      const result = eventStore.readAll({ from: since });
      const head = result.head ?? 0;
      const all = result.events ?? [];
      let changes = [];
      for (const stored of all) {
        const data = stored.data ?? {};
        if (resource && data.resource !== resource) continue;
        const id = data.id ?? data.after?.id;
        if (!id) continue;
        const deleted = data.action === 'remove' || data.action === 'purge' || !data.after;
        changes.push({
          position: stored.globalPosition,
          op: deleted ? 'delete' : 'upsert',
          id,
          ...(deleted ? {} : { row: data.after }),
        });
        if (changes.length >= limit) break;
      }
      // 若过滤后本批不足 limit 且后面还有事件，把 since 推到已扫描末尾避免死循环；否则推进到末条变更位点。
      const scannedTo = all.length ? all[all.length - 1].globalPosition : since;
      const nextPosition = changes.length ? changes[changes.length - 1].position : Math.max(since, scannedTo);
      return { changes, nextPosition, head };
    },
  });
}

/** 资源快照复制（E09）：source → target，可选一致性校验。 */
export async function syncCrudReplicaSnapshot({ source, target, name, batchSize, checkpointStore, prune = true, verify = true } = {}) {
  const result = await runSnapshotSync({ source, target, name: name ?? 'crud-snapshot', batchSize, checkpointStore, prune });
  const consistency = verify ? await verifyConsistency({ source, target }) : null;
  return { ...result, consistency };
}

/** 资源事件驱动增量复制（E09）：消费 E06 业务事件流写入 target 副本。 */
export async function syncCrudReplicaFromEvents({ eventStore, resource, target, name, checkpointStore, since = 0, batchSize, maxBatches, conflictPolicy, versionField }) {
  if (!resource) throw new TypeError('syncCrudReplicaFromEvents 需要 resource');
  const feed = createCrudEventFeed(eventStore, { resource });
  return runIncrementalSync({
    feed,
    target,
    name: name ?? `crud-${resource}-replica`,
    checkpointStore,
    since,
    batchSize,
    maxBatches,
    conflictPolicy,
    versionField,
  });
}
