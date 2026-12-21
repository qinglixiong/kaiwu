// A01 视图层 · 无头组件渲染模型（交互族，框架无关 VNode；只读 state/props，不持状态）
import { h, cls, text, portal, iconVNode } from './vnode.mjs';

const focusKey = (dispatch) => (e) => {
  if (e?.key === 'Enter' || e?.key === ' ') dispatch({ type: 'toggle' });
};

export const renderButton = ({ props: p }) => {
  const inert = Boolean(p.disabled || p.loading);
  return h(
    'button',
    {
      type: p.type ?? 'button',
      disabled: inert,
      class: cls('hs-btn', `is-${p.size ?? 'md'}`, `is-${p.variant ?? 'secondary'}`, p.iconOnly ? 'is-icon-only' : '', p.className),
      'data-loading': p.loading ? '' : undefined,
      'aria-label': p['aria-label'],
      title: p.title,
      onClick: p.onClick,
    },
    [p.loading ? h('span', { class: 'spinner' }) : null, p.children],
  );
};

export const renderInput = ({ props: p, state: st, dispatch }) => {
  const state = st ?? { value: p.value ?? p.defaultValue ?? '', revealed: false };
  const isPassword = p.type === 'password';
  const effectiveType = isPassword && state.revealed ? 'text' : (p.type ?? 'text');
  const hasValue = String(state.value ?? '').length > 0;
  const el = p.multiline
    ? h('textarea', { class: 'hs-input-el', id: p.id, 'data-focus-key': 'input', name: p.name, rows: p.rows ?? 3, placeholder: p.placeholder, disabled: p.disabled, value: state.value ?? '', onInput: (e) => dispatch({ type: 'input.change', value: e?.target?.value ?? '' }) })
    : h('input', {
        class: 'hs-input-el', id: p.id, 'data-focus-key': 'input', name: p.name, type: effectiveType, placeholder: p.placeholder, disabled: p.disabled,
        autocomplete: p.autocomplete ?? 'off', value: state.value ?? '',
        'aria-invalid': p.invalid ? 'true' : undefined,
        onInput: (e) => dispatch({ type: 'input.change', value: e?.target?.value ?? '' }),
      });
  return h(
    'span',
    {
      class: cls('hs-input', p.className), 'data-size': p.inputSize ?? 'md', 'data-multiline': p.multiline || undefined,
      'data-invalid': p.invalid || undefined, 'data-disabled': p.disabled || undefined,
    },
    [
      p.prefix ?? null,
      el,
      p.clearable && !p.disabled && hasValue
        ? h('button', { type: 'button', class: 'hs-input-clear', 'aria-label': '清除输入', onClick: () => dispatch({ type: 'input.clear' }) }, iconVNode('close', 'sm', 'tertiary'))
        : null,
      isPassword && p.revealable
        ? h('button', { type: 'button', class: 'hs-input-reveal', 'aria-label': state.revealed ? '隐藏密码' : '显示密码', 'aria-pressed': state.revealed ? 'true' : 'false', disabled: p.disabled, onClick: () => dispatch({ type: 'reveal.change' }) }, iconVNode(state.revealed ? 'eye-off' : 'eye', 'sm', 'tertiary'))
        : p.suffix ?? null,
    ],
  );
};

export const renderCheckbox = ({ props: p, state, dispatch }) => {
  const checked = Boolean(state?.checked);
  return h('span', { class: cls('hs-checkbox', p.className), 'data-state': checked ? 'checked' : 'unchecked', 'data-disabled': p.disabled || undefined }, [
    h('span', { class: 'hs-checkbox-control', role: 'checkbox', 'aria-checked': checked ? 'true' : 'false', 'aria-disabled': p.disabled ? 'true' : undefined, tabindex: p.disabled ? undefined : '0', 'data-state': checked ? 'checked' : 'unchecked', onClick: () => !p.disabled && dispatch({ type: 'toggle' }), onKeydown: (e) => !p.disabled && focusKey(dispatch)(e) }, checked ? h('span', { class: 'hs-checkbox-indicator' }, iconVNode('check', 'xs')) : null),
    p.label ? h('span', { class: 'hs-checkbox-label', onClick: () => !p.disabled && dispatch({ type: 'toggle' }) }, text(p.label)) : null,
    h('input', { type: 'checkbox', class: 'hs-checkbox-input', name: p.name, value: p.value, checked, disabled: p.disabled, tabindex: '-1', 'aria-hidden': 'true', hidden: true, onChange: () => !p.disabled && dispatch({ type: 'toggle' }) }),
  ]);
};

