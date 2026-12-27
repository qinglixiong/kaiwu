/** 壳体基线套（五区控制台）：纯函数布局求值——区域摆放/断点换结构/左栏收放/右栏浮层几何。
 *  契约唯一源＝appearance.json（anatomy/states）＋tokens sh 组几何；本模块不做 DOM、不读全局。 */
import { GEOMETRY, REGIONS, OVERLAY_SLOTS } from './geometry.ts';

/** 是否为可选覆盖槽位（right-overlay）；覆盖槽位不属于五区常驻区域。 */
export function isOverlaySlot(id: string): boolean {
  return (OVERLAY_SLOTS as readonly string[]).includes(id);
}

/** 视口是否进入抽屉断点（唯一视口换结构的点）。 */
export function isDrawer(viewportWidth: number, breakpoint: number = GEOMETRY.drawerBreakpoint): boolean {
  return viewportWidth <= breakpoint;
}

/** 左栏实际宽：收起=0（整条消失，不出图标条）；展开钳制在 min..max。 */
export function railWidth(collapsed: boolean, preferred: number = GEOMETRY.rail.defaultWidth): number {
  if (collapsed) return GEOMETRY.rail.collapsedWidth;
  return Math.min(GEOMETRY.rail.maxWidth, Math.max(GEOMETRY.rail.minWidth, preferred));
}

/**  grid 区域摆放：顶栏/标签通栏，左栏＋内容中行，底栏通栏；收起或抽屉时左栏列宽 0。 */
export function gridTemplate({ collapsed = false, drawer = false }: { collapsed?: boolean; drawer?: boolean } = {}) {
  const railCol = collapsed || drawer ? '0' : `${railWidth(collapsed)}px`;
  return {
    columns: `${railCol} 1fr`,
    rows: `${GEOMETRY.rowHeight}px ${GEOMETRY.rowHeight}px 1fr ${GEOMETRY.rowHeight}px`,
    areas: '"topbar topbar" "tabstrip tabstrip" "rail content" "bottom bottom"',
  };
}

/** 右栏浮层盒：距视口右缘 edgeGap；宽按比例钳制 overlayMin..maxRatio；抽屉态铺满留白。 */
export function rightOverlayBox({ viewportWidth, viewportHeight, ratio = GEOMETRY.right.defaultRatio, drawer = false }: { viewportWidth: number; viewportHeight: number; ratio?: number | undefined; drawer?: boolean }) {
  const g = GEOMETRY.right;
  const top = GEOMETRY.rowHeight * 2 + g.edgeGap;
  const bottom = GEOMETRY.rowHeight + g.edgeGap;
  if (drawer) return { top, bottom, left: g.edgeGap, right: g.edgeGap, width: null };
  const max = viewportWidth * g.maxRatio;
  const width = Math.max(g.overlayMin, Math.min(max, viewportWidth * ratio));
  return { top, bottom, right: g.edgeGap, left: null, width };
}

/** 壳体派生态：一次求值给出模式/左栏宽/摆放/右栏盒（纯函数，可测试）。 */
export function createShellState({ viewportWidth = 1280, viewportHeight = 800, railCollapsed = false, rightOpen = false, railPreferred, rightRatio }: { viewportWidth?: number; viewportHeight?: number; railCollapsed?: boolean; rightOpen?: boolean; railPreferred?: number; rightRatio?: number } = {}) {
  const drawer = isDrawer(viewportWidth);
  return {
    mode: drawer ? 'drawer' : 'docked',
    regions: REGIONS,
    railWidth: railWidth(railCollapsed, railPreferred),
    grid: gridTemplate({ collapsed: railCollapsed, drawer }),
    rightBox: rightOpen ? rightOverlayBox({ viewportWidth, viewportHeight, ratio: rightRatio, drawer }) : null,
  };
}
