// 驾驶舱页面公共 UI 套件：按原无头项目 PageShell / ListPage / ManagedTable / FormDialog / 表单控件 DOM 与类名转译。
// 只输出原外观套已定义的 hs-* 类，交互由 C05 客户端增强（搜索/排序/分页/显示列/导出/弹窗/确认）。
import { h, createPageModel } from '#a01';

export const t = (v) => (v === undefined || v === null || v === false ? '' : String(v));
const ICON_ALIAS = { columns3: 'columns', 'columns-3': 'columns', house: 'home', 'file-text': 'file', 'panel-left-close': 'panel-left' };
export const ico = (name, size = 'sm', tone = 'inherit', extra = '') => {
  const id = ICON_ALIAS[name] || name;
  return h('svg', { class: `hs-icon ${extra}`.trim(), viewBox: '0 0 24 24', 'data-size': size, 'data-tone': tone, 'aria-hidden': 'true' }, h('use', { href: `#icon-${id}` }));
};

export function btn(label, { variant = 'secondary', size = 'sm', icon, type = 'button', attrs = {}, href } = {}) {
  const cls = `hs-btn is-${size} is-${variant}`;
  const children = [icon ? ico(icon, size, variant === 'primary' ? 'inherit' : 'tertiary') : null, icon ? ' ' : null, label];
  if (href) return h('a', { class: cls, href, ...attrs }, children);
  return h('button', { type, class: cls, ...attrs }, children);
}

export function iconBtn(label, icon, attrs = {}) {
  return h('button', { type: 'button', class: 'hs-btn is-sm is-ghost', 'aria-label': label, ...attrs }, [ico(icon, 'sm', 'tertiary'), h('span', { class: 'hs-toolbar-label' }, label)]);
}

// 驾驶舱页面模型工厂：页面只交 Page Model（标题/说明/页头动作/正文/浮层槽位），页头与正文框架由壳适配器渲染。
export function pageModel(ctx, { title, desc = '', actions = [], children = [], dialogs = [] } = {}) {
  const body = (Array.isArray(children) ? children : [children]).filter((x) => x !== null && x !== undefined && x !== false);
  const overlay = (Array.isArray(dialogs) ? dialogs : [dialogs]).filter(Boolean);
  return createPageModel({
    id: ctx.page.id,
    title,
    chrome: 'shell',
    ...(desc ? { description: desc } : {}),
    ...(ctx.page.icon ? { icon: ctx.page.icon } : {}),
    actions: (Array.isArray(actions) ? actions : [actions]).filter(Boolean),
    requiredSlots: overlay.length ? ['main', 'overlay'] : ['main'],
    content: body,
    ...(overlay.length ? { slots: { overlay } } : {}),
  });
}

export const stack = (children, { row = false, gap = 3, wrap = false, between = false, center = false, extra = '' } = {}) =>
  h('div', { class: `hs-stack ${row ? 'is-row' : 'is-column'} is-gap-${gap} is-align-${center ? 'center' : (row ? 'center' : 'stretch')} is-justify-${between ? 'between' : 'start'}${wrap ? ' is-wrap' : ''} ${extra}`.trim() }, children);

export const text = (v, variant = 'body', tone = 'secondary') => h('span', { class: 'hs-text', 'data-variant': variant, 'data-tone': tone }, t(v));

export function field({ label, name, value = '', type = 'text', placeholder = '', required = false, help = '', textarea = false, attrs = {} }) {
  const id = `fld-${name}`;
  const control = textarea
    ? h('textarea', { id, class: 'hs-input-el hs-textarea-el', name, placeholder, required, ...attrs }, t(value))
    : h('input', { id, class: 'hs-input-el', name, type, value: t(value), placeholder, required, ...attrs });
  return h('div', { class: 'hs-field hs-form-field', 'data-scope': 'field', 'data-part': 'root' }, [
    h('label', { class: 'hs-field-label', for: id }, [label, required ? ' *' : '']),
    h('span', { class: 'hs-input', 'data-size': 'md' }, control),
    help ? h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, help) : null,
  ]);
}

export function selectField({ label, name, value = '', options = [], required = false, help = '', empty = '' }) {
  const id = `fld-${name}`;
  const opts = [empty ? h('option', { value: '' }, empty) : null, ...options.map((o) => h('option', { value: t(o.value), selected: String(o.value) === String(value) }, t(o.label)))];
  return h('div', { class: 'hs-field hs-form-field', 'data-scope': 'field', 'data-part': 'root' }, [
    h('label', { class: 'hs-field-label', for: id }, [label, required ? ' *' : '']),
    h('span', { class: 'hs-input', 'data-size': 'md' }, h('select', { id, class: 'hs-input-el hs-select-el', name, required }, opts)),
    help ? h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, help) : null,
  ]);
}

export const hiddenInput = (name, value) => h('input', { type: 'hidden', name, value: t(value) });
export const csrf = (ctx) => h('input', { type: 'hidden', name: '_csrf', value: ctx.session.csrf });
export const formGrid = (children, cols = 1) => h('div', { class: `hs-form-grid is-cols-${cols}` }, children);

