// dialog 能力资产 · 声明式结构入口（拷源码来自 archive/legacy-platform/app-shell/A01_view/src/dialog.mjs）
// A01 视图层 · Dialog 标准声明式 API（模态对话框）
//   Dialog({ open, title, size, closable, footer }, bodyContent)
// 结构对齐 WAI-ARIA APG Dialog (Modal)：role=dialog + aria-modal + aria-labelledby；
// 焦点进入/归还、Escape 关闭等行为由 A02 控制器负责，外观在 A10 look.css。
import { h } from '#kaiwu/view-runtime';
import type { VNode } from '#kaiwu/view-runtime';
import { assertProps, pickEnum, pickBool, pickFn } from '#kaiwu/view-runtime';

export type DialogSize = 'sm' | 'md' | 'lg';

export interface DialogProps {
  open?: boolean | undefined;
  title?: string | undefined;
  size?: DialogSize | undefined;
  closable?: boolean | undefined;
  dismissible?: boolean | undefined;
  footer?: unknown;
  id?: string | undefined;
  'aria-label'?: string | undefined;
  focusReturnTo?: string | undefined;
  onClose?: ((info?: { reason?: string }) => void) | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  [key: string]: unknown;
}

export interface DialogBehaviorState {
  open: boolean;
  reason: string | null;
  openCount: number;
  closeCount: number;
}

const PROPS: readonly string[] = ['open', 'title', 'size', 'closable', 'dismissible', 'footer', 'id', 'onClose', 'onOpenChange', 'focusReturnTo', 'aria-label'];
const SIZES: readonly DialogSize[] = Object.freeze(['sm', 'md', 'lg']);

let instanceCount = 0;
function nextInstanceId(): number { instanceCount += 1; return instanceCount; }

export function Dialog(props: DialogProps = {}, content?: unknown): VNode {
  assertProps('Dialog', props, PROPS);
  const size = pickEnum('Dialog', 'size', props.size, SIZES, 'md');
  const open = props.open === undefined ? true : pickBool('Dialog', 'open', props.open);
  const closable = props.closable === undefined ? true : pickBool('Dialog', 'closable', props.closable);
  const onClose = pickFn<NonNullable<DialogProps['onClose']>>('Dialog', 'onClose', props.onClose);
  if (!props.title && !props['aria-label']) throw new Error('Dialog 必须提供可读标题：title 或 aria-label');
  // 可访问名称必须有落点：没传 id 时给标题生成一个稳定 id，避免 aria-labelledby 指向空。
  const titleId = props.title ? `${props.id ?? `dialog-${nextInstanceId()}`}-title` : undefined;
  const body = content === undefined || content === null ? '' : content;
  return h(
    'div',
    {
      class: 'dialog',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': props.title ? titleId : undefined,
      'aria-label': props.title ? undefined : props['aria-label'],
      'data-size': size,
      'data-state': open ? 'open' : 'closed',
      id: props.id,
      hidden: open ? undefined : true,
    },
    [
      h('div', { class: 'dialog__overlay', 'aria-hidden': 'true' }),
      h('div', { class: 'dialog__surface' }, [
        props.title || closable
          ? h('div', { class: `dialog__header${props.title ? '' : ' is-actions-only'}` }, [
            props.title ? h('h2', { class: 'dialog__title', id: titleId }, props.title) : null,
            closable
              ? h('button', { type: 'button', class: 'dialog__close', 'aria-label': '关闭', onClick: () => onClose?.() }, '×')
              : null,
          ])
          : null,
        h('div', { class: 'dialog__body' }, body),
        props.footer ? h('div', { class: 'dialog__footer' }, props.footer) : null,
      ]),
    ],
  );
}
export { h, cls, fragment, text, escapeHtml, renderToHtml, assertSafeUrl, SERIALIZE_PROTOCOL, assertProps, pickEnum, pickBool, pickFn, pickDataAriaProps } from '#kaiwu/view-runtime';
