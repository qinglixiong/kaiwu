/** A03 状态层 · 离线队列与冲突状态（S31，纯 reducer）。 */
export function createOfflineState() {
  return { online: true, syncing: false, queue: [], conflicts: [], cursor: 0, lastError: null, lastSyncAt: null };
}

export function reduceOffline(state, event = {}) {
  const next = { ...state, queue: [...(state.queue ?? [])], conflicts: [...(state.conflicts ?? [])] };
  switch (event.type) {
    case 'network-offline': next.online = false; break;
    case 'network-online': next.online = true; break;
    case 'enqueue': {
      const item = { id: String(event.item?.id ?? event.id ?? ''), resource: event.item?.resource ?? event.resource, op: event.item?.op ?? event.op, recordId: event.item?.recordId ?? event.item?.id ?? null, payload: event.item?.payload ?? event.payload ?? {}, baseVersion: event.item?.baseVersion ?? event.baseVersion ?? null, idempotencyKey: event.item?.idempotencyKey ?? event.idempotencyKey ?? '', status: 'pending' };
      if (!item.idempotencyKey) throw new Error('离线变更缺少 idempotencyKey');
      if (!next.queue.some((q) => q.idempotencyKey === item.idempotencyKey)) next.queue.push(item);
      break;
    }
    case 'sync-start': next.syncing = true; next.lastError = null; break;
    case 'sync-result': {
      next.syncing = false; next.lastSyncAt = event.at ?? next.lastSyncAt;
      const okKeys = new Set((event.results ?? []).filter((r) => r.status === 'ok').map((r) => r.idempotencyKey));
      next.queue = next.queue.filter((q) => !okKeys.has(q.idempotencyKey));
      for (const r of (event.results ?? []).filter((x) => x.status === 'error')) {
        const idx = next.queue.findIndex((q) => q.idempotencyKey === r.idempotencyKey);
        if (idx >= 0) next.queue[idx] = { ...next.queue[idx], status: 'error', error: r.message ?? r.code ?? '同步失败' };
      }
      for (const c of event.conflicts ?? []) {
        if (!next.conflicts.some((x) => x.conflictId === c.conflictId)) next.conflicts.push({ ...c, resolved: false });
        const idx = next.queue.findIndex((q) => q.idempotencyKey === c.idempotencyKey);
        if (idx >= 0) next.queue[idx] = { ...next.queue[idx], status: 'conflict', conflictId: c.conflictId };
      }
      if (event.cursor !== undefined) next.cursor = event.cursor;
      next.lastError = event.error ? String(event.error) : null;
      break;
    }
    case 'resolve-conflict': {
      next.conflicts = next.conflicts.map((c) => c.conflictId === event.conflictId ? { ...c, resolved: true, strategy: event.strategy ?? 'server' } : c);
      next.queue = next.queue.filter((q) => q.conflictId !== event.conflictId);
      break;
    }
    case 'retry-failed': next.queue = next.queue.map((q) => q.status === 'error' ? { ...q, status: 'pending', error: null } : q); break;
    case 'error': next.lastError = String(event.message ?? '同步失败'); next.syncing = false; break;
    default: break;
  }
  return next;
}

export function pendingCountOf(state) { return (state?.queue ?? []).filter((q) => q.status === 'pending' || q.status === 'error').length; }
export function openConflictCountOf(state) { return (state?.conflicts ?? []).filter((c) => !c.resolved).length; }
