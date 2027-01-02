// A01 视图层 · Button 标准声明式 API（与 A10 button 清单/外观同源）
//   Button({ variant, tone, size, icon, iconPosition, loading, disabled, ... }, '保存')
// 只产结构 VNode：类名与 data-* 由本入口统一输出，项目/页面不接触底层类名；
// 外观由 A10 components/button/default/look.css + 令牌决定，交互行为由 A02 控制器负责，
// 内部状态模型在 A03；本文件不复制外观数值与令牌。
import { h, type VNode } from '#kaiwu/view-runtime';

const PROPS = Object.freeze([
  'variant', 'tone', 'size', 'type', 'disabled', 'loading', 'icon', 'iconPosition',
  'label', 'aria-label', 'title', 'id', 'name', 'value', 'form', 'onClick',
  'href', 'target', 'rel',
]);
const ENUMS = Object.freeze({
  variant: ['solid', 'plain', 'text'],
  tone: ['brand', 'danger', 'success', 'warning', 'info'],
  size: ['sm', 'md', 'lg'],
  type: ['button', 'submit', 'reset'],
  iconPosition: ['start', 'end'],
});
const DEFAULTS = Object.freeze({
  variant: 'solid',
  tone: 'brand',
  size: 'md',
  type: 'button',
  iconPosition: 'start',
});

type ButtonEnumName = keyof typeof ENUMS;

function pickEnum(name: ButtonEnumName, value: unknown): string {
  const v: unknown = value === undefined ? DEFAULTS[name] : value;
  const allowed: readonly string[] = ENUMS[name];
  if (typeof v !== 'string' || !allowed.includes(v)) {
    throw new RangeError(`Button 属性 ${name} 不在标准取值内：${String(v)}（允许：${allowed.join(' / ')}）`);
  }
  return v;
}

function collectDataProps(props: Record<string, unknown>): Record<string, unknown> {
  const dataProps: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (PROPS.includes(key)) continue;
    if (/^(data|aria)-[a-z][a-z0-9-]*$/.test(key)) { dataProps[key] = value; continue; }
    throw new TypeError(`Button 未登记属性：${key}`);
  }
  return dataProps;
}

function resolveButtonProps(props: Record<string, unknown>, label?: unknown) {
  if (props === null || typeof props !== 'object' || Array.isArray(props)) throw new TypeError('Button 第一个参数必须是属性对象');
  const dataProps = collectDataProps(props);
  const variant = pickEnum('variant', props.variant);
  const tone = pickEnum('tone', props.tone);
  const size = pickEnum('size', props.size);
  const type = pickEnum('type', props.type);
  const iconPosition = pickEnum('iconPosition', props.iconPosition);
  if (props.icon !== undefined && (typeof props.icon !== 'string' || !props.icon.trim())) {
    throw new TypeError('Button 属性 icon 必须是非空图标名（来自 A10 icons/index.json）');
  }
  if (props.onClick !== undefined && typeof props.onClick !== 'function') throw new TypeError('Button 属性 onClick 必须是函数');
  if (props.label !== undefined && label !== undefined) throw new TypeError('Button 文案只能二选一：第二参数或 props.label');
  for (const k of ['href', 'target', 'rel']) {
    if (props[k] !== undefined && (typeof props[k] !== 'string' || !props[k].trim())) throw new TypeError(`Button 属性 ${k} 必须是非空字符串`);
  }
  return { dataProps, variant, tone, size, type, iconPosition };
}

function resolveButtonContent(props: Record<string, unknown>, label: unknown, icon?: unknown) {
  const content = label !== undefined ? label : props.label;
  const hasLabel = content !== undefined && content !== null && content !== '';
  const ariaLabel = props['aria-label'];
  if (!hasLabel && !ariaLabel) throw new Error('Button 必须提供可读名称：文案或 aria-label');
  if (!hasLabel && !icon) throw new Error('Button 无文案时必须有 icon');
  return { content, hasLabel, ariaLabel };
}

