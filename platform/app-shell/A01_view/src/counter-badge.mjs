// A01 视图层 · CounterBadge 标准声明式 API（计数角标）
//   CounterBadge({ value, max = 9, tone, label })
// 规则：常驻显示；value ≤ 0 / 非有限数不渲染；封顶显示 max+（data-overflow=true）；
// 默认 aria-hidden=true，由宿主提供可读名称；显式传 label 时以 status 角色向读屏播报真实语义。
import { h } from './headless/vnode.mjs';
import { assertProps, pickEnum } from './standard-props.mjs';

const PROPS = ['value', 'max', 'tone', 'label'];
const TONES = Object.freeze(['danger', 'action']);

export function CounterBadge(props = {}, content) {
  assertProps('CounterBadge', props, PROPS);
  const tone = pickEnum('CounterBadge', 'tone', props.tone, TONES, 'danger');
  const max = props.max === undefined ? 9 : props.max;
  if (typeof max !== 'number' || !Number.isFinite(max) || max < 1) throw new RangeError('CounterBadge 属性 max 必须是 ≥1 的有限数字');
  const value = props.value === undefined && content !== undefined ? Number(content) : props.value;
  if (typeof value !== 'number' || Number.isNaN(value)) throw new TypeError('CounterBadge 必须提供数值 value');
  if (!Number.isFinite(value) || value <= 0) return null;
  const overflow = value > max;
  const text = overflow ? `${Math.floor(max)}+` : String(Math.floor(value));
  return h(
    'span',
    {
      class: 'counter-badge',
      'data-tone': tone,
      'data-overflow': overflow ? 'true' : 'false',
      'aria-hidden': props.label ? undefined : 'true',
      role: props.label ? 'status' : undefined,
      'aria-label': props.label,
    },
    h('span', { class: 'counter-badge__value' }, text),
  );
}