export const renderSwitch = ({ props: p, state, dispatch }) => {
  const checked = Boolean(state?.checked);
  return h('span', { class: cls('hs-switch', p.className), 'data-size': p.size ?? 'md', 'data-state': checked ? 'checked' : 'unchecked', 'data-disabled': p.disabled || undefined }, [
    h('button', { type: 'button', class: 'hs-switch-control', role: 'switch', 'aria-checked': checked ? 'true' : 'false', 'aria-disabled': p.disabled ? 'true' : undefined, disabled: p.disabled, onClick: () => dispatch({ type: 'toggle' }) }, h('span', { class: 'hs-switch-thumb' })),
    p.label ? h('span', { class: 'hs-switch-label', onClick: () => !p.disabled && dispatch({ type: 'toggle' }) }, text(p.label)) : null,
    h('input', { type: 'checkbox', name: p.name, checked, disabled: p.disabled, hidden: true, tabindex: '-1', 'aria-hidden': 'true', onChange: () => !p.disabled && dispatch({ type: 'toggle' }) }),
  ]);
};

export const renderSelect = ({ props: p, state, dispatch }) => {
  const items = (p.items ?? []).map((it) => (typeof it === 'string' ? { label: it, value: it } : it));
  const current = items.find((it) => it.value === state?.value);
  const open = Boolean(state?.open);
  const baseId = p.id ?? 'hs-select';
  const listId = `${baseId}-listbox`;
  return h('div', { class: cls('hs-select', p.className), 'data-state': open ? 'open' : 'closed', 'data-disabled': p.disabled || undefined }, [
    h(
      'button',
      {
        type: 'button', class: 'hs-select-trigger', role: 'combobox', 'aria-haspopup': 'listbox', 'aria-expanded': open ? 'true' : 'false',
        'aria-controls': listId, 'aria-disabled': p.disabled ? 'true' : undefined, disabled: p.disabled,
        onClick: () => dispatch({ type: 'toggle' }), onKeydown: (e) => dispatch({ type: 'keydown', key: e?.key }),
      },
      [
        h('span', { class: 'hs-select-value', 'data-placeholder': current ? undefined : 'true' }, current ? text(current.label) : text(p.placeholder ?? '请选择')),
        h('span', { class: 'hs-select-indicator' }, iconVNode('chevron-down', 'xs')),
      ],
    ),
    p.name ? h('input', { type: 'hidden', name: p.name, value: state?.value ?? '' }) : null,
    open
      ? portal(
          h('div', { class: 'hs-select-positioner' }, h('div', { class: 'hs-select-content', id: listId, role: 'listbox', tabindex: '-1' }, items.map((it, i) =>
            h(
              'div',
              {
                class: 'hs-select-item', role: 'option', 'data-value': it.value, 'aria-selected': it.value === state?.value ? 'true' : 'false',
                'aria-disabled': it.disabled ? 'true' : undefined, 'data-highlighted': state?.highlighted === i ? '' : undefined,
                'data-state': it.value === state?.value ? 'checked' : 'unchecked',
                onClick: () => !it.disabled && dispatch({ type: 'select', value: it.value }),
                onPointermove: () => !it.disabled && dispatch({ type: 'highlight', index: i }),
              },
              [h('span', { class: 'hs-select-item-text' }, text(it.label)), it.value === state?.value ? h('span', { class: 'hs-select-item-indicator' }, iconVNode('check', 'xs')) : null],
            ),
          ))),
        )
      : null,
  ]);
};

