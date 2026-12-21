/** A10 设计系统 · 数据运营槽位声明（S30）：只新增槽位，不改动既有壳交互与基线套字节。 */
export const DATA_OPS_SLOTS = Object.freeze([
  Object.freeze({ id: 'report-toolbar', region: 'content-header', order: 60, description: '报表导出与刷新工具条' }),
  Object.freeze({ id: 'dashboard-grid', region: 'content-main', order: 61, description: '声明式栅格看板区域' }),
  Object.freeze({ id: 'print-preview', region: 'overlay', order: 62, description: '打印预览与原生打印/PDF 入口' }),
  Object.freeze({ id: 'import-wizard', region: 'dialog', order: 63, description: '导入向导与异步任务进度' }),
]);
export function slotOf(id) { return DATA_OPS_SLOTS.find((s) => s.id === id) ?? null; }
