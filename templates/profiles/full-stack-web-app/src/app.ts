/**
 * 页面根组件：同一份组件在服务端由框架渲染成 HTML，在浏览器由框架 hydration 接管。
 * 组件结构与外观只消费 `assets/components/*` 的公开入口与 React 官方薄绑定。
 */
import * as React from 'react';
import { createReactButtonBinding, type ReactButtonProps } from '../assets/button/index.ts';
import { createReactDialogBinding, type ReactDialogProps } from '../assets/dialog/index.ts';

/** 组件绑定返回的是节点结构，与 JSX 的元素类型只有运行时等价：这里统一收敛一个宽松的建节点入口。 */
const h = React.createElement as unknown as (
  type: unknown,
  props?: Record<string, unknown> | null,
  ...children: unknown[]
) => React.ReactElement;
const Button = createReactButtonBinding(React) as unknown as (props?: ReactButtonProps, label?: string | number) => React.ReactElement;
const Dialog = createReactDialogBinding(React) as unknown as (props?: ReactDialogProps) => React.ReactElement;

export interface AppData {
  title: string;
  greeting: string;
  serviceOk: boolean;
}

export function App(props: AppData): React.ReactElement {
  const [aboutOpen, setAboutOpen] = React.useState(false);
  return h(
    'main',
    { className: 'app' },
    h('h1', null, props.title),
    h('p', { className: 'app__greeting', 'data-role': 'greeting' }, props.greeting + (props.serviceOk ? '（服务正常）' : '（服务异常）')),
    h(Button, { onClick: () => setAboutOpen(true), 'data-role': 'open-about' }, '这是什么页面'),
    h(
      Dialog,
      {
        open: aboutOpen,
        title: '关于这个页面',
        onOpenChange: (next: boolean) => setAboutOpen(next),
        footer: h(Button, { variant: 'plain', onClick: () => setAboutOpen(false) }, '知道了'),
      },
      h('p', null, '服务端用 React 渲染首屏标记，浏览器用同一份组件 hydration 接管交互，没有自研字符串协议参与。'),
    ),
  );
}
