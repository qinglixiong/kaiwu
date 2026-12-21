// A01 视图层 · Tooltip 标准声明式 API（文字提示）
//   Tooltip({ text, placement, open, id }, altContent?)
// 对齐 WAI-ARIA APG Tooltip：role=tooltip + aria-describedby 由触发元素指向本 id；只放短文本；
// 显示时机与 Escape 关闭在 A02 控制器，外观在 A10 look.css。
import { h } from './headless/vnode.mjs';
import { assertProps, pickEnum, pickBool } from './standard-props.mjs';

const PROPS = ['text', 'placement', 'open', 'id', 'aria-label'];
const PLACEMENTS = Object.freeze(['top', 'right', 'bottom', 'left']);

export function Tooltip(props = {}, content) {
  assertProps('Tooltip', props, PROPS);
  const placement = pickEnum('Tooltip', 'placement', props.placement, PLACEMENTS, 'top');
  const open = props.open === undefined ? true : pickBool('Tooltip', 'open', props.open);
  const text = props.text !== undefined ? props.text : typeof content === 'string' ? content : '';
  if (typeof text !== 'string' || !text.trim()) throw new Error('Tooltip 必须提供可读文本：text');
  return h(
    'div',
    {
      class: 'tooltip',
      role: 'tooltip',
      id: props.id,
      'data-placement': placement,
      'data-state': open ? 'open' : 'closed',
      hidden: open ? undefined : true,
    },
    h('span', { class: 'tooltip__text' }, text),
  );
}
