import { addItem, createInitialState } from './model.ts';
import type { AppState } from './model.ts';

let state: AppState = createInitialState();
const root = document.getElementById('app');

function render(): void {
  if (!root) return;
  root.innerHTML = '';
  const heading = document.createElement('h1');
  heading.textContent = '{{title}}';
  root.append(heading);
  const form = document.createElement('form');
  const input = document.createElement('input');
  input.name = 'title';
  input.setAttribute('aria-label', '新任务标题');
  const button = document.createElement('button');
  button.type = 'submit';
  button.textContent = '添加';
  form.append(input, button);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    state = addItem(state, input.value);
    input.value = '';
    render();
  });
  const list = document.createElement('ul');
  for (const item of state.items) {
    const li = document.createElement('li');
    li.textContent = item.title;
    list.append(li);
  }
  root.append(form, list);
}

render();
