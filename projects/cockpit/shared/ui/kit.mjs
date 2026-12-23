// 驾驶舱页面公共 UI 套件：只消费 A01 标准组件声明式 API（Button/Table/Input/Select/Field/Dialog/Tabs/Tag），
// 不再输出旧 hs-* 组件类或自建表单/弹窗 DOM；交互由 A08 标准水合运行时接管。
import { view } from '#platform/app-shell';
const { h, createPageModel, Button, Table, Input, Select, Field, Dialog, Tag, Row } = view;

export const toText = (v) => (v === undefined || v === null || v === false ? '' : String(v));
const ICON_ALIAS = { columns3: 'columns', 'columns-3': 'columns', house: 'home', 'file-text': 'file', 'panel-left-close': 'panel-left' };
export const iconSvg = (name, size = 'sm', tone = 'inherit', extra = '') => {
  const id = ICON_ALIAS[name] || name;
  return h('svg', { class: `hs-icon ${extra}`.trim(), viewBox: '0 0 24 24', 'data-size': size, 'data-tone': tone, 'aria-hidden': 'true' }, h('use', { href: `#icon-${id}` }));
};

const BTN_VARIANTS = {
  primary: { variant: 'solid', tone: 'brand' },
  secondary: { variant: 'plain', tone: 'brand' },
  ghost: { variant: 'text', tone: 'brand' },
  danger: { variant: 'solid', tone: 'danger' },
  success: { variant: 'solid', tone: 'success' },
};
const PASS_ATTR = /^(data-[a-z][a-z0-9-]*|aria-[a-z][a-z0-9-]*|title|id|name|value|form)$/;

function passAttrs(attrs = {}) {
  const out = {};
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (!PASS_ATTR.test(k)) throw new TypeError(`Button 行为钩子属性仅允许 data-* / aria-* / title 等透传属性，收到：${k}`);
    out[k] = v === true ? '' : String(v);
  }
  return out;
}

/** 标准 Button 声明式入口（variant/tone 映射到 A10 标准维度，不输出私有类名）。 */
export function btn(label, { variant = 'secondary', size = 'sm', icon, type = 'button', attrs = {}, href, disabled = false, tone, dialog } = {}) {
  const mapped = BTN_VARIANTS[variant] || BTN_VARIANTS.secondary;
  const extra = { ...attrs };
  if (dialog) {
    extra['aria-haspopup'] = 'dialog';
    extra['aria-controls'] = dialog;
  }
  const props = {
    variant: mapped.variant,
    tone: tone || mapped.tone,
    size,
    type,
    disabled,
    ...(icon ? { icon: ICON_ALIAS[icon] || icon } : {}),
    ...(href ? { href } : {}),
    ...passAttrs(extra),
  };
  return Button(props, label);
}

export function iconBtn(label, icon, attrs = {}) {
  const props = {
    variant: 'text',
    tone: 'brand',
    size: 'sm',
    icon: ICON_ALIAS[icon] || icon,
    'aria-label': attrs['aria-label'] || label,
    ...passAttrs(attrs),
  };
  return Button(props, label);
}

/** 打开标准 Dialog 的触发器：用 ARIA 关联（aria-haspopup/aria-controls），由 A08 水合接管显隐。 */
export const dialogTrigger = (label, dialogId, opts = {}) => btn(label, { ...opts, dialog: dialogId });

