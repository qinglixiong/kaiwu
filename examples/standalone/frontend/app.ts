/**
 * 浏览器入口：只负责事件与网络，视图状态由 view-model.ts 纯函数维护，renderPage 纯函数渲染。
 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import type { ApiErrorBody, Todo, TodoListResponse, TodoResponse } from '../contracts/types.d.ts';
import type { ViewModel } from './types.d.ts';
import { addTodo, createViewModel, removeTodo, toggleTodo, validateTitle, withError } from './view-model.ts';
import { renderPage } from './render.ts';

let model: ViewModel = createViewModel();

function paint(): void {
  const root = document.getElementById('app');
  if (!root) return;
  root.innerHTML = renderPage(model);
  bindEvents();
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as ApiErrorBody;
    if (body?.error?.code === ERROR_CODES.VALIDATION_ERROR) return body.error.message;
  } catch {
    // 非 JSON 响应使用默认提示
  }
  return `请求失败（${response.status}）`;
}

async function loadTodos(): Promise<void> {
  try {
    const response = await fetch(CONSTANTS.TODOS_PATH);
    if (!response.ok) throw new Error(await errorMessage(response));
    const body = (await response.json()) as TodoListResponse;
    model = createViewModel(body.todos);
  } catch (error) {
    model = withError(model, error instanceof Error ? error.message : '加载失败');
  }
  paint();
}

function bindEvents(): void {
  const form = document.getElementById('todo-form');
  const list = document.getElementById('todo-list');
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = document.getElementById('todo-title');
    const fromTarget = event.target instanceof HTMLInputElement ? event.target.value : null;
    const fromInput = input instanceof HTMLInputElement ? input.value : null;
    const raw = fromTarget ?? fromInput ?? '';
    const problem = validateTitle(raw);
    if (problem) {
      model = withError(model, problem);
      paint();
      return;
    }
    void submitTodo(raw.trim());
  });
  list?.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const id = target.dataset.id;
    const action = target.dataset.action;
    if (!id) return;
    if (action === 'toggle') void patchTodo(id);
    if (action === 'delete') void deleteTodo(id);
  });
}

async function submitTodo(title: string): Promise<void> {
  const response = await fetch(CONSTANTS.TODOS_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  if (!response.ok) {
    model = withError(model, await errorMessage(response));
    paint();
    return;
  }
  const body = (await response.json()) as TodoResponse;
  model = addTodo(model, body.todo);
  paint();
}

async function patchTodo(id: string): Promise<void> {
  const current = model.todos.find((todo) => todo.id === id);
  if (!current) return;
  const response = await fetch(`${CONSTANTS.TODOS_PATH}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ completed: !current.completed }),
  });
  if (!response.ok) {
    model = withError(model, await errorMessage(response));
    paint();
    return;
  }
  model = toggleTodo(model, id);
  paint();
}

async function deleteTodo(id: string): Promise<void> {
  const response = await fetch(`${CONSTANTS.TODOS_PATH}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!response.ok) {
    model = withError(model, await errorMessage(response));
    paint();
    return;
  }
  model = removeTodo(model, id);
  paint();
}

void loadTodos();

export type { Todo, ViewModel };
