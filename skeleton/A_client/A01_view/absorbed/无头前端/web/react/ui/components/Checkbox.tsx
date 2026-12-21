/**
 * 我们的 Checkbox wrapper：
 *   - 行为（Space 切换/焦点/表单集成）→ Ark Checkbox，不内联。
 *   - 长相/尺寸 → checkbox look.css；选中色归 state.css。
 */

import { Checkbox as ArkCheckbox } from '@ark-ui/react/checkbox'
import type { ReactNode } from 'react'
import { Icon } from './Icon.tsx'
import '../state.css'

export interface CheckboxProps {
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
  disabled?: boolean
  name?: string
  value?: string
  label?: ReactNode
}

export function Checkbox({ label, onCheckedChange, ...rest }: CheckboxProps) {
  return (
    <ArkCheckbox.Root
      {...rest}
      className="hs-checkbox"
      onCheckedChange={onCheckedChange ? (details) => onCheckedChange(details.checked === true) : undefined}
    >
      <ArkCheckbox.Control className="hs-checkbox-control">
        <ArkCheckbox.Indicator className="hs-checkbox-indicator">
          <Icon name="check" size="xs" />
        </ArkCheckbox.Indicator>
      </ArkCheckbox.Control>
      {label ? <ArkCheckbox.Label className="hs-checkbox-label">{label}</ArkCheckbox.Label> : null}
      <ArkCheckbox.HiddenInput />
    </ArkCheckbox.Root>
  )
}