export const renderDialog = ({ props: p, state, dispatch }) => {
  const open = Boolean(state?.open);
  if (!open) return null;
  const baseId = p.id ?? 'hs-dialog';
  const titleId = p.title ? `${baseId}-title` : undefined;
  const descId = p.description ? `${baseId}-desc` : undefined;
  return portal(
    h('div', { class: 'hs-dialog-wrap', 'data-scope': 'dialog' }, [
      h('div', { class: 'hs-dialog-backdrop', 'data-scope': 'dialog', onClick: () => p.dismissible !== false && dispatch({ type: 'close', reason: 'backdrop' }) }),
      h('div', { class: 'hs-dialog-positioner', 'data-scope': 'dialog' }, h('div', { class: 'hs-dialog-content', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, 'aria-describedby': descId, 'data-size': p.size ?? 'md', tabindex: '-1', onKeydown: (e) => dispatch({ type: 'keydown', key: e?.key }) }, [
        p.title ? h('h2', { class: 'hs-dialog-title', id: titleId }, text(p.title)) : null,
        p.description ? h('p', { class: 'hs-dialog-description', id: descId }, text(p.description)) : null,
        p.children ?? null,
        p.footer ? h('div', { class: 'hs-dialog-footer' }, p.footer) : null,
        h('button', { type: 'button', class: 'hs-dialog-close', 'aria-label': '关闭', onClick: () => dispatch({ type: 'close', reason: 'button' }) }, iconVNode('x', 'sm')),
      ])),
    ]),
  );
};

export const renderSheet = ({ props: p, state, dispatch }) => {
  const open = Boolean(state?.open);
  if (!open) return null;
  const side = p.side ?? 'right';
  const titleId = p.title ? `${p.id ?? 'hs-sheet'}-title` : undefined;
  return portal(
    h('div', { class: 'hs-sheet-wrap', 'data-scope': 'dialog' }, [
      h('div', { class: 'hs-sheet-backdrop', onClick: () => p.dismissible !== false && dispatch({ type: 'close', reason: 'backdrop' }) }),
      h('div', { class: cls('hs-sheet-positioner', side === 'bottom' || side === 'top' ? 'hs-sheet-bottom' : ''), 'data-side': side }, h('div', { class: 'hs-sheet-content', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, 'data-side': side, tabindex: '-1', onKeydown: (e) => dispatch({ type: 'keydown', key: e?.key }) }, [
        p.title ? h('h2', { class: 'hs-sheet-title', id: titleId }, text(p.title)) : null,
        p.children ?? null,
        p.footer ? h('div', { class: 'hs-sheet-footer' }, p.footer) : null,
        h('button', { type: 'button', class: 'hs-sheet-close', 'aria-label': '关闭', onClick: () => dispatch({ type: 'close', reason: 'button' }) }, iconVNode('x', 'sm')),
      ])),
    ]),
  );
};

export const renderPopover = ({ props: p, state, dispatch }) => {
  const open = Boolean(state?.open);
  const trigger = typeof p.trigger === 'object' && p.trigger ? p.trigger : h('span', {}, text(p.trigger ?? '打开'));
  const titleId = p.title ? `${p.id ?? 'hs-popover'}-title` : undefined;
  return h('span', { class: 'hs-popover-root', 'data-state': open ? 'open' : 'closed' }, [
    h('span', { class: 'hs-popover-trigger', 'aria-expanded': open ? 'true' : 'false', 'aria-haspopup': 'dialog', onClick: () => dispatch({ type: 'toggle' }), onKeydown: (e) => dispatch({ type: 'keydown', key: e?.key }) }, trigger),
    open
      ? portal(h('div', { class: 'hs-popover-positioner' }, h('div', { class: 'hs-popover-content', role: 'dialog', 'aria-labelledby': titleId, tabindex: '-1', onKeydown: (e) => dispatch({ type: 'keydown', key: e?.key }) }, [
          p.title ? h('div', { class: 'hs-popover-title', id: titleId }, text(p.title)) : null,
          p.children ?? null,
          h('span', { class: 'hs-popover-arrow' }),
          h('button', { type: 'button', class: 'hs-popover-close', 'aria-label': '关闭', onClick: () => dispatch({ type: 'close', reason: 'button' }) }, iconVNode('x', 'xs')),
        ])))
      : null,
  ]);
};

