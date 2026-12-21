/**
 * 我们的 Button（R2 铁律示例 · 原生语义件）：
 *   - 行为（键盘/焦点/表单语义）→ 原生 <button>，浏览器即引擎，不引库不内联 a11y。
 *   - 样式唯一来源 → primitives/base/button.css 的 .hs-btn 类契约；方案差异归 button/<variant>/look.css。
 *   - 变体 → shell.config.ts 的 design.uiSpecs.button 选 classic/pill；加新长相本文件不动。
 *   - 纯图标按钮：文字放 <span className="label">，由类契约隐藏；可访问名用 title 给。
 */

import type { ComponentProps } from 'react'

export interface ButtonProps extends Omit<ComponentProps<'button'>, 'style'> {
  /** 视觉档：primary（主按钮）/ secondary / ghost / danger */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  /** 尺寸档：sm / md / lg，映射 --hs-button-height-* */
  size?: 'sm' | 'md' | 'lg'
  /** 加载态：转圈 + 禁用（data-loading 标记，不内联 aria） */
  loading?: boolean
  /** 纯图标按钮：正方形，文字用 span.label 交给类契约隐藏 */
  iconOnly?: boolean
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  iconOnly = false,
  disabled,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps) {
  const inert = disabled || loading
  return (
    <button
      type={type}
      disabled={inert}
      data-loading={loading || undefined}
      className={['hs-btn', `is-${size}`, `is-${variant}`, iconOnly ? 'is-icon-only' : '', className]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {loading ? <span className="spinner" /> : null}
      {children}
    </button>
  )
}
