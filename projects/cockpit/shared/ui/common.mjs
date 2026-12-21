// 驾驶舱项目内共用 UI 小件（只消费 skeleton 公开面 #a01 的 VNode 与无头组件渲染模型）
import { h, renderComponent } from '#a01';

export const t = (v) => (v === undefined || v === null || v === false ? '' : String(v));

export const icon = (name, cls = '') =>
  h('svg', { class: `app-icon ${cls}`.trim(), viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('use', { href: `#icon-${name}` }));

export const csrfInput = (ctx) => h('input', { type: 'hidden', name: '_csrf', value: ctx.session.csrf });
export const hiddenInput = (name, value) => h('input', { type: 'hidden', name, value: t(value) });

export function pageHead(title, desc, actions = []) {
  return h('div', { class: 'app-page-head' }, [
    h('div', {}, [
      h('h1', { class: 'app-page-title' }, title),
      desc ? h('p', { class: 'app-page-desc' }, desc) : null,
    ]),
    actions.length ? h('div', { class: 'app-actions' }, actions) : null,
  ]);
}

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
    h('div', { class: 'app-stat-value' }, t(value)),
    sub ? h('div', { class: 'app-stat-sub' }, sub) : null,
  ]);
}

export function btnLink(href, label, { variant = 'secondary', size = 'sm', iconName } = {}) {
  return h('a', { class: `hs-btn is-${size} is-${variant}`, href }, [iconName ? icon(iconName, 'app-icon-sm') : null, label]);
}

export function submitBtn(label, { variant = 'primary', size = 'sm', iconName, confirm, name, value } = {}) {
  return h('button', {
    type: 'submit',
    class: `hs-btn is-${size} is-${variant}`,
    'data-confirm': confirm,
    name,
    value,
  }, [iconName ? icon(iconName, 'app-icon-sm') : null, label]);
}

export function badge(text, tone = 'neutral') {
  return renderComponent('badge', { props: { tone, size: 'sm', children: text } });
}

export function alertBox(tone, title, desc = '') {
  return renderComponent('alert', { props: { tone, title, children: desc } });
}

export function field({ label, name, value = '', type = 'text', placeholder = '', required = false, help = '', textarea = false, attrs = {} }) {
  const control = textarea
    ? h('textarea', { class: 'app-textarea', name, placeholder, required, ...attrs }, t(value))
    : h('input', { class: 'app-input', name, type, value: t(value), placeholder, required, ...attrs });
  return h('label', { class: 'app-field' }, [
    h('span', { class: 'app-field-label' }, [label, required ? ' *' : '']),
    control,
    help ? h('span', { class: 'app-card-sub' }, help) : null,
  ]);
}

export function selectField({ label, name, value = '', options = [], required = false, help = '', empty = '' }) {
  return h('label', { class: 'app-field' }, [
    h('span', { class: 'app-field-label' }, [label, required ? ' *' : '']),
    h('select', { class: 'app-select', name, required }, [
      empty ? h('option', { value: '' }, empty) : null,
      ...options.map((o) => h('option', { value: t(o.value), selected: String(o.value) === String(value) }, t(o.label))),
    ]),
    help ? h('span', { class: 'app-card-sub' }, help) : null,
  ]);
}

export function form({ action, ctx, next, children }) {
  return h('form', { method: 'post', action, class: 'app-form' }, [
    csrfInput(ctx),
    hiddenInput('_next', next ?? ctx.page.route),
    ...children,
  ]);
}

export function table({ headers = [], rows = [], empty = '暂无数据' }) {
  if (!rows.length) return h('div', { class: 'hs-empty' }, [h('div', { class: 'hs-empty-title' }, empty)]);
  return h('div', { class: 'app-table-wrap' }, h('table', { class: 'app-table' }, [
    h('thead', {}, h('tr', {}, headers.map((hd) => {
      const label = typeof hd === 'string' ? hd : hd.label;
      const right = typeof hd === 'object' && hd.right;
      return h('th', { class: right ? 'is-right' : undefined }, label);
    }))),
    h('tbody', {}, rows.map((cells) => h('tr', {}, cells.map((cell, i) => {
      const right = typeof headers[i] === 'object' && headers[i].right;
      return h('td', { class: right ? 'is-right' : undefined }, cell === undefined || cell === null ? '' : cell);
    })))),
  ]));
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

export function kv(label, value) {
  return h('div', { class: 'app-stat' }, [h('div', { class: 'app-stat-label' }, label), h('div', { style: { fontSize: '13px' } }, value)]);
}

export function pageWrap(children) {
  return h('div', { class: 'app-page' }, children);
}