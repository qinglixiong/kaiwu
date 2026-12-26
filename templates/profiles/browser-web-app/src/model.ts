export interface TaskItem { id: string; title: string; done: boolean }
export interface AppState { items: TaskItem[] }

export function createInitialState(): AppState {
  return { items: [] };
}

export function addItem(state: AppState, title: string): AppState {
  const trimmed = title.trim();
  if (!trimmed) return state;
  return { items: [...state.items, { id: `item-${state.items.length + 1}`, title: trimmed, done: false }] };
}
