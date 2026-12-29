/**
 * 页面根组件：只消费平台组件资产的公开入口与 React 官方薄绑定，不手写资产类名与结构。
 * 组件结构由 `assets/components/*` 的唯一实现产出，本文件只负责业务状态（对话框开合与累计次数）。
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

/** 绑定注入真实 React 运行时：绑定本身不 import 框架，也不复制状态机与外观。 */
const Button = createReactButtonBinding(React) as unknown as (props?: ReactButtonProps, label?: string | number) => React.ReactElement;
const Dialog = createReactDialogBinding(React) as unknown as (props?: ReactDialogProps) => React.ReactElement;

const TITLE = '{{title}}';

export function App(): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const [opens, setOpens] = React.useState(0);

  const openDialog = (): void => {
    setOpen(true);
    setOpens((count) => count + 1);
  };

  return h(
    'main',
    { className: 'site' },
    h(
      'header',
      { className: 'site__head' },
      h('h1', null, TITLE),
      h('p', { className: 'site__lead' }, '这个页面由平台组件资产与 React 19 官方薄绑定渲染：结构、无障碍语义与外观都来自资产，产品只提供业务状态。'),
    ),
    h(
      'section',
      { className: 'site__demo' },
      h(Button, { onClick: openDialog, 'data-role': 'open-dialog' }, '查看组件说明'),
      h('p', { className: 'site__meta', 'data-role': 'open-count' }, `已打开 ${opens} 次`),
    ),
    h(
      Dialog,
      {
        open,
        title: '组件说明',
        onOpenChange: (next: boolean) => setOpen(next),
        footer: h(Button, { variant: 'plain', onClick: () => setOpen(false), 'data-role': 'close-dialog' }, '知道了'),
      },
      h('p', null, '对话框的容器、遮罩、标题与关闭键由 dialog 资产输出；打开与关闭、焦点进入与归还由它的 React 绑定负责。'),
      h('p', null, '按钮的实底外观、悬停与按下态来自 button 资产外观层，颜色与圆角只消费设计令牌。'),
    ),
  );
}
