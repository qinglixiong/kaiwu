/**
 * 我们的 Input wrapper：
 *   - 行为（输入/焦点/键盘/表单）→ 浏览器原生 input/textarea，不内联、不引引擎。
 *   - 长相/焦点/错误边 → input look.css 的类与状态选择器。
 *   - 密码显隐：revealable 时在 suffix 槽给一只眼睛按钮——这是原生 type 的标准增强，不改输入语义。
 */

import { useState } from 'react'
import type { ChangeEvent, ComponentProps, ReactNode } from 'react'
import { Icon } from './Icon.tsx'

export interface InputProps extends Omit<ComponentProps<'input'>, 'prefix' | 'size' | 'style'> {
  /** 多行模式：渲染 textarea */
  multiline?: boolean
  rows?: number
  prefix?: ReactNode
  suffix?: ReactNode
  invalid?: boolean
  inputSize?: 'sm' | 'md'
  className?: string
  /** type=password 时显示"显示/隐藏密码"切换 */
  revealable?: boolean
  /** 有值时在尾部给清除按钮（悬停/聚焦才出现）；点击清空 */
  clearable?: boolean
  /** 清除按钮回调：不传时按 onChange 发一次空值事件，兼容受控用法 */
  onClear?: () => void
}

export function Input({
  multiline = false,
  rows = 3,
  prefix,
  suffix,
  invalid = false,
  inputSize = 'md',
  disabled,
  className,
  revealable = false,
  clearable = false,
  onClear,
  type,
  onChange,
  ...rest
}: InputProps) {
  const [revealed, setRevealed] = useState(false)
  const isPassword = type === 'password'
  const effectiveType = isPassword && revealed ? 'text' : type
  const hasValue = typeof rest.value === 'string' ? rest.value.length > 0 : false
  const clearSlot = clearable && !disabled && hasValue ? (
    <button
      type="button"
      className="hs-input-clear"
      aria-label="清除输入"
      onClick={() => {
        if (onClear) onClear()
        else onChange?.({ target: { value: '' }, currentTarget: { value: '' } } as unknown as ChangeEvent<HTMLInputElement>)
      }}
    >
      <Icon name="close" size="sm" tone="tertiary" />
    </button>
  ) : null
  const suffixSlot = isPassword && revealable ? (
    <button
      type="button"
      className="hs-input-reveal"
      onClick={() => setRevealed((v) => !v)}
      aria-label={revealed ? '隐藏密码' : '显示密码'}
      aria-pressed={revealed}
      disabled={disabled}
    >
      <Icon name={revealed ? 'eye-off' : 'eye'} size="sm" tone="tertiary" />
    </button>
  ) : suffix
  return (
    <span
      className={['hs-input', className].filter(Boolean).join(' ')}
      data-size={inputSize}
      data-multiline={multiline || undefined}
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
    >
      {prefix}
      {multiline
        ? <textarea {...(rest as ComponentProps<'textarea'>)} onChange={onChange as ComponentProps<'textarea'>['onChange']} rows={rows} disabled={disabled} className="hs-input-el" />
        : <input {...rest} onChange={onChange} type={effectiveType} disabled={disabled} className="hs-input-el" />}
      {clearSlot}
      {suffixSlot}
    </span>
  )
}