// 驾驶舱页面模型工厂：页面只交 Page Model（标题/说明/页头动作/正文/浮层槽位），页头与正文框架由壳适配器渲染。
export function pageModel(ctx, { title, desc = '', actions = [], children = [], dialogs = [] } = {}) {
  const body = (Array.isArray(children) ? children : [children]).filter((x) => x !== null && x !== undefined && x !== false);
  const overlay = (Array.isArray(dialogs) ? dialogs : [dialogs]).filter(Boolean);
  return createPageModel({
    id: ctx.page.id,
    title,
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

export const text = (v, variant = 'body', tone = 'secondary') => h('span', { class: 'hs-text', 'data-variant': variant, 'data-tone': tone }, toText(v));

export function field({ label, name, value = '', type = 'text', placeholder = '', required = false, help = '', textarea = false, attrs = {} }) {
  const id = `fld-${name}`;
  if (textarea) {
    return Field({ id, label, hint: help || undefined, required }, h('textarea', {
      id, name, placeholder, required, rows: '4', ...attrs,
    }, toText(value)));
  }
  const a = attrs || {};
  const props = {
    id,
    name,
    label,
    type,
    value: toText(value),
    placeholder,
    required,
    hint: help || undefined,
    ...(a.readonly ? { readonly: true } : {}),
    ...(a.disabled ? { disabled: true } : {}),
    ...(a.min !== undefined ? { min: String(a.min) } : {}),
    ...(a.max !== undefined ? { max: String(a.max) } : {}),
    ...(a.step !== undefined ? { step: String(a.step) } : {}),
    ...(a.autocomplete ? { autocomplete: String(a.autocomplete) } : {}),
  };
  return Input(props);
}

export function selectField({ label, name, value = '', options = [], required = false, help = '', empty = '' }) {
  const id = `fld-${name}`;
  const opts = [
    ...(empty ? [{ value: '', label: empty }] : []),
    ...options.map((o) => ({ value: toText(o.value), label: toText(o.label) })),
  ];
  if (opts.length === 0) opts.push({ value: '', label: '暂无可选项' });
  const select = Select({
    id,
    name,
    label: required ? `${label} *` : label,
    options: opts,
    value: toText(value),
    placeholder: empty || '请选择',
    size: 'md',
  });
  return help
    ? h('div', { class: 'app-field-stack' }, [select, h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, help)])
    : select;
}

export const hiddenInput = (name, value) => h('input', { type: 'hidden', name, value: toText(value) });
export const csrf = (ctx) => h('input', { type: 'hidden', name: '_csrf', value: ctx.csrf });
export const formGrid = (children, cols = 1) => h('div', { class: `hs-form-grid is-cols-${cols}` }, children);

export function dialog({ id, title, description, children, submitText = '保存', cancelText = '取消', formAction, ctx, next, error = '', extra = null }) {
  const bodyChildren = [
    description ? h('p', { class: 'app-dialog-desc' }, description) : null,
    error ? h('p', { class: 'app-form-error', role: 'alert' }, error) : null,
    ...(Array.isArray(children) ? children : [children]).filter(Boolean),
  ];
  const formId = `dlg-form-${id}`;
  const actions = [
    extra,
    btn(cancelText, { variant: 'secondary', size: 'md', attrs: { 'data-dialog-dismiss': id } }),
    formAction ? btn(submitText, { variant: 'primary', size: 'md', type: 'submit', attrs: { form: formId } }) : null,
  ].filter(Boolean);
  const body = formAction
    ? h('div', { class: 'app-form' }, [
        h('form', { id: formId, method: 'post', action: formAction }, [
          csrf(ctx), hiddenInput('_next', next ?? ctx.page.route), ...bodyChildren,
        ]),
        h('div', { class: 'app-dialog-actions' }, actions),
      ])
    : h('div', { class: 'app-form' }, [...bodyChildren, h('div', { class: 'app-dialog-actions' }, actions)]);
  return Dialog({ id, title, open: false, size: 'md', 'aria-label': title }, body);
}

/** 标准 Table 组合：表格本体用 A01 Table；工具栏/分页用标准 Input/Button/Select；交互由 A08 水合接管。 */
export function managedTable({
  id = 'tbl', rows, columns, rowKey = (r, i) => String(i), searchPlaceholder = '搜索…', exportName = 'export.csv',
  emptyTitle = '暂无数据', emptyDesc = '', emptyIcon = 'folder', toolbarActions = [], pageSize = 20, minWidth = 960,
  defaultSort = null, searchText = null, emptyAction = null, toolbarLeft = [], showSearch = true, head = null, compactToolbar = false,
}) {
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const tableColumns = columns.map((c) => ({
    field: c.key,
    headerName: c.title || c.key || ' ',
    sortable: Boolean(c.sortable),
    resizable: false,
    hideable: c.key !== 'actions',
    align: c.align === 'right' ? 'end' : c.align === 'center' ? 'center' : 'start',
    ...(typeof c.widthPx === 'number' ? { width: c.widthPx } : {}),
  }));
  const tableRows = rows.map((r, idx) => ({ __key: String(rowKey(r, idx)), __row: r }));
  const renderCell = (row, col) => {
    const def = byKey.get(col.field);
    if (!def) return '';
    if (typeof def.render === 'function') return def.render(row.__row);
    return toText(row.__row[def.key]);
  };
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const empty = h('div', { class: 'hs-empty', 'data-table-empty': '1', hidden: total > 0 }, [
    iconSvg(emptyIcon, 'lg', 'tertiary'),
    h('div', { class: 'hs-empty-title' }, emptyTitle),
    emptyDesc ? h('div', { class: 'hs-empty-desc' }, emptyDesc) : null,
    emptyAction,
  ]);
  const pageSizes = [...new Set([10, 20, 50, 100, pageSize])].sort((a, b) => a - b);
  return h('div', { 'data-table-composition': 'true', 'data-table-id': id, 'data-export': exportName, 'data-page-size': String(pageSize), 'data-default-sort': defaultSort || '' },
    h('div', { class: 'hs-stack is-column is-gap-3 is-align-stretch is-justify-start' }, [
      head,
      Row({ kind: 'actions', overflow: 'scroll', justify: 'between', label: '表格工具栏', className: 'app-table-toolbar' }, [
        showSearch ? h('div', { class: 'app-table-search', 'data-table-search': id }, [
          Input({ id: `tbl-search-${id}`, type: 'search', size: 'md', placeholder: searchPlaceholder, 'aria-label': searchPlaceholder }),
        ]) : null,
        ...toolbarLeft,
        h('span', { class: 'app-toolbar-spacer' }),
        compactToolbar ? null : h('div', { class: 'app-table-tools' }, [
          h('div', { class: 'app-col-menu-wrap' }, [
            iconBtn('显示列', 'columns', { 'aria-label': '显示列', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': `col-menu-${id}`, 'data-popover-trigger': `col-menu-${id}` }),
            h('div', { class: 'popover app-col-menu', id: `col-menu-${id}`, role: 'dialog', 'aria-label': '显示列', 'data-placement': 'bottom-end', 'data-table-for': id, tabindex: '-1', hidden: true }, [
              h('div', { class: 'app-col-menu-title' }, '显示列'),
              h('div', { class: 'app-col-menu-list' }, columns.filter((c) => c.key !== 'actions').map((c) => h('label', { class: 'app-col-menu-item' }, [
                h('input', { type: 'checkbox', checked: true, 'data-col-toggle': c.key }),
                h('span', {}, c.title || c.key),
              ]))),
            ]),
          ]),
          h('span', { class: 'app-toolbar-sep' }),
          iconBtn('导出', 'download', { 'aria-label': '导出 CSV', 'data-export-trigger': id }),
        ]),
        compactToolbar ? null : h('span', { class: 'app-toolbar-sep' }),
        h('div', { class: 'app-table-tools' }, toolbarActions),
      ]),
      empty,
      h('div', { 'data-table-surface': id, style: `--table-min-width: ${minWidth}px;`, hidden: total === 0 }, Table({
        columns: tableColumns,
        rows: tableRows,
        rowKey: '__key',
        renderCell,
        'aria-label': `${id} 数据表格`,
      })),
      h('div', { class: 'app-table-footer', 'data-table-footer': id, hidden: total === 0 }, [
        Row({ kind: 'actions', overflow: 'scroll', justify: 'between', label: '分页', className: 'app-table-footer-row' }, [
          h('div', { class: 'app-table-footer-left' }, [
            h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary', 'data-table-count': id }, `共 ${total} 条 · 第 1/${pages} 页`),
            h('div', { class: 'app-table-page-size', 'data-table-page-size': id }, [
              Select({
                id: `tbl-size-${id}`,
                size: 'sm',
                'aria-label': '每页条数',
                value: String(pageSize),
                options: pageSizes.map((n) => ({ value: String(n), label: `${n} 条/页` })),
              }),
            ]),
          ]),
          h('nav', { class: 'app-table-pager', 'aria-label': '分页' }, [
            btn('上一页', { variant: 'secondary', size: 'sm', disabled: true, attrs: { 'data-page-prev': id } }),
            btn('下一页', { variant: 'secondary', size: 'sm', disabled: pages <= 1, attrs: { 'data-page-next': id } }),
          ]),
        ]),
      ]),
    ]));
}

export function listPageModel(ctx, opts) {
  const { title, desc, rows, columns, dialogs = [], ...rest } = opts;
  return pageModel(ctx, { title, desc, children: stack([managedTable({ ...rest, rows, columns })]), dialogs });
}

export const emptyState = ({ icon = 'folder', title = '暂无数据', desc = '', action = null } = {}) =>
  h('div', { class: 'hs-empty' }, [iconSvg(icon, 'lg', 'tertiary'), h('div', { class: 'hs-empty-title' }, title), desc ? h('div', { class: 'hs-empty-desc' }, desc) : null, action]);

const TAG_TONE = { neutral: 'brand', brand: 'brand', info: 'info', success: 'success', ok: 'success', warn: 'warning', warning: 'warning', danger: 'danger', fail: 'danger' };
export const badge = (label, tone = 'neutral') => Tag({ variant: tone === 'neutral' ? 'plain' : 'light', tone: TAG_TONE[tone] || 'brand', size: 'sm' }, toText(label));
export const badgeTone = { 已发布: 'success', 已完成: 'success', 已交付: 'success', 进行中: 'brand', 规划中: 'warn', 暂停: 'neutral', 草稿: 'neutral', 已归档: 'neutral', 收入: 'success', 支出: 'warn', 正常: 'success', 启用: 'success', 停用: 'neutral' };

export const dash = ($ => $)('—');
