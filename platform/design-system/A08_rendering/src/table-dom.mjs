// A08 渲染与平台绑定层 · Table 原生 DOM 薄绑定
// 只做事件转发（点击排序/分页、勾选选择、键盘列宽），不复制业务状态、不拼样式、不碰 A05 计算。
// 状态与规则归 A02/A03/A05；本模块保证任何宿主挂载时都能用同一套 data-* 锚点接入。

function closestAttr(node, attr) {
  let cur = node;
  while (cur) {
    if (typeof cur.getAttribute === 'function') {
      const v = cur.getAttribute(attr);
      if (v !== null && v !== undefined) return { el: cur, value: v };
    }
    cur = cur.parentNode || null;
  }
  return null;
}

function checkedOf(target) {
  if (!target) return false;
  if (typeof target.checked === 'boolean') return target.checked;
  const a = target.getAttribute?.('aria-checked');
  return a === 'true';
}

export function bindTableDom(root, controller) {
  if (!root || typeof root.addEventListener !== 'function') throw new TypeError('bindTableDom 需要可监听事件的根节点');
  if (!controller || typeof controller.dispatch !== 'function') throw new TypeError('bindTableDom 需要 A02 表格控制器');

  const onClick = (event) => {
    const target = event?.target;
    const sort = closestAttr(target, 'data-sort-field');
    if (sort) {
      controller.dispatch({ type: 'sort.toggle', field: sort.value, shiftKey: Boolean(event.shiftKey) });
      return;
    }
    const page = closestAttr(target, 'data-page-action');
    if (page) {
      controller.dispatch({ type: 'page.change', action: page.value });
    }
  };

  const onChange = (event) => {
    const target = event?.target;
    if (!target || typeof target.getAttribute !== 'function') return;
    if (target.getAttribute('data-select-all') !== null) {
      const state = controller.getState?.() || {};
      const keys = Array.isArray(event.allKeys) ? event.allKeys : [];
      controller.dispatch({ type: 'selection.all', allKeys: keys, checked: checkedOf(target) });
      return;
    }
    const rowKey = target.getAttribute('data-row-select');
    if (rowKey !== null && rowKey !== undefined) {
      const state = controller.getState?.() || {};
      controller.dispatch({
        type: 'row.select',
        rowKey,
        checked: checkedOf(target),
        shiftKey: Boolean(event.shiftKey),
        allKeys: Array.isArray(event.allKeys) ? event.allKeys : undefined,
        selectableKeys: Array.isArray(event.selectableKeys) ? event.selectableKeys : undefined,
      });
      void state;
    }
  };

  const onKeydown = (event) => {
    const target = event?.target;
    const key = String(event?.key ?? '');
    const resize = closestAttr(target, 'data-resize-field');
    if (resize) {
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        event.preventDefault?.();
        controller.dispatch({ type: 'keydown', context: 'column-resize', field: resize.value, key });
      }
      return;
    }
    const sort = closestAttr(target, 'data-sort-field');
    if (sort && (key === 'Enter' || key === ' ')) {
      event.preventDefault?.();
      controller.dispatch({ type: 'keydown', context: 'sort', field: sort.value, key, shiftKey: Boolean(event.shiftKey) });
    }
  };

  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('keydown', onKeydown);
  return function unbindTableDom() {
    root.removeEventListener?.('click', onClick);
    root.removeEventListener?.('change', onChange);
    root.removeEventListener?.('keydown', onKeydown);
  };
}