export const renderMenu = ({ props: p, state, dispatch }) => {
  const items = p.items ?? [];
  const open = Boolean(state?.open);
  const trigger = typeof p.trigger === 'object' && p.trigger ? p.trigger : h('span', {}, text(p.trigger ?? '菜单'));
  return h('span', { class: 'hs-menu-root', 'data-state': open ? 'open' : 'closed' }, [
    h('button', { type: 'button', class: 'hs-menu-trigger', 'aria-haspopup': 'menu', 'aria-expanded': open ? 'true' : 'false', onClick: () => dispatch({ type: 'toggle' }), onKeydown: (e) => dispatch({ type: 'keydown', key: e?.key }) }, trigger),
    open
      ? portal(h('div', { class: 'hs-menu-positioner' }, h('div', { class: 'hs-menu-content', role: 'menu', tabindex: '-1', onKeydown: (e) => dispatch({ type: 'keydown', key: e?.key }) }, items.map((it, i) =>
          h(
            'div',
            {
              class: cls('hs-menu-item', it.danger ? 'is-danger' : ''), role: it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem',
              'aria-checked': it.checked !== undefined ? (it.checked ? 'true' : 'false') : undefined,
              'aria-disabled': it.disabled ? 'true' : undefined, 'data-highlighted': state?.highlighted === i ? '' : undefined,
              'data-danger': it.danger ? '' : undefined,
              onClick: () => !it.disabled && dispatch({ type: 'select', id: it.id }),
              onPointermove: () => !it.disabled && dispatch({ type: 'highlight', index: i }),
            },
            [text(it.label), it.checked ? iconVNode('check', 'xs', 'inherit', { className: 'hs-menu-item-check' }) : null],
          ),
        ))))
      : null,
  ]);
};

export const renderTooltip = ({ props: p, state, dispatch }) => {
  const open = Boolean(state?.open);
  const tipId = `${p.id ?? 'hs-tooltip'}-content`;
  const trigger = typeof p.children === 'object' && p.children ? p.children : h('span', {}, text(p.children ?? ''));
  return h('span', { class: 'hs-tooltip-root', 'data-state': open ? 'open' : 'closed' }, [
    h('span', {
      class: 'hs-tooltip-trigger', tabindex: '0', 'aria-describedby': open ? tipId : undefined,
      onPointerenter: () => dispatch({ type: 'pointer.enter' }), onPointerleave: () => dispatch({ type: 'pointer.leave' }),
      onFocus: () => dispatch({ type: 'focus' }), onBlur: () => dispatch({ type: 'blur' }),
      onKeydown: (e) => dispatch({ type: 'keydown', key: e?.key }),
    }, trigger),
    open ? portal(h('div', { class: 'hs-tooltip-positioner', 'data-scope': 'tooltip' }, h('div', { class: 'hs-tooltip-content', id: tipId, role: 'tooltip', 'data-scope': 'tooltip' }, [text(p.content), h('span', { class: 'hs-tooltip-arrow' })]))) : null,
  ]);
};

export const renderToast = ({ props: p, state, dispatch }) => {
  const toasts = state?.toasts ?? [];
  return h('div', { class: cls('hs-toast-viewport', p.className), role: 'region', 'aria-label': '通知', 'data-placement': p.placement ?? 'bottom-end' }, toasts.map((t) =>
    h('div', { class: 'hs-toast-root', 'data-type': t.type, role: t.type === 'error' || t.type === 'danger' ? 'alert' : 'status', 'data-toast-id': t.id }, [
      h('div', { class: 'hs-toast-title' }, text(t.title)),
      t.description ? h('div', { class: 'hs-toast-description' }, text(t.description)) : null,
      h('button', { type: 'button', class: 'hs-toast-close', 'aria-label': '关闭通知', onClick: () => dispatch({ type: 'dismiss', id: t.id }) }, iconVNode('x', 'xs')),
    ]),
  ));
};