export function dialog({ id, title, description, children, submitText = '保存', cancelText = '取消', formAction, ctx, next, error = '', extra = null }) {
  return h('div', { class: 'hs-dialog-positioner', 'data-dialog': id, hidden: true }, [
    h('div', { class: 'hs-dialog-backdrop', 'data-dialog-close': id }),
    h('div', { class: 'hs-dialog-content', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [
      h('div', { class: 'hs-dialog-head' }, [
        h('div', {}, [
          h('h2', { class: 'hs-dialog-title' }, title),
          description ? h('p', { class: 'hs-dialog-description' }, description) : null,
        ]),
        h('button', { type: 'button', class: 'hs-btn is-ghost is-sm is-icon-only hs-dialog-close', 'aria-label': '关闭', 'data-dialog-close': id }, ico('close', 'sm', 'tertiary')),
      ]),
      formAction
        ? h('form', { method: 'post', action: formAction, class: 'hs-form' }, [
            csrf(ctx), hiddenInput('_next', next ?? ctx.page.route), error ? h('p', { class: 'hs-form-error' }, error) : null, ...children,
            h('div', { class: 'hs-dialog-footer' }, [
              extra,
              h('button', { type: 'button', class: 'hs-btn is-md is-secondary', 'data-dialog-close': id }, cancelText),
              h('button', { type: 'submit', class: 'hs-btn is-md is-primary' }, submitText),
            ]),
          ])
        : h('div', null, [error ? h('p', { class: 'hs-form-error' }, error) : null, ...children, h('div', { class: 'hs-dialog-footer' }, [extra, h('button', { type: 'button', class: 'hs-btn is-md is-secondary', 'data-dialog-close': id }, cancelText)])]),
    ]),
  ]);
}

/** 表头 + 表体 + 页脚：完整复刻原 ManagedTable 静态 DOM，交互由客户端增强按 data-* 接管 */
export function managedTable({
  id = 'tbl', rows, columns, rowKey = (r, i) => String(i), searchPlaceholder = '搜索…', exportName = 'export.csv',
  emptyTitle = '暂无数据', emptyDesc = '', emptyIcon = 'folder', toolbarActions = [], pageSize = 20, minWidth = 960,
  defaultSort = null, searchText = null, emptyAction = null, toolbarLeft = [], showSearch = true, head = null, compactToolbar = false,
}) {
  const allText = (r) => (searchText ? searchText(r) : columns.map((c) => (c.text ? c.text(r) : '')).join(' ')).toLowerCase();
  const footId = `${id}-foot`;
  const colStyle = (c) => {
    const parts = [];
    if (typeof c.widthPx === 'number') parts.push(`--hs-c-shell-col-width: ${c.widthPx}px`);
    else if (c.widthVar) parts.push(`--hs-c-shell-col-width: var(${c.widthVar})`);
    return parts.join(';') || undefined;
  };
  const headCells = columns.map((c) => h('th', {
    scope: 'col', 'data-col-key': c.key, class: `hs-table-head-cell${c.align === 'right' ? ' is-align-right' : c.align === 'center' ? ' is-align-center' : ''}${c.sortable ? ' is-sortable' : ''}`,
    style: colStyle(c), 'data-sortable': c.sortable ? '1' : undefined, 'data-sort-type': c.sortType ?? 'text', 'data-column-title': c.title,
  }, [
    h('span', { class: 'hs-table-head-inner' }, c.sortable ? [c.title, ico('chevron-down', 'xs', 'tertiary', 'hs-col-sort-icon')] : c.title),
    h('span', { class: 'hs-table-col-resize', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': `调整 ${c.title} 列宽`, title: '拖拽调整列宽，双击自适应内容' }),
  ]));
  const bodyRows = rows.length ? rows.map((r, idx) => h('tr', {
    tabindex: idx === 0 ? '0' : '-1', class: 'hs-table-row', 'data-row-index': idx, 'data-state': 'idle', 'data-row-key': rowKey(r, idx),
    'data-search': allText(r), 'data-sort-name': t(r.name ?? r.title ?? ''),
  }, columns.map((c) => h('td', {
    'data-col-key': c.key, class: `hs-table-cell${c.muted ? ' is-muted' : ''}${c.mono ? ' is-mono' : ''}${c.align === 'right' ? ' is-align-right' : c.align === 'center' ? ' is-align-center' : ''}`, style: colStyle(c),
  }, h('div', { class: 'hs-table-cell-inner' }, c.render ? c.render(r) : t(r[c.key])))))) : [];
  const empty = h('div', { class: 'hs-empty', 'data-empty-state': '1', hidden: rows.length > 0 }, [
    ico(emptyIcon, 'lg', 'tertiary'),
    h('div', { class: 'hs-empty-title' }, emptyTitle),
    emptyDesc ? h('div', { class: 'hs-empty-desc' }, emptyDesc) : null,
    emptyAction,
  ]);
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return h('div', { 'data-managed-table': 'true', 'data-table-id': id, 'data-export': exportName, 'data-page-size': String(pageSize), 'data-default-sort': defaultSort || '' },
    h('div', { class: 'hs-stack is-column is-gap-3 is-align-stretch is-justify-start' }, [
      head,
      h('div', { class: 'hs-toolbar hs-managed-toolbar' }, [
        showSearch ? h('span', { class: 'hs-input hs-table-search', 'data-size': 'md' }, [ico('search', 'sm', 'tertiary'), h('input', { class: 'hs-input-el', placeholder: searchPlaceholder, value: '', 'data-table-search': id })]) : null,
        ...toolbarLeft,
        h('span', { class: 'hs-toolbar-spacer' }),
        compactToolbar ? null : h('div', { class: 'hs-toolbar-group' }, [
          h('span', { class: 'hs-popover-wrap', style: 'position:relative;display:inline-flex' }, [
            iconBtn('显示', 'columns', { 'aria-label': '显示设置', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'data-popover-trigger': `${id}-cols` }),
            h('div', { class: 'hs-popover-positioner', 'data-popover': `${id}-cols`, hidden: true, style: 'position:absolute;top:calc(100% + 6px);right:0' }, h('div', { class: 'hs-popover-content' }, [
              h('div', { class: 'hs-popover-title' }, '显示列'),
              h('div', { class: 'hs-col-menu' }, columns.filter((c) => c.key !== 'actions').map((c) => h('label', { class: 'hs-col-menu-item' }, [
                h('input', { type: 'checkbox', checked: true, 'data-col-toggle': c.key, 'data-table-for': id }),
                h('span', {}, c.title),
              ]))),
            ])),
          ]),
        ]),
        compactToolbar ? null : h('span', { class: 'hs-toolbar-sep' }),
        compactToolbar ? null : h('div', { class: 'hs-toolbar-group' }, [iconBtn('导出', 'download', { 'aria-label': '导出 CSV', 'data-export-trigger': id })]),
        compactToolbar ? null : h('span', { class: 'hs-toolbar-sep' }),
        h('div', { class: 'hs-toolbar-group' }, toolbarActions),
      ]),
      empty,
      h('div', { class: 'hs-table', 'data-density': 'comfortable', 'data-overflow': 'none', style: `--hs-c-table-min-width: ${minWidth}px;` }, [
        h('div', { class: 'hs-table-head' }, h('table', { class: 'hs-table-el' }, h('thead', { class: 'hs-table-head-row' }, h('tr', {}, headCells)))),
        h('div', { class: 'hs-table-body-frame' }, h('div', { class: 'hs-table-scroll' }, h('table', { class: 'hs-table-el' }, h('tbody', { class: 'hs-table-body' }, bodyRows)))),
        h('div', { class: 'hs-empty-inline', 'data-empty-inline': id, hidden: true }, [h('span', {}, '没有匹配的记录')]),
      ]),
      h('div', { class: 'hs-stack is-row is-gap-2 is-align-center is-justify-between is-wrap hs-managed-footer', 'data-table-footer': id }, [
        h('div', { class: 'hs-stack is-row is-gap-2 is-align-center is-justify-start is-wrap' }, [
          h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary', 'data-table-count': id }, `共 ${total} 条 · 第 1/${pages} 页`),
          h('span', { class: 'hs-select hs-managed-page-size' }, h('button', { type: 'button', class: 'hs-select-trigger', 'data-page-size-trigger': id, 'aria-haspopup': 'listbox', 'aria-expanded': 'false' }, [
            h('span', { 'data-page-size-label': id }, `${pageSize} 条/页`), ico('chevron-down', 'xs', 'inherit'),
          ])),
        ]),
        h('nav', { class: 'hs-pag', 'aria-label': 'pagination', 'data-pag': id }, [
          h('button', { type: 'button', class: 'hs-pag-btn', 'data-page-prev': id, disabled: true }, '上一页'),
          h('button', { type: 'button', class: 'hs-pag-item', 'data-page-item': '1', 'data-selected': '1', 'aria-current': 'page' }, '1'),
          h('button', { type: 'button', class: 'hs-pag-btn', 'data-page-next': id, disabled: true }, '下一页'),
        ]),
      ]),
    ]));
}

export function listPageModel(ctx, opts) {
  const { title, desc, rows, columns, dialogs = [], ...rest } = opts;
  return pageModel(ctx, { title, desc, children: stack([managedTable({ ...rest, rows, columns })]), dialogs });
}

export const emptyState = ({ icon = 'folder', title = '暂无数据', desc = '', action = null } = {}) =>
  h('div', { class: 'hs-empty' }, [ico(icon, 'lg', 'tertiary'), h('div', { class: 'hs-empty-title' }, title), desc ? h('div', { class: 'hs-empty-desc' }, desc) : null, action]);

export const badge = (label, tone = 'neutral') => h('span', { class: 'hs-badge', 'data-tone': tone }, t(label));
export const badgeTone = { 已发布: 'success', 已完成: 'success', 已交付: 'success', 进行中: 'brand', 规划中: 'warn', 暂停: 'neutral', 草稿: 'neutral', 已归档: 'neutral', 收入: 'success', 支出: 'warn', 正常: 'success', 启用: 'success', 停用: 'neutral' };

export const dash = ($ => $)('—');
