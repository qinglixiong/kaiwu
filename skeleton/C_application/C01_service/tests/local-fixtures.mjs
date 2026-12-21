/** C 域测试本地夹具：仅用于 C01 单测，避免 C 域测试依赖 E04（依赖方向门禁）。 */
export function createLocalMemorySource({ versioned = false } = {}) {
  const rows = new Map();
  const source = {
    async get(id) { return rows.has(id) ? structuredClone(rows.get(id)) : null; },
    async list(query = {}) {
      const all = [...rows.values()].map((v) => structuredClone(v)).sort((a, b) => String(a.id).localeCompare(String(b.id)));
      return { rows: all };
    },
    async save(entity, opts = {}) {
      const existing = rows.get(entity.id) ?? null;
      if (versioned) {
        const current = existing?.version ?? 0;
        if (opts.expectVersion !== undefined && opts.expectVersion !== current) {
          const err = new Error('版本冲突');
          err.status = 409; err.code = 'VERSION_CONFLICT';
          throw err;
        }
        const next = current + 1;
        entity.version = next;
        rows.set(entity.id, structuredClone({ ...entity, version: next }));
        return;
      }
      rows.set(entity.id, structuredClone(entity));
    },
    async remove(id) { rows.delete(id); },
    async transaction(work) {
      const snapshot = new Map([...rows.entries()].map(([k, v]) => [k, structuredClone(v)]));
      try { return await work(source); }
      catch (error) { rows.clear(); for (const [k, v] of snapshot) rows.set(k, v); throw error; }
    },
  };
  return source;
}

export function createLocalOutbox({ source, ids, now = Date.now, defaultTopic = 'domain-events' }) {
  async function all() { return (await source.list({})).rows; }
  async function append({ topic = defaultTopic, event, key } = {}) {
    const rows = await all();
    const pos = rows.reduce((m, r) => (r.position > m ? r.position : m), 0) + 1;
    const row = {
      id: event?.id ? `ob:${event.id}` : ids.newId(), position: pos, topic,
      key: key ?? event?.subject ?? event?.id ?? String(pos),
      event: structuredClone(event), createdAt: now(),
    };
    await source.save(row);
    return structuredClone(row);
  }
  async function read({ since = 0, limit = 100 } = {}) {
    const rows = (await all()).filter((r) => r.position > since).sort((a, b) => a.position - b.position);
    return { messages: rows.slice(0, limit).map((r) => ({ position: r.position, event: structuredClone(r.event), key: r.key })), head: rows.reduce((m, r) => Math.max(m, r.position), 0) };
  }
  async function list() { return (await all()).sort((a, b) => a.position - b.position); }
  return { source, append, read, list, defaultTopic };
}