export const renderTabs = ({ props: p, state, dispatch }) => {
  const items = (p.items ?? []).map((it) => (typeof it === 'string' ? { value: it, label: it } : it));
  const baseId = p.id ?? 'hs-tabs';
  const value = state?.value ?? p.value ?? p.defaultValue ?? items[0]?.value;
  const focused = state?.focused ?? value;
  const panel = p.panels && typeof p.panels === 'object' ? p.panels[value] : undefined;
  return h('div', { class: cls('hs-tabs', p.className), 'data-orientation': p.orientation ?? 'horizontal' }, [
    h('div', { class: 'hs-tabs-list', role: 'tablist', 'aria-orientation': p.orientation ?? 'horizontal', onKeydown: (e) => dispatch({ type: 'keydown', key: e?.key }) }, [
      ...items.map((it) => h('button', {
        type: 'button', class: 'hs-tabs-trigger', role: 'tab', id: `${baseId}-tab-${it.value}`, 'aria-selected': it.value === value ? 'true' : 'false',
        'aria-controls': `${baseId}-panel-${it.value}`, 'aria-disabled': it.disabled ? 'true' : undefined, disabled: it.disabled,
        tabindex: it.disabled ? undefined : (it.value === focused || (focused === undefined && it.value === value) ? '0' : '-1'),
        'data-state': it.value === value ? 'active' : 'inactive',
        onClick: () => !it.disabled && dispatch({ type: 'select', value: it.value }),
        onFocus: () => dispatch({ type: 'focus', value: it.value }),
      }, [it.icon ?? null, text(it.label)])),
      h('span', { class: 'hs-tabs-indicator', 'aria-hidden': 'true' }),
    ]),
    panel !== undefined
      ? h('div', { class: 'hs-tabs-content', role: 'tabpanel', id: `${baseId}-panel-${value}`, 'aria-labelledby': `${baseId}-tab-${value}`, tabindex: '0' }, panel)
      : p.children ?? null,
  ]);
};

export const renderPagination = ({ props: p, state, dispatch }) => {
  const pageSize = p.pageSize ?? 10;
  const total = Math.max(1, Math.ceil((p.count ?? 0) / pageSize));
  const page = Math.min(Math.max(1, state?.page ?? p.page ?? 1), total);
  const sib = p.siblingCount ?? 1;
  const set = new Set([1, total]);
  for (let i = page - sib; i <= page + sib; i++) if (i >= 1 && i <= total) set.add(i);
  const sorted = [...set].sort((a, b) => a - b);
  const nodes = [];
  let prev = 0;
  for (const pg of sorted) {
    if (pg - prev > 1) nodes.push(h('span', { class: 'hs-pag-ellipsis', 'aria-hidden': 'true' }, '…'));
    nodes.push(h('button', {
      type: 'button', class: 'hs-pag-item', 'data-page': String(pg), 'aria-label': `第 ${pg} 页`, 'aria-current': pg === page ? 'page' : undefined,
      'data-state': pg === page ? 'active' : undefined, tabindex: pg === page ? '0' : undefined,
      onClick: () => dispatch({ type: 'page.change', page: pg }),
    }, String(pg)));
    prev = pg;
  }
  return h('nav', { class: cls('hs-pag', p.className), 'aria-label': '分页', onKeydown: (e) => dispatch({ type: 'keydown', key: e?.key }) }, [
    h('button', { type: 'button', class: 'hs-pag-btn', disabled: page <= 1, 'aria-label': '上一页', onClick: () => dispatch({ type: 'prev' }) }, '上一页'),
    ...nodes,
    h('button', { type: 'button', class: 'hs-pag-btn', disabled: page >= total, 'aria-label': '下一页', onClick: () => dispatch({ type: 'next' }) }, '下一页'),
  ]);
};

function flattenTree(nodes, expanded, depth, out) {
  for (const n of nodes ?? []) {
    const hasChildren = Array.isArray(n.children) && n.children.length > 0;
    const isExpanded = expanded.includes(n.id);
    out.push({ node: n, depth, hasChildren, isExpanded });
    if (hasChildren && isExpanded) flattenTree(n.children, expanded, depth + 1, out);
  }
  return out;
}

