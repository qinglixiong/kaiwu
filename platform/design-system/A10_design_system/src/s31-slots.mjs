/** A10 设计系统 · S31 新增槽位（多语言/离线/AI 助手/审批托盘/跨租户运营台）：只新增槽位，不改壳。 */
export const S31_SLOTS = Object.freeze([
  Object.freeze({ id: 'locale-switcher', region: 'header', order: 70, description: '语言切换器（中/英/扩展语言）' }),
  Object.freeze({ id: 'offline-banner', region: 'banner', order: 71, description: '离线状态与待同步队列提示条' }),
  Object.freeze({ id: 'ai-assistant', region: 'drawer', order: 72, description: 'AI 助手面板（工具清单/差异预览）' }),
  Object.freeze({ id: 'approval-tray', region: 'drawer', order: 73, description: 'AI 写操作审批托盘' }),
  Object.freeze({ id: 'tenant-console', region: 'content-main', order: 74, description: '平台管理员跨租户运营台（仅平台管理员可见）' }),
]);
export function slotOf(id) { return S31_SLOTS.find((s) => s.id === id) ?? null; }
