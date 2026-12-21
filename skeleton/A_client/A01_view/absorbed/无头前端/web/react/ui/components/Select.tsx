/**
 * 我们的 Select wrapper：
 *   - 行为（键盘导航/定位翻转/表单集成/进出场 Presence）→ Ark Select，不内联。
 *   - 长相/尺寸 → select look.css；浮层定位由 Ark 掌管。
 */

import { Select as ArkSelect, createListCollection } from '@ark-ui/react/select'
import { Icon } from './Icon.tsx'
import '../state.css'

export interface SelectProps {
  items: readonly (string | { label: string; value: string })[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  placeholder?: string
  disabled?: boolean
  name?: string
  className?: string
}

export function Select({ items, value, defaultValue, onValueChange, placeholder = '请选择', disabled, name, className }: SelectProps) {
  const normalized = items.map((it) => (typeof it === 'string' ? { label: it, value: it } : it))
  const collection = createListCollection({ items: normalized })
  return (
    <ArkSelect.Root
      className={['hs-select', className].filter(Boolean).join(' ')}
      collection={collection}
      value={value !== undefined ? [value] : undefined}
      defaultValue={defaultValue !== undefined ? [defaultValue] : undefined}
      onValueChange={onValueChange ? (details) => onValueChange(details.value[0] ?? '') : undefined}
      disabled={disabled}
      name={name}
      positioning={{ gutter: 4, sameWidth: true }}
    >
      <ArkSelect.Control>
        <ArkSelect.Trigger className="hs-select-trigger">
          <ArkSelect.ValueText placeholder={placeholder} />
          <ArkSelect.Indicator className="hs-select-indicator">
            <Icon name="chevron-down" size="xs" />
          </ArkSelect.Indicator>
        </ArkSelect.Trigger>
      </ArkSelect.Control>
      <ArkSelect.Positioner className="hs-select-positioner">
        <ArkSelect.Content className="hs-select-content">
          {normalized.map((it) => (
            <ArkSelect.Item key={it.value} item={it} className="hs-select-item">
              <ArkSelect.ItemText className="hs-select-item-text">{it.label}</ArkSelect.ItemText>
              <ArkSelect.ItemIndicator className="hs-select-item-indicator">
                <Icon name="check" size="xs" />
              </ArkSelect.ItemIndicator>
            </ArkSelect.Item>
          ))}
        </ArkSelect.Content>
      </ArkSelect.Positioner>
      <ArkSelect.HiddenSelect />
    </ArkSelect.Root>
  )
}
