// A01 视图层 · Row 标准布局原语（非交互组件，不进入标准组件清单）
//   Row({ kind, overflow, justify, label }, [children])
// kind: content 内容行 / actions 操作行 / form 表单行 / nav 导航行
// 默认 overflow=scroll（单行不换行、容器内横向滚动）；wrap 仅 content/form 显式允许；
// collapse 仅 actions 允许，次要操作收进原生 details 更多菜单。
// 外观由 A10 layout/row/look.css + 令牌决定；表格行/表头/分页仍由 Table 统一承担。
import { h } from './headless/vnode.mjs';
import { assertProps, pickEnum, pickFn } from './standard-props.mjs';

const PROPS = ['kind', 'overflow', 'justify', 'label', 'moreLabel', 'secondary', 'children', 'className', 'onMoreToggle'];
const KINDS = Object.freeze(['content', 'actions', 'form', 'nav']);
const OVERFLOWS = Object.freeze(['scroll', 'wrap', 'collapse']);
const JUSTIFIES = Object.freeze(['start', 'between']);
const KIND_LABELS = Object.freeze({ content: '内容行', actions: '操作行', form: '表单行', nav: '导航行' });

function normalizeChildren(children) {
  if (children === undefined || children === null) return [];
  return (Array.isArray(children) ? children : [children]).flat(Infinity).filter((c) => c !== undefined && c !== null && c !== false);
}

export function Row(props = {}, content) {
  assertProps('Row', props, PROPS);
  const kind = pickEnum('Row', 'kind', props.kind, KINDS, 'content');
  const overflow = pickEnum('Row', 'overflow', props.overflow, OVERFLOWS, 'scroll');
  const justify = pickEnum('Row', 'justify', props.justify, JUSTIFIES, 'start');
  const onMoreToggle = pickFn('Row', 'onMoreToggle', props.onMoreToggle);

  if (overflow === 'wrap' && !['content', 'form'].includes(kind)) {
    throw new RangeError(`Row：kind=${kind} 不允许 overflow=wrap（仅 content / form 显式允许）`);
  }
  if (overflow === 'collapse' && kind !== 'actions') {
    throw new RangeError(`Row：kind=${kind} 不允许 overflow=collapse（仅 actions 允许）`);
  }
  if (props.secondary !== undefined && overflow !== 'collapse') {
    throw new RangeError('Row：secondary 仅在 kind=actions 且 overflow=collapse 时使用');
  }

  const label = props.label ? String(props.label) : KIND_LABELS[kind];
  const children = normalizeChildren(content !== undefined ? content : props.children);
  const secondary = normalizeChildren(props.secondary);

  const track = h(
    'div',
    {
      class: 'row__track',
      role: 'group',
      'aria-label': label,
      tabindex: overflow === 'scroll' ? '0' : undefined,
    },
    children,
  );

  const more = secondary.length
    ? h('details', { class: 'row__more', onToggle: onMoreToggle }, [
        h('summary', { class: 'row__more-trigger' }, [props.moreLabel ? String(props.moreLabel) : '更多', h('span', { class: 'row__more-caret', 'aria-hidden': 'true' }, '▾')]),
        h('div', { class: 'row__more-menu' }, secondary),
      ])
    : null;

  return h(
    'div',
    {
      class: ['row', props.className].filter(Boolean).join(' '),
      'data-kind': kind,
      'data-overflow': overflow,
      'data-justify': justify,
    },
    [track, more],
  );
}
