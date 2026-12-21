/**
 * 外壳按钮：只拼接原语类名（hs-btn + is-*），颜色/尺寸/圆角全部来自令牌。
 * 行为用浏览器原生 <button> 语义（禁用、点击、焦点），不在组件里写键盘逻辑。
 */

import { forwardRef } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { ShellIcon, type IconName, type IconSize } from './ShellIcon.tsx'

export type ShellButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

export interface ShellButtonProps extends Omit<ComponentProps<'button'>, 'children' | 'style'> {
  variant?: ShellButtonVariant
  size?: 'sm' | 'md'
  icon?: IconName
  iconSize?: IconSize
  iconOnly?: boolean
  active?: boolean
  block?: boolean
  /** 行尾附件（如展开箭头、状态角标），不参与文本省略 */
  end?: ReactNode
  children?: ReactNode
}

export const ShellButton = forwardRef<HTMLButtonElement, ShellButtonProps>(function ShellButton({
  variant = 'ghost',
  size = 'md',
  icon,
  iconSize,
  iconOnly = false,
  active = false,
  block = false,
  end,
  className,
  children,
  type = 'button',
  ...rest
}, ref) {
  const classes = [
    'hs-btn',
    `is-${variant}`,
    `is-${size}`,
    active ? 'is-active' : '',
    iconOnly ? 'is-icon-only' : '',
    block ? 'is-block' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button ref={ref} type={type} {...rest} className={classes}>
      {icon ? <ShellIcon name={icon} size={iconSize ?? (size === 'sm' ? 'sm' : 'md')} /> : null}
      {children ? <span className="label">{children}</span> : null}
      {end}
    </button>
  )
})