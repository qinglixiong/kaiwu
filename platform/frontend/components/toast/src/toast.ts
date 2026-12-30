// A01 视图层 · Toast 标准声明式 API（轻提示）
//   Toast({ tone, title, open, dismissible, icon, onClose }, '消息正文')
// 对齐 WAI-ARIA：成功/信息用 role=status + aria-live=polite；错误/警告升为 role=alert + assertive；
// 关闭按钮可读名称写成「关闭 + 消息标题」，同一时刻只保留一条（不堆叠）。
import { h, type VNode } from '#kaiwu/view-runtime';
import { assertProps, pickEnum, pickBool, pickFn } from './standard-props.ts';

const PROPS = ['tone', 'title', 'open', 'dismissible', 'icon', 'id', 'onClose'];
const TONES = Object.freeze(['brand', 'success', 'warning', 'danger', 'info']);

export function Toast(props: Record<string, unknown> = {}, content?: string): VNode {
  assertProps('Toast', props, PROPS);
  const tone = pickEnum('Toast', 'tone', props.tone, TONES, 'brand');
  const open = props.open === undefined ? true : pickBool('Toast', 'open', props.open);
  const dismissible = props.dismissible === undefined ? true : pickBool('Toast', 'dismissible', props.dismissible);
  const onClose = pickFn('Toast', 'onClose', props.onClose);
  const text = content !== undefined && content !== null ? String(content) : '';
  if (!text) throw new Error('Toast 必须提供消息正文（第二参数）');
  const urgent = tone === 'danger' || tone === 'warning';
  const role = urgent ? 'alert' : 'status';
  const label = props.title ? `${props.title}：${text}` : text;
  return h(
    'div',
    {
      class: 'toast',
      role,
      'aria-live': urgent ? 'assertive' : 'polite',
      'aria-atomic': 'true',
      'data-tone': tone,
      'data-state': open ? 'open' : 'closed',
      id: props.id,
      hidden: open ? undefined : true,
    },
    [
      props.icon
        ? h('span', { class: 'toast__icon', 'aria-hidden': 'true' }, h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, h('use', { href: `#icon-${props.icon}` })))
        : null,
      h('span', { class: 'toast__text' }, props.title ? [h('strong', { class: 'toast__title' }, props.title), ' ', text] : text),
      dismissible
        ? h('button', { type: 'button', class: 'toast__close', 'aria-label': `关闭 ${props.title || text}`, onClick: () => onClose?.() }, '×')
        : null,
    ],
  );
}
