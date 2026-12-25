// A01 视图层 · Popover 标准声明式 API（非模态气泡浮层）
//   Popover({ id, placement, role, label, open, className }, content)
// 对齐 WAI-ARIA APG：默认 role=dialog + aria-label；触发器用 aria-controls 指向本 id；
// 门户/碰撞翻转/外部点击/Escape 关闭在 A08 统一浮层引擎，外观在 A10 look.css。
import { h } from './headless/vnode.mjs';
import { assertProps, pickEnum, pickBool } from './standard-props.mjs';

const PROPS = ['id', 'placement', 'role', 'label', 'open', 'className'];
const PLACEMENTS = Object.freeze(['bottom-start', 'bottom-end', 'bottom', 'top-start', 'top-end', 'top', 'left-start', 'right-start']);
const ROLES = Object.freeze(['dialog', 'menu', 'listbox']);

export function Popover(props = {}, content) {
  assertProps('Popover', props, PROPS);
  const id = props.id === undefined || props.id === null ? '' : String(props.id).trim();
  if (!id) throw new Error('Popover 必须提供 id：触发器用 aria-controls 关联本面板');
  const placement = pickEnum('Popover', 'placement', props.placement, PLACEMENTS, 'bottom-start');
  const role = pickEnum('Popover', 'role', props.role, ROLES, 'dialog');
  const label = props.label === undefined || props.label === null ? '' : String(props.label).trim();
  if (!label) throw new Error('Popover 必须提供可读名称：label');
  const open = props.open === undefined ? false : pickBool('Popover', 'open', props.open);
  if (props.className !== undefined && typeof props.className !== 'string') throw new TypeError('Popover 属性 className 必须是字符串');
  return h(
    'div',
    {
      class: ['popover', props.className].filter(Boolean).join(' '),
      id,
      role,
      'aria-label': label,
      'data-placement': placement,
      'data-state': open ? 'open' : 'closed',
      tabindex: '-1',
      hidden: open ? undefined : true,
    },
    content,
  );
}
