// A01 视图层 · Menu 标准声明式 API（菜单浮层）
//   Menu({ id, label, open, placement, items, className })
// items: [{ id, label, href?, disabled?, selected?, tone?, separator? }]
// 对齐 WAI-ARIA APG Menu：role=menu + role=menuitem；触发器 aria-haspopup=menu + aria-controls 指向本 id；
// 方向键漫游/Escape/外部点击关闭在 A08 统一浮层引擎，外观在 A10 look.css。
import { h } from './headless/vnode.mjs';
import { assertProps, pickEnum, pickBool } from './standard-props.mjs';

const PROPS = ['id', 'label', 'open', 'placement', 'items', 'className'];
const PLACEMENTS = Object.freeze(['bottom-start', 'bottom-end', 'top-start', 'top-end']);
const TONES = Object.freeze(['default', 'danger']);

function normalizeItem(id, item, index) {
  if (!item || typeof item !== 'object') throw new TypeError('Menu items 每项必须是对象');
  if (item.separator) return h('div', { class: 'menu__separator', role: 'separator', id: `${id}-sep-${index}` });
  const label = item.label === undefined || item.label === null ? '' : String(item.label).trim();
  if (!label) throw new Error('Menu item 必须提供 label');
  const key = item.id === undefined ? `${id}-item-${index}` : String(item.id);
  const tone = pickEnum('Menu', 'tone', item.tone, TONES, 'default');
  const disabled = Boolean(item.disabled);
  const selected = Boolean(item.selected);
  const attrs = {
    class: 'menu__item',
    id: key,
    role: 'menuitem',
    tabindex: '-1',
    'aria-disabled': disabled ? 'true' : undefined,
    'aria-current': selected ? 'true' : undefined,
    'data-selected': selected ? 'true' : undefined,
    'data-tone': tone === 'default' ? undefined : tone,
  };
  if (item.href !== undefined && item.href !== null && !disabled) {
    return h('a', { ...attrs, href: String(item.href), 'data-href': 'true' }, label);
  }
  return h('button', { ...attrs, type: 'button', disabled: disabled || undefined }, label);
}

export function Menu(props = {}, content) {
  assertProps('Menu', props, PROPS);
  const id = props.id === undefined || props.id === null ? '' : String(props.id).trim();
  if (!id) throw new Error('Menu 必须提供 id：触发器用 aria-controls 关联本面板');
  const label = props.label === undefined || props.label === null ? '' : String(props.label).trim();
  if (!label) throw new Error('Menu 必须提供可读名称：label');
  const placement = pickEnum('Menu', 'placement', props.placement, PLACEMENTS, 'bottom-start');
  const open = props.open === undefined ? false : pickBool('Menu', 'open', props.open);
  if (props.className !== undefined && typeof props.className !== 'string') throw new TypeError('Menu 属性 className 必须是字符串');
  const items = props.items !== undefined ? props.items : content;
  if (!Array.isArray(items) || !items.length) throw new Error('Menu 必须提供非空 items');
  return h(
    'div',
    {
      class: ['menu', props.className].filter(Boolean).join(' '),
      id,
      role: 'menu',
      'aria-label': label,
      'data-placement': placement,
      'data-state': open ? 'open' : 'closed',
      tabindex: '-1',
      hidden: open ? undefined : true,
    },
    items.map((item, index) => normalizeItem(id, item, index)),
  );
}
