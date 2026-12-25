// A01 视图层 · Tag 标准声明式 API（标签：变体/色调/尺寸/状态/可移除）
//   Tag({ variant, tone, size, selected, disabled, closable, onClick, onRemove }, '标签文案')
// 外观在 A10 look.css；移除按钮必须带可读名称（移除 + 标签名），标签本身不可聚焦除非可激活。
import { h } from './headless/vnode.mjs';
import { assertProps, pickEnum, pickBool, pickFn } from './standard-props.mjs';

const PROPS = ['variant', 'tone', 'size', 'selected', 'disabled', 'closable', 'onClick', 'onRemove', 'aria-label'];
const VARIANTS = Object.freeze(['light', 'dark', 'plain']);
const TONES = Object.freeze(['brand', 'danger', 'success', 'warning', 'info']);
const SIZES = Object.freeze(['sm', 'md']);

export function Tag(props = {}, content) {
  assertProps('Tag', props, PROPS);
  const variant = pickEnum('Tag', 'variant', props.variant, VARIANTS, 'light');
  const tone = pickEnum('Tag', 'tone', props.tone, TONES, 'brand');
  const size = pickEnum('Tag', 'size', props.size, SIZES, 'md');
  const selected = pickBool('Tag', 'selected', props.selected);
  const disabled = pickBool('Tag', 'disabled', props.disabled);
  const closable = pickBool('Tag', 'closable', props.closable);
  const onClick = pickFn('Tag', 'onClick', props.onClick);
  const onRemove = pickFn('Tag', 'onRemove', props.onRemove);
  const hasText = content !== undefined && content !== null && String(content).length > 0;
  const label = hasText ? String(content) : props['aria-label'];
  if (!label) throw new Error('Tag 必须提供可读名称：标签文案或 aria-label');
  const state = disabled ? 'disabled' : selected ? 'selected' : 'default';
  const interactive = Boolean(onClick) && !disabled;
  return h(
    'span',
    {
      class: 'tag',
      'data-variant': variant,
      'data-tone': tone,
      'data-size': size,
      'data-state': state,
      'data-interactive': interactive ? 'true' : undefined,
      'aria-selected': selected ? 'true' : undefined,
      'aria-disabled': disabled ? 'true' : undefined,
      'aria-label': hasText ? undefined : props['aria-label'],
      tabindex: interactive ? '0' : undefined,
      onClick: interactive ? onClick : undefined,
    },
    [
      h('span', { class: 'tag__label' }, label),
      closable
        ? h('button', { type: 'button', class: 'tag__remove', 'aria-label': `移除 ${label}`, disabled: disabled || undefined, onClick: (ev) => { ev?.stopPropagation?.(); if (!disabled) onRemove?.(); } }, '×')
        : null,
    ],
  );
}