function buildButtonChildren(props: Record<string, unknown>, iconPosition: string, content: unknown, hasLabel: boolean) {
  const iconVNode = props.icon
    ? h(
        'span',
        { class: 'button__icon', 'aria-hidden': 'true' },
        // 图标规格只归 icons 资产的 .kw-icon：这里写死 width/height 会让按钮图标
        // 成了唯一一套不走规格层的图标（也就拿不到 fill:none / stroke:currentColor）。
        h('svg', { class: 'kw-icon', 'data-size': 'md', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, h('use', { href: `#icon-${props.icon}` })),
      )
    : null;
  const loading = Boolean(props.loading);
  return [
    iconVNode && iconPosition === 'start' ? iconVNode : null,
    hasLabel ? h('span', { class: 'button__label' }, String(content)) : null,
    loading ? h('span', { class: 'button__spinner', 'aria-hidden': 'true' }) : null,
    iconVNode && iconPosition === 'end' ? iconVNode : null,
  ].filter(Boolean);
}

function buildButtonAttrs(props: Record<string, unknown>, dataProps: Record<string, unknown>, resolved: Record<string, unknown>, hasLabel: boolean, ariaLabel?: unknown) {
  const disabled = Boolean(props.disabled);
  const loading = Boolean(props.loading);
  const state = disabled ? 'disabled' : loading ? 'loading' : 'default';
  return {
    baseAttrs: {
      class: 'button',
      'data-variant': resolved.variant,
      'data-tone': resolved.tone,
      'data-size': resolved.size,
      'data-state': state,
      'data-icon-only': !hasLabel ? 'true' : undefined,
      id: props.id,
      'aria-label': ariaLabel,
      title: props.title,
      ...dataProps,
    },
    disabled,
    loading,
    type: resolved.type,
  };
}

/**
 * 标准 Button 声明式入口。
 * @param {object} props 清单登记属性（未知属性直接拒绝，防止暗参数）
 * @param {string|number} [label] 按钮文案；图标按钮可用 props['aria-label'] 提供可读名称
 * @returns VNode
 */
export function Button(props: Record<string, unknown> = {}, label?: string | number): VNode {
  const resolved = resolveButtonProps(props, label);
  const { content, hasLabel, ariaLabel } = resolveButtonContent(props, label, props.icon);
  const { baseAttrs, disabled, loading, type } = buildButtonAttrs(props, resolved.dataProps, resolved, hasLabel, ariaLabel);
  const children = buildButtonChildren(props, resolved.iconPosition, content, hasLabel);
  if (props.href) {
    // 行业通用做法（Ant Design / MUI / Bootstrap .btn）：href 存在时渲染为链接 <a>，保留按钮外观但不伪装 button 语义。
    // 禁用/加载态移除 href 并声明 aria-disabled，阻止导航与激活。
    const active = !disabled && !loading;
    return h(
      'a',
      {
        ...baseAttrs,
        href: active ? props.href : undefined,
        target: props.target,
        rel: props.target === '_blank' ? (props.rel || 'noopener noreferrer') : props.rel,
        role: active ? undefined : 'link',
        tabindex: active ? undefined : '-1',
        'aria-disabled': !active ? 'true' : undefined,
        'aria-busy': loading ? 'true' : undefined,
        onClick: active ? props.onClick : (ev: { preventDefault?: () => void }) => ev?.preventDefault?.(),
      },
      children,
    );
  }
  return h(
    'button',
    {
      ...baseAttrs,
      type,
      name: props.name,
      value: props.value,
      form: props.form,
      disabled: disabled || undefined,
      'aria-disabled': loading ? 'true' : undefined,
      'aria-busy': loading ? 'true' : undefined,
      onClick: disabled || loading ? undefined : props.onClick,
    },
    children,
  );
}
