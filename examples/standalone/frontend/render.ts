/**
 * 页面渲染：纯函数，相同 ViewModel 必然得到相同 HTML 字符串。
 */
import type { Todo } from '../contracts/types.d.ts';
import type { ViewModel } from './types.d.ts';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderTodo(todo: Todo): string {
  const checked = todo.completed ? ' checked' : '';
  const done = todo.completed ? ' class="done"' : '';
  const id = escapeHtml(todo.id);
  return `<li${done}>
    <label><input type="checkbox" data-action="toggle" data-id="${id}"${checked}> ${escapeHtml(todo.title)}</label>
    <button type="button" data-action="delete" data-id="${id}">删除</button>
  </li>`;
}

export function renderPage(model: ViewModel): string {
  const items = model.todos.length
    ? model.todos.map(renderTodo).join('\n')
    : '<li class="empty">暂无待办，添加一条试试。</li>';
  const error = model.error ? `<p class="error" role="alert">${escapeHtml(model.error)}</p>` : '';
  const doneCount = model.todos.filter((todo) => todo.completed).length;
  return `<main>
  <h1>${escapeHtml(model.title)}</h1>
  <p class="summary">共 ${model.todos.length} 条 · 已完成 ${doneCount} 条</p>
  <form id="todo-form">
    <input id="todo-title" name="title" maxlength="${model.maxTitleLength}" placeholder="输入待办标题" autocomplete="off">
    <button type="submit">添加</button>
  </form>
  ${error}
  <ul id="todo-list">
${items}
  </ul>
</main>`;
}