export const renderTree = ({ props: p, state, dispatch }) => {
  const selected = state?.selected ?? p.selected ?? [];
  const expanded = state?.expanded ?? p.expanded ?? [];
  const focusedId = typeof state?.focused === 'number' ? null : state?.focused;
  const rows = flattenTree(p.nodes ?? [], expanded, 0, []);
  return h('div', { class: cls('hs-tree', p.className), onKeydown: (e) => dispatch({ type: 'keydown', key: e?.key }) }, h('ul', { class: 'hs-tree-list', role: 'tree', 'aria-multiselectable': p.selectionMode === 'multiple' ? 'true' : undefined },
    rows.map(({ node: n, depth, hasChildren, isExpanded }) => {
      const label = p.renderLabel ? p.renderLabel(n) : (n.name ?? n.label ?? n.id);
      return h('li', {
        class: cls('hs-tree-row', isExpanded ? 'is-expanded' : ''), role: 'treeitem', id: n.id, 'aria-selected': selected.includes(n.id) ? 'true' : 'false',
        'aria-expanded': hasChildren ? (isExpanded ? 'true' : 'false') : undefined, 'aria-disabled': n.disabled ? 'true' : undefined,
        'aria-level': depth + 1, 'data-depth': depth, 'data-focused': focusedId === n.id ? '' : undefined,
        tabindex: n.disabled ? undefined : '0',
        onClick: () => !n.disabled && dispatch({ type: 'select', id: n.id }),
        onFocus: () => dispatch({ type: 'focus', id: n.id }),
      }, [
        hasChildren ? h('span', { class: 'hs-tree-arrow', 'aria-hidden': 'true', onClick: (e) => { e?.stopPropagation?.(); !n.disabled && dispatch({ type: 'toggle', id: n.id }); } }, iconVNode('chevron-right', 'xs')) : h('span', { class: 'hs-tree-arrow', 'aria-hidden': 'true' }),
        h('span', { class: 'hs-tree-label' }, typeof label === 'object' ? label : text(label)),
      ]);
    }),
  ));
};

