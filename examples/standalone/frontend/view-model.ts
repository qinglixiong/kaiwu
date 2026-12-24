/**
 * 前端视图模型：纯函数，不触碰 DOM / 网络 / 平台运行时。
 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { Todo } from '../contracts/types.d.ts';
import type { ViewModel } from './types.d.ts';

export function createViewModel(todos: readonly Todo[] = [], error: string | null = null): ViewModel {
  return {
    title: CONSTANTS.PAGE_TITLE,
    todos,
    error,
    maxTitleLength: CONSTANTS.MAX_TITLE_LENGTH,
  };
}

export function validateTitle(raw: string): string | null {
  const title = raw.trim();
  if (title.length < 1) return '标题不能为空';
  if (title.length > CONSTANTS.MAX_TITLE_LENGTH) return `标题不能超过 ${CONSTANTS.MAX_TITLE_LENGTH} 字`;
  return null;
}

export function addTodo(model: ViewModel, todo: Todo): ViewModel {
  return { ...model, todos: [...model.todos, todo], error: null };
}

export function toggleTodo(model: ViewModel, id: string): ViewModel {
  return {
    ...model,
    todos: model.todos.map((todo) => (todo.id === id ? { ...todo, completed: !todo.completed } : todo)),
  };
}

export function removeTodo(model: ViewModel, id: string): ViewModel {
  return { ...model, todos: model.todos.filter((todo) => todo.id !== id) };
}

export function withError(model: ViewModel, error: string | null): ViewModel {
  return { ...model, error };
}
