/** cool-admin 外观套壳体：纯函数布局求值——侧栏宽/断点换结构/折叠/全屏。
 *  契约唯一源＝appearance.json（anatomy/states）＋tokens ca 组几何；本模块不做 DOM、不读全局。 */
import { GEOMETRY, REGIONS } from './geometry.mjs';

/** 视口是否进入抽屉断点（唯一视口换结构的点）。 */
export function isDrawer(viewportWidth, breakpoint = GEOMETRY.breakpoint) {
  return viewportWidth <= breakpoint;
}

/** 侧栏实际宽：全屏=0；折叠=67；展开=255。 */
export function sliderWidth({ folded = false, full = false } = {}) {
  if (full) return 0;
  if (folded) return GEOMETRY.sliderFoldWidth;
  return GEOMETRY.sliderWidth;
}

/** 右列宽＝视口宽－侧栏宽（全屏时铺满）。 */
export function rightWidth(viewportWidth, { folded = false, full = false } = {}) {
  return Math.max(0, viewportWidth - sliderWidth({ folded, full }));
}

/** 壳体派生态：一次求值给出模式/侧栏宽/右列宽/区域词表（纯函数，可测试）。 */
export function createShellState({ viewportWidth = 1440, folded = false, full = false } = {}) {
  const drawer = isDrawer(viewportWidth);
  return {
    mode: drawer ? 'drawer' : 'docked',
    regions: REGIONS,
    sliderWidth: sliderWidth({ folded, full }),
    rightWidth: rightWidth(viewportWidth, { folded, full }),
  };
}
