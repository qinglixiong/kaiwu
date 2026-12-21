/**
 * 我们的 Field wrapper：
 *   - 行为（标签关联/错误播报/required/disabled 语义）→ Ark Field，不内联。
 *   - 编排与字号 → field look.css。
 *   - 控件本体由 children 传入（Input/Select/Checkbox…），Field 只管标签与文案。
 */

import { Field as ArkField } from '@ark-ui/react/field'
import type { ReactNode } from 'react'

export interface FieldProps {
  label?: ReactNode
  helper?: ReactNode
  error?: ReactNode
  required?: boolean
  invalid?: boolean
  disabled?: boolean
  className?: string
  children: ReactNode
}

export function Field({ label, helper, error, required, invalid, disabled, className, children }: FieldProps) {
  return (
    <ArkField.Root
      invalid={invalid}
      required={required}
      disabled={disabled}
      className={['hs-field', className].filter(Boolean).join(' ')}
    >
      {label ? (
        <ArkField.Label className="hs-field-label">
          {label}
          {required ? <ArkField.RequiredIndicator className="hs-field-required"> *</ArkField.RequiredIndicator> : null}
        </ArkField.Label>
      ) : null}
      {children}
      {error ? (
        <ArkField.ErrorText className="hs-field-error">{error}</ArkField.ErrorText>
      ) : helper ? (
        <ArkField.HelperText className="hs-field-helper">{helper}</ArkField.HelperText>
      ) : null}
    </ArkField.Root>
  )
}
