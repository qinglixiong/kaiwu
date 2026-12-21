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
  const widths = p.columnWidths ?? state?.columnWidths ?? {};
  const collapsed = state?.collapsedGroups ?? [];
  const rowKey = (row, i) => (typeof p.rowKey === 'function' ? String(p.rowKey(row, i)) : typeof p.rowKey === 'string' ? String(row[p.rowKey]) : String(i));
  const getRows = () => (p.groups ?? []).flatMap((g) => g.rows ?? []);
  const flatRows = p.groups ? getRows() : (p.rows ?? []);
  const allKeys = flatRows.map((r, i) => rowKey(r, i));
  const selectable = Boolean(p.selectable);
  const empty = flatRows.length === 0;
  const allSelected = selectable && allKeys.length > 0 && allKeys.every((k) => selectedKeys.includes(k));
  const someSelected = selectable && allKeys.some((k) => selectedKeys.includes(k));
  const fallbackWidth = Number(p.defaultColumnWidth ?? 120);
  const widthOf = (c) => { const w = Number(widths[c.key] ?? c.width); return Number.isFinite(w) && w > 0 ? w : null; };
  const frozenCount = Number.isInteger(p.frozenColumns) ? Math.max(0, Math.min(columns.length, p.frozenColumns)) : 0;
  const pinnedOf = (c, i) => (c.pinned === 'start' || c.pinned === 'end' ? c.pinned : i < frozenCount ? 'start' : null);
  const lefts = new Array(columns.length).fill(null);
  const rights = new Array(columns.length).fill(null);
  let accLeft = selectable ? 36 : 0;
  columns.forEach((c, i) => {
    if (pinnedOf(c, i) === 'start') { lefts[i] = accLeft; accLeft += widthOf(c) ?? fallbackWidth; }
  });
  let accRight = 0;
  for (let i = columns.length - 1; i >= 0; i--) {
    if (pinnedOf(columns[i], i) === 'end') { rights[i] = accRight; accRight += widthOf(columns[i]) ?? fallbackWidth; }
  }
  const hasPinStart = lefts.some((x) => x !== null);
  const hasPinEnd = rights.some((x) => x !== null);
  const colStyle = (c, i, side) => {
    const st = {};
    const w = widthOf(c);
    if (w !== null) st.width = `${w}px`;
    const pin = pinnedOf(c, i);
    if (pin === 'start') st.left = `${lefts[i]}px`;
    if (pin === 'end') st.right = `${rights[i]}px`;
    void side;
    return Object.keys(st).length ? st : undefined;
  };
  const pinClass = (c, i) => (pinnedOf(c, i) === 'start' ? 'is-pinned is-pinned-start' : pinnedOf(c, i) === 'end' ? 'is-pinned is-pinned-end' : '');
  const colAttrs = (c, i) => {
    const pin = pinnedOf(c, i);
    const w = widthOf(c);
    return {
      class: cls('hs-table-head-cell', c.align === 'center' ? 'is-align-center' : '', c.align === 'right' ? 'is-align-right' : '', c.optional ? 'is-optional' : '', pinClass(c, i)),
      'data-col-key': c.key,
      'data-pinned': pin ?? undefined,
      style: colStyle(c, i, 'head'),
      'aria-sort': c.sortable ? (sort.find((r) => r.key === c.key) ? (sort.find((r) => r.key === c.key).dir === 'asc' ? 'ascending' : 'descending') : 'none') : undefined,
      ...(w !== null ? { width: w } : {}),
    };
  };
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
  const resizer = (c) => (p.resizable ? h('span', {
    class: 'hs-table-col-resize', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': `${typeof c.title === 'string' ? c.title : c.key}列宽`,
    tabindex: '0', 'data-col-resize': c.key,
    onPointerdown: (e) => { e?.preventDefault?.(); dispatch({ type: 'col.resize.start', key: c.key, clientX: e?.clientX ?? 0, width: widthOf(c) ?? fallbackWidth }); },
    onKeydown: (e) => {
      const step = Number(p.resizeStep ?? 16);
      if (e?.key === 'ArrowLeft') { e?.preventDefault?.(); dispatch({ type: 'col.resize.by', key: c.key, delta: -step }); }
      else if (e?.key === 'ArrowRight') { e?.preventDefault?.(); dispatch({ type: 'col.resize.by', key: c.key, delta: step }); }
    },
  }) : null);
  const colSpan = columns.length + (selectable ? 1 : 0);
  const colGroup = columns.length ? h('colgroup', {}, [
    selectable ? h('col', { class: 'hs-table-select-col' }) : null,
    ...columns.map((c) => { const w = widthOf(c); return h('col', { 'data-col': c.key, style: w !== null ? { width: `${w}px` } : undefined }); }),
  ]) : null;
  const head = h('div', { class: 'hs-table-head' }, h('table', { class: 'hs-table-el' }, [
    colGroup,
    h('thead', { class: 'hs-table-head-row' }, h('tr', {}, [
      selectable ? h('th', { scope: 'col', class: 'hs-table-head-cell hs-table-select-cell' }, h('label', { class: 'hs-table-select-hit' }, h('input', { type: 'checkbox', class: 'hs-table-select', 'aria-label': allSelected ? '取消全选当前页' : '全选当前页', checked: allSelected, 'data-indeterminate': someSelected && !allSelected ? 'true' : undefined, onChange: (e) => dispatch({ type: 'select.all', checked: Boolean(e?.target?.checked), allKeys }) }))) : null,
      ...columns.map((c, i) => h('th', { scope: 'col', ...colAttrs(c, i) }, [h('span', { class: 'hs-table-head-inner' }, c.sortable ? sortBtn(c) : (typeof c.title === 'string' ? text(c.title) : c.title)), resizer(c)])),
    ])),
  ]));
  const tipOf = (c, row, i, value) => {
    if (c.tooltip === true) return value === undefined || value === null ? undefined : (typeof value === 'object' ? undefined : String(value));
    if (typeof c.tooltip === 'function') { const t = c.tooltip(row, i); return t === undefined || t === null ? undefined : String(t); }
    if (typeof c.tooltip === 'string') return c.tooltip;
    return undefined;
  };
  const cell = (c, row, i, colIndex) => {
    const value = typeof c.render === 'function' ? c.render(row, i) : row[c.key];
    const tip = tipOf(c, row, i, value);
    return h('td', {
      class: cls('hs-table-cell', c.align === 'center' ? 'is-align-center' : '', c.align === 'right' ? 'is-align-right' : '', c.muted ? 'is-muted' : '', c.mono ? 'is-mono' : '', pinClass(c, colIndex)),
      'data-col-key': c.key, 'data-pinned': pinnedOf(c, colIndex) ?? undefined, style: colStyle(c, colIndex, 'cell'),
    }, h('div', {
      class: cls('hs-table-cell-inner', tip ? 'has-tip' : ''), ...(tip ? { tabindex: '0', 'data-tooltip': tip, title: tip } : {}),
    }, value === undefined || value === null ? '' : (typeof value === 'object' ? value : text(value))));
  };
  const dataRow = (row, i) => {
    const k = rowKey(row, i);
    const selected = selectedKeys.includes(k);
    return h('tr', {
      class: 'hs-table-row', 'data-row-index': i, 'data-row-key': k, 'data-state': selected ? 'selected' : 'idle',
      onClick: p.onRowClick ? () => p.onRowClick(row) : undefined,
    }, [
      selectable ? h('td', { class: 'hs-table-cell hs-table-select-cell', onClick: (e) => e?.stopPropagation?.() }, h('label', { class: 'hs-table-select-hit' }, h('input', { type: 'checkbox', class: 'hs-table-select', 'aria-label': `选择第 ${i + 1} 行`, checked: selected, onChange: (e) => dispatch({ type: 'select.toggle', key: k, checked: Boolean(e?.target?.checked), shiftKey: Boolean(e?.shiftKey), allKeys }) }))) : null,
      ...columns.map((c, ci) => cell(c, row, i, ci)),
    ]);
  };
  let bodyNodes = [];
  let virtualRange = null;
  if (empty) bodyNodes = [h('div', { class: 'hs-table-empty' }, text(p.empty ?? p.emptyText ?? '暂无数据'))];
  else if (p.groups) {
    p.groups.forEach((g) => {
      const id = String(g.key ?? g.label ?? 'group');
      const isCollapsed = collapsed.includes(id);
      bodyNodes.push(h('div', { class: 'hs-table-group-row', 'data-collapsed': isCollapsed || undefined }, [
        h('button', { type: 'button', class: 'hs-table-group-toggle', 'aria-expanded': isCollapsed ? 'false' : 'true', onClick: () => dispatch({ type: 'group.toggle', key: id }) }, [h('span', { class: 'hs-table-group-arrow', 'aria-hidden': 'true' }, isCollapsed ? '▸' : '▾'), text(g.label ?? id)]),
      ]));
      if (!isCollapsed) bodyNodes.push(h('table', { class: 'hs-table-el' }, [colGroup, h('tbody', {}, (g.rows ?? []).map((r, i) => dataRow(r, flatRows.indexOf(r) >= 0 ? flatRows.indexOf(r) : i)))]));
    });
  } else if (p.virtual) {
    const vOpts = typeof p.virtual === 'object' && p.virtual ? p.virtual : {};
    const rowHeight = Math.max(16, Number(p.rowHeight ?? vOpts.rowHeight ?? (p.density === 'compact' ? 32 : 40)));
    const viewportHeight = Math.max(rowHeight, Number(p.viewportHeight ?? vOpts.viewportHeight ?? 400));
    const overscan = Math.max(0, Math.trunc(Number(p.overscan ?? vOpts.overscan ?? 4)));
    const scrollTop = Math.max(0, Number(state?.scrollTop ?? p.scrollTop ?? 0));
    const total = flatRows.length;
    const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const end = Math.min(total, Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan + 1);
    virtualRange = { start, end, total, rowHeight, viewportHeight };
    const rows = [];
    if (start > 0) rows.push(h('tr', { class: 'hs-table-pad', 'data-spacer': 'top', 'aria-hidden': 'true', style: { height: `${start * rowHeight}px` } }, h('td', { colspan: String(colSpan) })));
    for (let i = start; i < end; i++) rows.push(dataRow(flatRows[i], i));
    if (end < total) rows.push(h('tr', { class: 'hs-table-pad', 'data-spacer': 'bottom', 'aria-hidden': 'true', style: { height: `${(total - end) * rowHeight}px` } }, h('td', { colspan: String(colSpan) })));
    bodyNodes = [h('table', { class: 'hs-table-el' }, [colGroup, h('tbody', {}, rows)])];
  } else {
    bodyNodes = [h('table', { class: 'hs-table-el' }, [colGroup, h('tbody', {}, (p.rows ?? []).map((r, i) => dataRow(r, i)))])];
  }
  const scrollProps = { class: 'hs-table-scroll' };
  if (p.virtual) {
    scrollProps.style = { maxHeight: `${virtualRange ? virtualRange.viewportHeight : Number(p.viewportHeight ?? 400)}px` };
    scrollProps.onScroll = (e) => dispatch({ type: 'scroll', top: e?.target?.scrollTop ?? 0 });
  }
  return h('div', {
    class: cls('hs-table', selectable ? 'has-select' : '', empty ? 'is-empty' : '', hasPinStart ? 'has-pin-start' : '', hasPinEnd ? 'has-pin-end' : '', p.className),
    'data-density': p.density ?? 'comfortable',
    'data-virtual': p.virtual ? 'true' : undefined,
    'data-virtual-range': virtualRange ? `${virtualRange.start}-${virtualRange.end}` : undefined,
  }, [
    head,
    h('div', { class: 'hs-table-body-frame' }, h('div', scrollProps, bodyNodes)),
    p.footer ? h('div', { class: 'hs-table-footer' }, p.footer) : null,
  ]);
};
