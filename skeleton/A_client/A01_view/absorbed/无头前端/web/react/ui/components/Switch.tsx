/**
 * 我们的 Switch wrapper（R2 铁律示例 · Ark 引擎首件）：
 *   - 行为（键盘 Space/焦点/role=switch/表单集成）→ Ark UI，不内联。
 *   - 长相/尺寸 → switch look.css；选中色归 state.css。
 */

import { Switch as ArkSwitch } from '@ark-ui/react/switch'
import type { ReactNode } from 'react'
import '../state.css'

export interface SwitchProps {
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
  disabled?: boolean
  name?: string
  value?: string
  size?: 'sm' | 'md'
  label?: ReactNode
}

export function Switch({ size = 'md', label, onCheckedChange, ...rest }: SwitchProps) {
  return (
    <ArkSwitch.Root
      {...rest}
      className="hs-switch"
      data-size={size}
      onCheckedChange={onCheckedChange ? (details) => onCheckedChange(details.checked) : undefined}
    >
      <ArkSwitch.Control className="hs-switch-control">
        <ArkSwitch.Thumb className="hs-switch-thumb" />
      </ArkSwitch.Control>
      {label ? <ArkSwitch.Label className="hs-switch-label">{label}</ArkSwitch.Label> : null}
      <ArkSwitch.HiddenInput />
    </ArkSwitch.Root>
  )
}