export const renderTable = ({ props: p, state, dispatch }) => {
  const columns = p.columns ?? [];
  const sort = p.sort !== undefined ? p.sort : (state?.sort ?? []);
  const selectedKeys = p.selectedKeys !== undefined ? p.selectedKeys : (state?.selectedKeys ?? []);
  const collapsed = state?.collapsedGroups ?? [];
  const rowKey = (row, i) => (typeof p.rowKey === 'function' ? String(p.rowKey(row, i)) : typeof p.rowKey === 'string' ? String(row[p.rowKey]) : String(i));
  const getRows = () => (p.groups ?? []).flatMap((g) => g.rows ?? []);
  const flatRows = p.groups ? getRows() : (p.rows ?? []);
  const allKeys = flatRows.map((r, i) => rowKey(r, i));
  const selectable = Boolean(p.selectable);
  const empty = flatRows.length === 0;
  const allSelected = selectable && allKeys.length > 0 && allKeys.every((k) => selectedKeys.includes(k));
  const someSelected = selectable && allKeys.some((k) => selectedKeys.includes(k));
  const sortBtn = (c) => {
    const rank = sort.findIndex((r) => r.key === c.key);
    const active = rank >= 0 ? sort[rank] : null;
    return h('button', {
      type: 'button', class: 'hs-table-sort', 'data-state': active ? (active.dir === 'asc' ? 'sorted-asc' : 'sorted-desc') : 'idle',
      'aria-label': `${typeof c.title === 'string' ? c.title : c.key}，${active ? (active.dir === 'asc' ? '升序' : '降序') : '未排序'}`,
      title: '点击排序；Shift+点击追加多键排序',
      onClick: (e) => dispatch({ type: 'sort.cycle', key: c.key, shiftKey: Boolean(e?.shiftKey), allKeys }),
    }, [
      typeof c.title === 'string' ? text(c.title) : c.title,
      sort.length > 1 && rank >= 0 ? h('span', { class: 'hs-table-sort-rank', 'aria-hidden': 'true' }, String(rank + 1)) : null,
      h('span', { class: 'hs-table-sort-arrow', 'aria-hidden': 'true' }),
    ]);
  };
  const head = h('div', { class: 'hs-table-head' }, h('table', { class: 'hs-table-el' }, h('thead', { class: 'hs-table-head-row' }, h('tr', {}, [
    selectable ? h('th', { scope: 'col', class: 'hs-table-head-cell hs-table-select-cell' }, h('label', { class: 'hs-table-select-hit' }, h('input', { type: 'checkbox', class: 'hs-table-select', 'aria-label': allSelected ? '取消全选当前页' : '全选当前页', checked: allSelected, 'data-indeterminate': someSelected && !allSelected ? 'true' : undefined, onChange: (e) => dispatch({ type: 'select.all', checked: Boolean(e?.target?.checked), allKeys }) }))) : null,
    ...columns.map((c) => {
      const active = sort.find((r) => r.key === c.key);
      return h('th', { scope: 'col', class: cls('hs-table-head-cell', c.align === 'center' ? 'is-align-center' : '', c.align === 'right' ? 'is-align-right' : '', c.optional ? 'is-optional' : ''), 'data-col-key': c.key, 'aria-sort': c.sortable ? (active ? (active.dir === 'asc' ? 'ascending' : 'descending') : 'none') : undefined }, h('span', { class: 'hs-table-head-inner' }, c.sortable ? sortBtn(c) : (typeof c.title === 'string' ? text(c.title) : c.title)));
    }),
  ]))));
  const cell = (c, row, i) => {
    const value = typeof c.render === 'function' ? c.render(row, i) : row[c.key];
    return h('td', { class: cls('hs-table-cell', c.align === 'center' ? 'is-align-center' : '', c.align === 'right' ? 'is-align-right' : '', c.muted ? 'is-muted' : '', c.mono ? 'is-mono' : ''), 'data-col-key': c.key }, h('div', { class: 'hs-table-cell-inner' }, value === undefined || value === null ? '' : (typeof value === 'object' ? value : text(value))));
  };
  const dataRow = (row, i) => {
    const k = rowKey(row, i);
    const selected = selectedKeys.includes(k);
    return h('tr', {
      class: 'hs-table-row', 'data-row-index': i, 'data-row-key': k, 'data-state': selected ? 'selected' : 'idle',
      onClick: p.onRowClick ? () => p.onRowClick(row) : undefined,
    }, [
      selectable ? h('td', { class: 'hs-table-cell hs-table-select-cell', onClick: (e) => e?.stopPropagation?.() }, h('label', { class: 'hs-table-select-hit' }, h('input', { type: 'checkbox', class: 'hs-table-select', 'aria-label': `选择第 ${i + 1} 行`, checked: selected, onChange: (e) => dispatch({ type: 'select.toggle', key: k, checked: Boolean(e?.target?.checked), shiftKey: Boolean(e?.shiftKey), allKeys }) }))) : null,
      ...columns.map((c) => cell(c, row, i)),
    ]);
  };
  let bodyNodes = [];
  if (empty) bodyNodes = [h('div', { class: 'hs-table-empty' }, text(p.empty ?? p.emptyText ?? '暂无数据'))];
  else if (p.groups) {
    p.groups.forEach((g) => {
      const id = String(g.key ?? g.label ?? 'group');
      const isCollapsed = collapsed.includes(id);
      bodyNodes.push(h('div', { class: 'hs-table-group-row', 'data-collapsed': isCollapsed || undefined }, [
        h('button', { type: 'button', class: 'hs-table-group-toggle', 'aria-expanded': isCollapsed ? 'false' : 'true', onClick: () => dispatch({ type: 'group.toggle', key: id }) }, [h('span', { class: 'hs-table-group-arrow', 'aria-hidden': 'true' }, isCollapsed ? '▸' : '▾'), text(g.label ?? id)]),
      ]));
      if (!isCollapsed) bodyNodes.push(h('table', { class: 'hs-table-el' }, h('tbody', {}, (g.rows ?? []).map((r, i) => dataRow(r, flatRows.indexOf(r) >= 0 ? flatRows.indexOf(r) : i)))));
    });
  } else {
    bodyNodes = [h('table', { class: 'hs-table-el' }, h('tbody', {}, (p.rows ?? []).map((r, i) => dataRow(r, i))))];
  }
  return h('div', { class: cls('hs-table', selectable ? 'has-select' : '', empty ? 'is-empty' : '', p.className), 'data-density': p.density ?? 'comfortable' }, [
    head,
    h('div', { class: 'hs-table-body-frame' }, h('div', { class: 'hs-table-scroll' }, bodyNodes)),
    p.footer ? h('div', { class: 'hs-table-footer' }, p.footer) : null,
  ]);
};
