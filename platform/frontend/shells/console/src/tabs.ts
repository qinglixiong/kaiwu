/**
 * Tabstrip 状态机（纯函数）。
 * Tab 是当前工作上下文内打开的工作视图，不等于浏览器标签，也不等于一级导航；
 * 标签身份由 (contextKey, viewId) 决定，标题来自页面元数据，不从 DOM 猜测。
 */

export interface TabInput {
  viewId: string;
  title: string;
  /** 所属上下文（组织/工作区/项目）稳定键。 */
  contextKey: string;
  iconId?: string;
  dirty?: boolean;
  pinned?: boolean;
  closable?: boolean;
  /** 默认打开后激活；false 时仅后台打开。 */
  activate?: boolean;
}

export interface TabItem {
  id: string;
  viewId: string;
  title: string;
  contextKey: string;
  iconId?: string;
  dirty: boolean;
  pinned: boolean;
  closable: boolean;
}

export interface TabState {
  tabs: readonly TabItem[];
  activeId: string | null;
}

export interface TabCloseOutcome {
  state: TabState;
  closed: boolean;
  blocked: boolean;
  closedIds: readonly string[];
}

export const EMPTY_TAB_STATE: TabState = Object.freeze({ tabs: [], activeId: null });

export function tabIdFor(viewId: string, contextKey: string): string {
  return `${contextKey}::${viewId}`;
}

/** 打开标签：同 (contextKey, viewId) 已存在则复用并激活，不产生重复标签。 */
export function openTab(state: TabState, input: TabInput): TabState {
  const id = tabIdFor(input.viewId, input.contextKey);
  const existing = state.tabs.find((t) => t.id === id);
  if (existing) {
    const tabs = state.tabs.map((t) => {
      if (t.id !== id) return t;
      const iconId = input.iconId ?? t.iconId;
      return { ...t, title: input.title, ...(iconId !== undefined ? { iconId } : {}), dirty: input.dirty ?? t.dirty };
    });
    return { tabs, activeId: input.activate === false ? state.activeId : id };
  }
  const tab: TabItem = {
    id,
    viewId: input.viewId,
    title: input.title,
    contextKey: input.contextKey,
    ...(input.iconId !== undefined ? { iconId: input.iconId } : {}),
    dirty: input.dirty === true,
    pinned: input.pinned === true,
    closable: input.closable !== false,
  };
  const tabs = [...state.tabs, tab];
  return { tabs, activeId: input.activate === false ? state.activeId : id };
}

export function activateTab(state: TabState, id: string): TabState {
  if (!state.tabs.some((t) => t.id === id)) return state;
  return { ...state, activeId: id };
}

export function setTabDirty(state: TabState, id: string, dirty: boolean): TabState {
  return { ...state, tabs: state.tabs.map((t) => (t.id === id ? { ...t, dirty } : t)) };
}

export function togglePin(state: TabState, id: string): TabState {
  return { ...state, tabs: state.tabs.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t)) };
}

function nextActive(tabs: readonly TabItem[], removedIndex: number, currentActive: string | null): string | null {
  if (tabs.length === 0) return null;
  if (currentActive !== null && tabs.some((t) => t.id === currentActive)) return currentActive;
  const candidate = tabs[Math.min(removedIndex, tabs.length - 1)];
  return candidate ? candidate.id : null;
}

/** 关闭标签：脏内容未 force 时阻断；不可关闭/固定标签不可关闭；关闭后激活邻近标签。 */
export function closeTab(state: TabState, id: string, opts: { force?: boolean } = {}): TabCloseOutcome {
  const index = state.tabs.findIndex((t) => t.id === id);
  if (index < 0) return { state, closed: false, blocked: false, closedIds: [] };
  const tab = state.tabs[index]!;
  if (!tab.closable || tab.pinned) return { state, closed: false, blocked: false, closedIds: [] };
  if (tab.dirty && opts.force !== true) return { state, closed: false, blocked: true, closedIds: [] };
  const tabs = state.tabs.filter((t) => t.id !== id);
  return { state: { tabs, activeId: nextActive(tabs, index, state.activeId) }, closed: true, blocked: false, closedIds: [id] };
}

/** 关闭其他标签：固定标签保留；任一待关闭标签为脏且未 force 时整批阻断。 */
export function closeOtherTabs(state: TabState, keepId: string, opts: { force?: boolean } = {}): TabCloseOutcome {
  const targets = state.tabs.filter((t) => t.id !== keepId && !t.pinned);
  if (targets.some((t) => t.dirty) && opts.force !== true) return { state, closed: false, blocked: true, closedIds: [] };
  const tabs = state.tabs.filter((t) => t.id === keepId || t.pinned);
  return { state: { tabs, activeId: keepId }, closed: true, blocked: false, closedIds: targets.map((t) => t.id) };
}

/** 关闭右侧标签（不含固定标签）：脏内容未 force 时整批阻断。 */
export function closeRightTabs(state: TabState, id: string, opts: { force?: boolean } = {}): TabCloseOutcome {
  const index = state.tabs.findIndex((t) => t.id === id);
  if (index < 0) return { state, closed: false, blocked: false, closedIds: [] };
  const targets = state.tabs.slice(index + 1).filter((t) => !t.pinned && t.closable);
  if (targets.some((t) => t.dirty) && opts.force !== true) return { state, closed: false, blocked: true, closedIds: [] };
  const removed = new Set(targets.map((t) => t.id));
  const tabs = state.tabs.filter((t) => !removed.has(t.id));
  return { state: { tabs, activeId: nextActive(tabs, index, state.activeId) }, closed: true, blocked: false, closedIds: [...removed] };
}

/** 上下文切换（切组织/工作区/项目）：移除不再属于当前上下文的标签并修正激活项。 */
export function retainContextTabs(state: TabState, contextKey: string): TabState {
  const tabs = state.tabs.filter((t) => t.contextKey === contextKey);
  if (tabs.length === state.tabs.length) return state;
  const activeStill = tabs.some((t) => t.id === state.activeId);
  return { tabs, activeId: activeStill ? state.activeId : (tabs[0]?.id ?? null) };
}

/** 标签溢出：按可用宽度计算可见标签与溢出菜单标签（不压缩到不可读）。 */
export function overflowTabs(state: TabState, availableWidth: number, tabWidth: number): { visibleIds: readonly string[]; overflowIds: readonly string[] } {
  if (!Number.isFinite(tabWidth) || tabWidth <= 0) return { visibleIds: state.tabs.map((t) => t.id), overflowIds: [] };
  const capacity = Math.max(0, Math.floor(availableWidth / tabWidth));
  if (capacity >= state.tabs.length) return { visibleIds: state.tabs.map((t) => t.id), overflowIds: [] };
  const visibleIds = state.tabs.slice(0, capacity).map((t) => t.id);
  const overflowIds = state.tabs.slice(capacity).map((t) => t.id);
  return { visibleIds, overflowIds };
}
