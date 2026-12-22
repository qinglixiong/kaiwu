/**
 * E05 读模型层 · 大报表行快照投影（S30）
 * 把导出/报表用的大结果集写入 E05 行快照读模型，避免大报表每次全量扫主库；
 * 读模型只缓存行数据，权限/行级条件/脱敏仍由 C01 dataOps.secureRows 在读侧二次裁决。
 */
import { createProjection, foldEvents } from './projection.mjs';

export function createReportRowProjection({ name = 'report_rows', version = 1 } = {}) {
  const projection = createProjection({
    name, version, initialState: { rows: [], updatedAt: 0 },
    apply(state, event) {
      const data = event.data ?? {};
      if (Array.isArray(data.rows)) {
        state.rows = data.rows.map((row) => ({ ...row }));
        state.updatedAt = Number(data.updatedAt ?? event.position ?? 0);
      } else if (data.op === 'upsert' && data.row) {
        const id = data.row.id;
        const idx = state.rows.findIndex((row) => row.id === id);
        if (idx >= 0) state.rows[idx] = { ...data.row };
        else state.rows.push({ ...data.row });
        state.updatedAt = Number(data.updatedAt ?? event.position ?? 0);
      } else if (data.op === 'remove' && data.id !== undefined) {
        state.rows = state.rows.filter((row) => row.id !== data.id);
        state.updatedAt = Number(data.updatedAt ?? event.position ?? 0);
      }
      return state;
    },
  });
  let current = [];
  const model = {
    projection,
    fold: (events) => { const out = foldEvents(projection, events); current = out.state.rows; return out; },
    setRows: (rows) => { current = (rows ?? []).map((row) => ({ ...row })); return current.length; },
    rows: () => current.map((row) => ({ ...row })),
    size: () => current.length,
  };
  return Object.freeze(model);
}
