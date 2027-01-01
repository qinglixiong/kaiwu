/**
 * 断点与迟滞：宽度决定档位，档位只描述「这套布局自己装不装得下」。
 *
 * 三条口径（与 `shell-slots` 的形态硬下限是一套逻辑，不是两套）：
 * 1. 每套布局的最小可用宽从它自己的轨道派生：`Σ 固定列 + Σ flex 列下限 + 栅格间距`。
 *    轨道改了最小宽自动跟着改，不存在第二份手写阈值。
 * 2. 判定从宽到窄找第一个装得下的档：桌面装不下再看平板（未声明平板轨道的算法此时与桌面同宽），
 *    再装不下就走手机单列。等于宽算装得下。
 * 3. 迟滞只保护「往宽的方向恢复」，缩小一律立即降档——延迟缩小换来的是溢出，延迟恢复只是多留一点空间。
 *
 * 测量口径与 `resolvePartitionRegions` 一致：宿主 content box 的宽。
 */

import type { ShellBreakpoint } from '../../../../../public/contracts/shell-slots/src/index.ts';
import { LAYOUT_GAP_PX, minTracksSize } from '../../../../../public/contracts/layout-tracks/src/index.ts';
import type { ShellGrid, ShellLayoutAlgorithm } from '../../../../../public/contracts/shell-layout/src/index.ts';
import type { PartitionLayout } from './declaration.ts';
import { gridAt } from './geometry.ts';

/** 由宽到窄。判定从前往后找第一个装得下的档。 */
export const SHELL_BREAKPOINT_ORDER: readonly ShellBreakpoint[] = Object.freeze(['desktop', 'tablet', 'mobile']);

/**
 * 迟滞带：只在「往宽的方向恢复」时生效。
 *
 * 20 是待实测的候选值，不是从别的系统抄来的定论：真实抖动来自滚动条占位、宿主 padding 变化与
 * 父级布局变化，施工后按实测峰值定稿，改它只改这一处。
 */
export const SHELL_BREAKPOINT_HYSTERESIS_PX = 20;

/** 浮点容差：ResizeObserver 给小数宽，959.9999 不该被判成装不下。 */
const WIDTH_EPSILON = 0.001;

/** 一套轨道在「刚好能放下」时需要多宽：固定列 + flex 列下限 + 列间距。 */
export function minWidthOfGrid(grid: ShellGrid): number {
  return minTracksSize(grid.columns) + LAYOUT_GAP_PX * Math.max(0, grid.columns.length - 1);
}

/** 某套算法在某档下需要多宽。档位取自同一份 `gridAt`，与渲染用的是同一份栅格。 */
export function minWidthAt(layout: PartitionLayout, algorithm: ShellLayoutAlgorithm, breakpoint: ShellBreakpoint): number {
  return minWidthOfGrid(gridAt(layout, algorithm, breakpoint));
}

/**
 * 硬判定：不看历史，只问「这个宽度该用哪一档」。
 *
 * 桌面装得下就用桌面，否则看平板，再否则手机单列。手机单列是兜底（一列弹性轨道，最小宽 0）。
 */
export function resolveBreakpointForWidth(layout: PartitionLayout, algorithm: ShellLayoutAlgorithm, width: number): ShellBreakpoint {
  for (const breakpoint of SHELL_BREAKPOINT_ORDER) {
    if (width + WIDTH_EPSILON >= minWidthAt(layout, algorithm, breakpoint)) return breakpoint;
  }
  return 'mobile';
}

/**
 * 带迟滞的下一步：给「当前档」和「实测宽」，返回应该处在的档。
 *
 * - 当前档未知（首次测量）：直接硬判定，不继承任何历史。
 * - 目标不比当前宽（缩小或同档）：立即生效，缩小绝不等待。
 * - 目标比当前宽：要越过目标档的最小宽再多一个迟滞带才恢复，避免边界来回抖。
 */
export function nextBreakpoint(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  width: number,
  current: ShellBreakpoint | null,
  hysteresis: number = SHELL_BREAKPOINT_HYSTERESIS_PX,
): ShellBreakpoint {
  const target = resolveBreakpointForWidth(layout, algorithm, width);
  if (current === null) return target;
  // 目标不比当前宽（更窄或同档）：立即生效，缩小绝不等待。
  if (SHELL_BREAKPOINT_ORDER.indexOf(target) >= SHELL_BREAKPOINT_ORDER.indexOf(current)) return target;
  const threshold = minWidthAt(layout, algorithm, target) + hysteresis;
  return width + WIDTH_EPSILON >= threshold ? target : current;
}

/** 一个外壳实例的宽度解析器：把「每实例当前档」这件事交给调用方持有，这里只做无状态换算。 */
export type ShellBreakpointResolver = (width: number, current: ShellBreakpoint | null) => ShellBreakpoint;

export function breakpointResolverFor(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  hysteresis: number = SHELL_BREAKPOINT_HYSTERESIS_PX,
): ShellBreakpointResolver {
  return (width, current) => nextBreakpoint(layout, algorithm, width, current, hysteresis);
}
