// 焦点策略：把 focus.json 的五问变成可执行的答案。
// 不直接操作 DOM；由 A08/A09 把返回的令牌（trigger / neighbor / first-focusable）映射到真实元素。

export function createFocusPolicy(focusContract) {
  const surfaces = new Map(focusContract.surfaces.map((s) => [s.id, s]));

  function get(surfaceId) {
    const s = surfaces.get(surfaceId);
    if (!s) throw new Error(`未登记的焦点表面：${surfaceId}`);
    return s;
  }

  // 进场焦点：返回语义令牌，由适配层解析成具体元素
  function initialTarget(surfaceId, { destructive = false, hasSelection = false } = {}) {
    const s = get(surfaceId);
    switch (s.initial) {
      case 'skip-link':
        return 'skip-link';
      case 'first-focusable-unless-destructive':
        return destructive ? 'cancel' : 'first-focusable';
      case 'selected-or-first':
        return hasSelection ? 'selected' : 'first';
      case 'first-row':
        return 'first-row';
      case 'first-tag':
        return 'first-tag';
      default:
        return s.initial;
    }
  }

  // 陷阱步进：cycle 环绕，soft 到边界放行（返回 null，让浏览器接管）
  function trapStep(surfaceId, index, length, { shift = false } = {}) {
    const s = get(surfaceId);
    if (s.trap === 'none' || length <= 0) return null;
    const dir = shift ? -1 : 1;
    const next = index + dir;
    if (next >= 0 && next < length) return next;
    if (s.trap === 'cycle') return (next + length) % length;
    return null;
  }

  // 组内游标：wrap=false 时到边界停住（表格行），wrap=true 时环绕（下拉、标签）
  function rovingStep(surfaceId, index, direction, length, { wrap = true } = {}) {
    const s = get(surfaceId);
    if (s.order !== 'roving') throw new Error(`表面 ${surfaceId} 不是 roving 模式`);
    if (length <= 0) return -1;
    const delta = { next: 1, prev: -1, first: 0, last: 0 }[direction];
    if (delta === undefined) throw new Error(`未登记的移动方向：${direction}`);
    if (direction === 'first') return 0;
    if (direction === 'last') return length - 1;
    const next = index + delta;
    if (next >= 0 && next < length) return next;
    if (!wrap) return Math.min(Math.max(next, 0), length - 1);
    return (next + length) % length;
  }

  // 归还焦点：对话框回触发元素，标签回邻居，表格回上次行
  function restoreTarget(surfaceId, { trigger = null, neighbor = null } = {}) {
    const s = get(surfaceId);
    switch (s.restore) {
      case 'trigger':
        return trigger;
      case 'neighbor':
        return neighbor;
      case 'last-focused-row':
        return neighbor ?? trigger ?? null;
      case 'none':
        return null;
      default:
        return trigger ?? neighbor ?? null;
    }
  }

  function needsInert(surfaceId) {
    return get(surfaceId).inertBackground === true;
  }

  function skipLinks(surfaceId) {
    return get(surfaceId).skipLinks || [];
  }

  return { initialTarget, trapStep, rovingStep, restoreTarget, needsInert, skipLinks, surfaces: () => [...surfaces.values()] };
}
