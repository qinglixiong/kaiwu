/**
 * 本地 JSON 文件持久化：仅依赖 Node 内置模块，逻辑属于后端，不与前端共享。
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Todo, TodoInput, TodoUpdateInput } from '../contracts/types.d.ts';

export interface TodoStore {
  dataFile: string;
}

const locks = new Map<string, Promise<void>>();

async function withLock<T>(store: TodoStore, run: () => Promise<T>): Promise<T> {
  const prev = locks.get(store.dataFile) ?? Promise.resolve();
  const current = prev.then(run, run);
  locks.set(store.dataFile, current.then(() => undefined, () => undefined));
  return current;
}

async function readAll(store: TodoStore): Promise<Todo[]> {
  try {
    const raw = await readFile(store.dataFile, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Todo[]) : [];
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return [];
    throw error;
  }
}

async function writeAll(store: TodoStore, todos: readonly Todo[]): Promise<void> {
  await mkdir(dirname(store.dataFile), { recursive: true });
  const tmp = `${store.dataFile}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(todos, null, 2)}\n`, 'utf8');
  await rename(tmp, store.dataFile);
}

export async function listTodos(store: TodoStore): Promise<Todo[]> {
  return withLock(store, () => readAll(store));
}

export async function createTodo(store: TodoStore, input: TodoInput): Promise<Todo> {
  return withLock(store, async () => {
    const todos = await readAll(store);
    const todo: Todo = {
      id: randomUUID(),
      title: input.title,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    await writeAll(store, [...todos, todo]);
    return todo;
  });
}

export async function updateTodo(store: TodoStore, id: string, patch: TodoUpdateInput): Promise<Todo | null> {
  return withLock(store, async () => {
    const todos = await readAll(store);
    const index = todos.findIndex((todo) => todo.id === id);
    if (index < 0) return null;
    const current = todos[index];
    if (!current) return null;
    const updated: Todo = { ...current, ...patch };
    const next = [...todos];
    next[index] = updated;
    await writeAll(store, next);
    return updated;
  });
}

export async function deleteTodo(store: TodoStore, id: string): Promise<boolean> {
  return withLock(store, async () => {
    const todos = await readAll(store);
    const next = todos.filter((todo) => todo.id !== id);
    if (next.length === todos.length) return false;
    await writeAll(store, next);
    return true;
  });
}
