// A01 视图层 · 无头组件渲染模型（展示族，框架无关 VNode）
import { h, cls, text, iconVNode } from './vnode.mjs';

export const renderBadge = ({ props: p }) =>
  h('span', { class: cls('hs-badge', p.className), 'data-tone': p.tone ?? 'neutral', 'data-size': p.size ?? 'sm' }, text(p.children));

const TONE_ICON = { info: 'info', success: 'check-circle', warning: 'alert-triangle', danger: 'alert-circle' };
export const renderAlert = ({ props: p }) => {
  const tone = p.tone ?? 'info';
  return h('div', { class: cls('hs-alert', `is-${tone}`, 'hs-alert-component', p.className), 'data-tone': tone, role: tone === 'danger' ? 'alert' : 'status' }, [
    h('span', { class: 'hs-alert-icon' }, iconVNode(p.icon ?? TONE_ICON[tone] ?? 'info', 'sm')),
    h('div', { class: 'hs-alert-body' }, [p.title ? h('div', { class: 'hs-alert-title' }, text(p.title)) : null, p.children ? h('div', { class: 'hs-alert-desc' }, text(p.children)) : null]),
  ]);
};

export const renderEmpty = ({ props: p }) =>
  h('div', { class: cls('hs-empty', p.className) }, [
    h('span', { class: 'hs-empty-icon' }, iconVNode(p.icon ?? 'inbox', 'lg')),
    h('div', { class: 'hs-empty-title' }, text(p.title ?? '暂无数据')),
    p.description ? h('div', { class: 'hs-empty-desc' }, text(p.description)) : null,
    p.action ? h('div', { class: 'hs-empty-action' }, p.action) : null,
  ]);

export const renderIcon = ({ props: p }) => iconVNode(p.name ?? 'circle', p.size ?? 'sm', p.tone ?? 'inherit', { className: p.className });

export const renderText = ({ props: p }) =>
  h(p.as ?? 'span', { class: cls('hs-text', p.className), 'data-variant': p.variant ?? 'body', 'data-tone': p.tone ?? 'primary', 'data-weight': p.weight }, text(p.children));

export const renderStack = ({ props: p }) =>
  h(p.as ?? 'div', { class: cls('hs-stack', `is-${p.direction ?? 'column'}`, `is-gap-${p.gap ?? 2}`, `is-align-${p.align ?? 'stretch'}`, `is-justify-${p.justify ?? 'start'}`, p.wrap ? 'is-wrap' : '', p.flex ? 'is-flex' : '', p.className) }, p.children);

export const renderSurface = ({ props: p }) =>
  h(p.as ?? 'div', { class: cls('hs-surface', p.className), 'data-variant': p.variant ?? 'flat', 'data-pad': p.padding ?? 'md', 'data-radius': p.radius ?? 'lg', 'data-state': p.interactive ? 'interactive' : 'idle', onClick: p.onClick }, p.children);

export const renderSkeleton = ({ props: p }) =>
  h('span', { class: cls('hs-skeleton', p.className), 'data-shape': p.shape ?? 'line', 'data-width': p.width, 'aria-hidden': 'true' });

export const renderToolbar = ({ props: p }) => h('div', { class: cls('hs-toolbar', p.className) }, p.children);

export const renderProgress = ({ props: p }) => {
  const max = p.max ?? 100;
  const indeterminate = p.value === undefined || p.value === null;
  const pct = indeterminate ? 0 : Math.round((p.value / max) * 100);
  const labelId = p.id ? `${p.id}-label` : undefined;
  return h('div', { class: cls('hs-progress-root', p.className), role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': indeterminate ? undefined : p.value, 'aria-valuetext': p.valueText ?? (indeterminate ? '进行中…' : `${pct}%`), 'aria-labelledby': p.label ? labelId : undefined }, [
    p.label || p.valueText
      ? h('div', { class: 'hs-progress-header' }, [
          p.label ? h('span', { class: 'hs-progress-label', id: labelId }, text(p.label)) : h('span', {}),
          h('span', { class: 'hs-progress-value' }, text(p.valueText ?? (indeterminate ? '进行中…' : `${pct}%`))),
        ])
      : null,
    h('div', { class: 'hs-progress-track', 'data-state': indeterminate ? 'indeterminate' : 'determinate' }, h('div', { class: 'hs-progress-range', style: { width: `${pct}%` } })),
  ]);
};

export const renderField = ({ props: p }) => {
  const invalid = Boolean(p.invalid || p.error);
  return h('div', { class: cls('hs-field', p.className), 'data-invalid': invalid ? 'true' : undefined, 'data-disabled': p.disabled ? 'true' : undefined, 'data-required': p.required ? 'true' : undefined }, [
    p.label ? h('label', { class: 'hs-field-label', for: p.for }, [text(p.label), p.required ? h('span', { class: 'hs-field-required', 'aria-hidden': 'true' }, ' *') : null]) : null,
    p.children,
    p.error ? h('div', { class: 'hs-field-error', role: 'alert' }, text(p.error)) : p.helper ? h('div', { class: 'hs-field-helper' }, text(p.helper)) : null,
  ]);
};

export const renderCodeview = ({ props: p, state, dispatch }) => {
  const copied = Boolean(state?.copied);
  return h('div', { class: cls('hs-codeview', p.className), 'data-state': copied ? 'copied' : 'idle' }, [
    h('pre', { class: 'hs-codeview-pre' }, h('code', { class: 'hs-codeview-code', 'data-language': p.language }, text(p.code ?? ''))),
    p.copyable === false
      ? null
      : h('span', { class: 'hs-codeview-copy' }, h('button', { type: 'button', class: 'hs-btn is-ghost is-sm is-icon-only', 'aria-label': copied ? '已复制' : '复制代码', title: copied ? '已复制' : '复制代码', onClick: () => dispatch({ type: 'copy.request' }) }, iconVNode(copied ? 'check' : 'copy', 'sm'))),
  ]);
};
