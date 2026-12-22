// 驾驶舱项目内共用 UI 小件（只消费 skeleton 公开面 #a01 的 VNode 与无头组件渲染模型）
import { view } from '#platform/app-shell';
const { h, renderComponent, Button, Table, Input, Select, Field, Tag } = view;

const toText = (v) => (v === undefined || v === null || v === false ? '' : String(v));

export const icon = (name, cls = '') =>
  h('svg', { class: `app-icon ${cls}`.trim(), viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('use', { href: `#icon-${name}` }));

export const csrfInput = (ctx) => h('input', { type: 'hidden', name: '_csrf', value: ctx.csrf });
export const hiddenInput = (name, value) => h('input', { type: 'hidden', name, value: toText(value) });

export function card({ title, sub, actions = [], body, className = '' }) {
  return h('section', { class: `app-card ${className}`.trim() }, [
    title || actions.length
      ? h('div', { class: 'app-card-head' }, [
          h('div', {}, [
            title ? h('div', { class: 'app-card-title' }, title) : null,
            sub ? h('div', { class: 'app-card-sub' }, sub) : null,
          ]),
          actions.length ? h('div', { class: 'app-actions' }, actions) : null,
        ])
      : null,
    body,
  ]);
}

export function stat(label, value, sub = '') {
  return h('div', { class: 'app-stat' }, [
    h('div', { class: 'app-stat-label' }, label),
    h('div', { class: 'app-stat-value' }, toText(value)),
    sub ? h('div', { class: 'app-stat-sub' }, sub) : null,
  ]);
}

const BTN_STYLE = {
  primary: { variant: 'solid', tone: 'brand' },
  secondary: { variant: 'plain', tone: 'brand' },
  ghost: { variant: 'text', tone: 'brand' },
  danger: { variant: 'solid', tone: 'danger' },
};
const btnProps = ({ variant = 'secondary', size = 'sm', iconName } = {}) => {
  const mapped = BTN_STYLE[variant] || BTN_STYLE.secondary;
  return { variant: mapped.variant, tone: mapped.tone, size, ...(iconName ? { icon: iconName } : {}) };
};

export function btnLink(href, label, opts = {}) {
  return Button({ ...btnProps(opts), href }, label);
}

export function submitBtn(label, { variant = 'primary', size = 'sm', iconName, confirm, name, value } = {}) {
  return Button({
    ...btnProps({ variant, size, iconName }),
    type: 'submit',
    ...(name !== undefined ? { name } : {}),
    ...(value !== undefined ? { value } : {}),
    ...(confirm ? { 'data-confirm': confirm } : {}),
  }, label);
}

const TAG_TONES = { neutral: 'brand', brand: 'brand', info: 'info', success: 'success', ok: 'success', warn: 'warning', warning: 'warning', danger: 'danger', fail: 'danger' };
export function badge(text, tone = 'neutral') {
  return Tag({ variant: tone === 'neutral' ? 'plain' : 'light', tone: TAG_TONES[tone] || 'brand', size: 'sm' }, toText(text));
}

export function alertBox(tone, title, desc = '') {
  return renderComponent('alert', { props: { tone, title, children: desc } });
}

export function field({ label, name, value = '', type = 'text', placeholder = '', required = false, help = '', textarea = false, attrs = {} }) {
  const id = `fld-${name}`;
  if (textarea) {
    return Field({ id, label, hint: help || undefined, required }, h('textarea', {
      id, name, placeholder, required, rows: '4', ...attrs,
    }, toText(value)));
  }
  const a = attrs || {};
  return Input({
    id, name, label, type, value: toText(value), placeholder, required, hint: help || undefined,
    ...(a.readonly ? { readonly: true } : {}),
    ...(a.disabled ? { disabled: true } : {}),
    ...(a.min !== undefined ? { min: String(a.min) } : {}),
    ...(a.max !== undefined ? { max: String(a.max) } : {}),
    ...(a.step !== undefined ? { step: String(a.step) } : {}),
    ...(a.autocomplete ? { autocomplete: String(a.autocomplete) } : {}),
  });
}

export function selectField({ label, name, value = '', options = [], required = false, help = '', empty = '' }) {
  const id = `fld-${name}`;
  const opts = [
    ...(empty ? [{ value: '', label: empty }] : []),
    ...options.map((o) => ({ value: toText(o.value), label: toText(o.label) })),
  ];
  if (opts.length === 0) opts.push({ value: '', label: '暂无可选项' });
  const select = Select({
    id, name, label: required ? `${label} *` : label, options: opts, value: toText(value),
    placeholder: empty || '请选择', size: 'md',
  });
  return help ? h('div', { class: 'app-field-stack' }, [select, h('span', { class: 'app-card-sub' }, help)]) : select;
}

/** 行内标准 Select（筛选用），不输出项目私有的下拉组件类。 */
export function inlineSelect({ name, value = '', options = [], label = '', size = 'md', attrs = {} }) {
  return Select({
    id: `sel-${name}-${label || 'inline'}`,
    ...(name ? { name } : {}),
    size,
    'aria-label': label || name || '选择',
    value: toText(value),
    options: options.map((o) => (typeof o === 'object' ? { value: toText(o.value), label: toText(o.label) } : { value: toText(o), label: toText(o) })),
    ...attrs,
  });
}

export function form({ action, ctx, next, children }) {
  return h('form', { method: 'post', action, class: 'app-form' }, [
    csrfInput(ctx),
    hiddenInput('_next', next ?? ctx.page.route),
    ...children,
  ]);
}

export function table({ headers = [], rows = [], empty = '暂无数据' }) {
  const columns = headers.map((hd, i) => {
    const right = typeof hd === 'object' && hd !== null && hd.right;
    return { field: `c${i}`, headerName: typeof hd === 'string' ? hd : hd.label, align: right ? 'end' : 'start', sortable: false, resizable: false };
  });
  const data = rows.map((cells, i) => ({ __key: String(i), cells }));
  return Table({
    columns: columns.length ? columns : [{ field: 'c0', headerName: ' ' }],
    rows: data,
    rowKey: '__key',
    emptyText: empty,
    renderCell: (row, col) => {
      const cell = row.cells[Number(col.field.slice(1))];
      return cell === undefined || cell === null ? '' : cell;
    },
    'aria-label': '数据表格',
  });
}

export function statusBadge(status) {
  const map = {
    已交付: 'success', 进行中: 'info', 规划中: 'warning', 暂停: 'neutral',
    已完成: 'success', 待处理: 'warning', 已发布: 'success', 草稿: 'neutral', 已归档: 'neutral',
    正常: 'success', 异常: 'danger', 启用: 'success', 禁用: 'neutral',
    收入: 'success', 支出: 'danger', 已支付: 'success', 待支付: 'warning', 已取消: 'neutral',
  };
  return badge(status, map[status] ?? 'neutral');
}

export const money = (n) => `¥ ${Number(n || 0).toFixed(2)}`;
export const dateShort = (iso) => (iso ? String(iso).slice(0, 10) : '—');


export function pageWrap(children) {
  return h('div', { class: 'app-page' }, children);
}
