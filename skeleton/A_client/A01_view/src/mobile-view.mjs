/** A01 视图层 · 移动端投影辅助（S31）：视口/断点语义纯函数，不写像素、不改壳。 */
export const VIEWPORTS = Object.freeze(['mobile', 'tablet', 'desktop']);

export function viewportOf(width) {
  const w = Number(width);
  if (!Number.isFinite(w) || w <= 0) return 'desktop';
  if (w < 640) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

/** 返回页面布局类（CSS 负责实现），供 A01 视图与端侧框架挂 class。 */
export function layoutClassOf(width) {
  const vp = viewportOf(width);
  return `kw-viewport-${vp} kw-layout-${vp === 'desktop' ? 'split' : 'stack'}`;
}

/** 移动端底部导航槽位描述（只声明槽位，不改壳实现）。 */
export const MOBILE_NAV_SLOTS = Object.freeze([
  Object.freeze({ id: 'mobile-nav-home', region: 'bottom-nav', order: 80 }),
  Object.freeze({ id: 'mobile-nav-list', region: 'bottom-nav', order: 81 }),
  Object.freeze({ id: 'mobile-nav-assistant', region: 'bottom-nav', order: 82 }),
  Object.freeze({ id: 'mobile-nav-me', region: 'bottom-nav', order: 83 }),
]);
