// A01 视图层 · Field 标准声明式 API（表单字段：标签 + 控件 + 说明 + 错误）
//   Field({ label, hint, error, id, htmlFor, required, disabled }, controlVNode | placeholderString)
// 对齐 W3C WAI Forms：label for 指向控件 id，说明/错误各有 id 并由 aria-describedby 关联。
import { h } from './headless/vnode.mjs';
import { assertProps, pickBool } from './standard-props.mjs';

const PROPS = ['label', 'hint', 'error', 'id', 'htmlFor', 'required', 'disabled'];

export function Field(props = {}, content) {
  assertProps('Field', props, PROPS);
  const disabled = pickBool('Field', 'disabled', props.disabled);
  const required = pickBool('Field', 'required', props.required);
  if (props.label !== undefined && typeof props.label !== 'string') throw new TypeError('Field 属性 label 必须是字符串');
  const id = props.id || props.htmlFor;
  const hintId = id && props.hint ? `${id}-hint` : undefined;
  const errorId = id && props.error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const invalid = Boolean(props.error);

  const isVNode = content && typeof content === 'object' && typeof content.tag === 'string';
  const ownAria = { 'aria-invalid': invalid ? 'true' : undefined, 'aria-describedby': describedBy };
  const control = isVNode
    ? (() => {
        const p = content.props || {};
        const native = ['input', 'select', 'textarea'].includes(content.tag);
        const cls = native ? ['field__control', p.class].filter(Boolean).join(' ') : p.class;
        return {
          ...content,
          props: {
            ...p,
            ...(cls ? { class: cls } : {}),
            id: p.id ?? id,
            ...ownAria,
            ...(disabled ? { disabled: true } : {}),
            ...(required ? { required: true } : {}),
          },
        };
      })()
    : h('input', {
        class: 'field__control',
        type: 'text',
        id,
        value: typeof content === 'string' ? content : undefined,
        disabled: disabled || undefined,
        required: required || undefined,
        'aria-invalid': invalid ? 'true' : undefined,
        'aria-describedby': describedBy,
      });

  const state = invalid ? 'invalid' : disabled ? 'disabled' : 'default';
  return h(
    'div',
    { class: 'field', 'data-state': state },
    [
      props.label ? h('label', { class: 'field__label', for: id }, [props.label, required ? h('span', { class: 'field__required', 'aria-hidden': 'true' }, ' *') : null]) : null,
      control,
      props.hint ? h('span', { class: 'field__hint', id: hintId }, props.hint) : null,
      props.error ? h('span', { class: 'field__error', id: errorId, role: 'alert' }, props.error) : null,
    ],
  );
}
