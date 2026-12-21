/**
 * 我们的 Skeleton：加载占位（原生语义，零行为引擎）。
 *   - 长相 → skeleton/base look.css；shimmer 归 motion.css 的 hs-skeleton 关键帧。
 *   - 装饰性占位对读屏隐藏（aria-hidden）；容器整体 aria-busy 由使用方标注。
 */
export interface SkeletonProps {
  shape?: 'line' | 'circle' | 'rect'
  /** 宽度档；不传则不输出 data-width，宽度由外部 className 控制（如页面骨架的行/卡片）。 */
  width?: 'sm' | 'md' | 'full' | 'auto'
  className?: string
}

export function Skeleton({ shape = 'line', width, className }: SkeletonProps) {
  const cls = ['hs-skeleton', className].filter(Boolean).join(' ')
  return <span className={cls} data-shape={shape} data-width={width} aria-hidden="true" />
}
