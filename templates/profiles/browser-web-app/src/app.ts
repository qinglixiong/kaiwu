/**
 * 浏览器应用根组件：业务状态仍由 `model.ts` 的纯函数维护，视图与交互由真实框架（React 19）承担。
 * 组件结构与外观只消费 `assets/components/*` 的公开入口与 React 官方薄绑定。
 */
import * as React from 'react';
import { createReactButtonBinding, type ReactButtonProps } from '../assets/button/index.ts';
import { createReactDialogBinding, type ReactDialogProps } from '../assets/dialog/index.ts';
import { addItem, createInitialState } from './model.ts';
import type { AppState } from './model.ts';

/** 组件绑定返回的是节点结构，与 JSX 的元素类型只有运行时等价：这里统一收敛一个宽松的建节点入口。 */
const h = React.createElement as unknown as (
  type: unknown,
  props?: Record<string, unknown> | null,
  ...children: unknown[]
) => React.ReactElement;
const Button = createReactButtonBinding(React) as unknown as (props?: ReactButtonProps, label?: string | number) => React.ReactElement;
const Dialog = createReactDialogBinding(React) as unknown as (props?: ReactDialogProps) => React.ReactElement;

const TITLE = '{{title}}';

export function App(): React.ReactElement {
  const [state, setState] = React.useState<AppState>(createInitialState());
  const [draft, setDraft] = React.useState('');
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const submit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setState((current) => addItem(current, draft));
    setDraft('');
  };

  const clearAll = (): void => {
    setState(createInitialState());
    setConfirmOpen(false);
  };

  return h(
    'main',
    { className: 'app' },
    h('h1', null, TITLE),
    h(
      'form',
      { className: 'app__form', onSubmit: submit },
      h('input', {
        name: 'title',
        value: draft,
        placeholder: '新任务标题',
        'aria-label': '新任务标题',
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => setDraft(event.target.value),
      }),
      h(Button, { type: 'submit', 'data-role': 'add-item' }, '添加'),
      h(Button, { variant: 'text', tone: 'danger', onClick: () => setConfirmOpen(true), disabled: state.items.length === 0, 'data-role': 'clear-items' }, '清空'),
    ),
    state.items.length === 0
      ? h('p', { className: 'app__empty', 'data-role': 'empty' }, '还没有任务，添加第一条。')
      : h('ul', { className: 'app__list' }, state.items.map((item) => h('li', { key: item.id, 'data-role': 'item' }, item.title))),
    h(
      Dialog,
      {
        open: confirmOpen,
        title: '清空全部任务',
        onOpenChange: (next: boolean) => setConfirmOpen(next),
        footer: [
          h(Button, { key: 'cancel', variant: 'plain', onClick: () => setConfirmOpen(false) }, '取消'),
          h(Button, { key: 'confirm', tone: 'danger', onClick: clearAll, 'data-role': 'confirm-clear' }, '清空'),
        ],
      },
      h('p', null, `当前 ${state.items.length} 条任务，清空后不可撤销。`),
    ),
  );
}
