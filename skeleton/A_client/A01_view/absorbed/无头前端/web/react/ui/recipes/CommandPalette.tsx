/**
 * 配方 CommandPalette：Dialog + Input + 过滤列表 组合的命令面板。
 * 搜索过滤是纯计算；焦点圈养/Escape 归 Dialog 引擎；列表项是原生 button（Tab 可达）。
 * 不持令牌：间距/字色全走基层件与令牌变量类名。
 */

import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Dialog } from '../components/Dialog.tsx'
import { Input } from '../components/Input.tsx'
import { Icon } from '../components/Icon.tsx'
import { Text } from '../components/Text.tsx'
import { Empty } from '../components/Empty.tsx'

export interface CommandItem {
  id: string
  label: string
  hint?: string
  icon?: string
  keywords?: string
}

export interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: readonly CommandItem[]
  onSelect: (id: string) => void
  placeholder?: string
  title?: string
  emptyText?: string
}

export function CommandPalette({ open, onOpenChange, items, onSelect, placeholder = '输入命令或搜索…', title = '命令面板', emptyText = '没有匹配的命令' }: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((it) => `${it.label} ${it.keywords ?? ''} ${it.hint ?? ''}`.toLowerCase().includes(q))
  }, [items, query])
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title}>
      <div className="hs-cmd">
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          prefix={<Icon name="search" size="sm" tone="tertiary" />}
        />
        <div className="hs-cmd-list">
          {filtered.map((it) => (
            <button
              key={it.id}
              type="button"
              className="hs-cmd-item"
              onClick={() => {
                onSelect(it.id)
                onOpenChange(false)
                setQuery('')
              }}
            >
              {it.icon ? <Icon name={it.icon} size="sm" /> : null}
              <span className="hs-cmd-label">{it.label}</span>
              {it.hint ? <Text variant="caption" tone="tertiary">{it.hint}</Text> : null}
            </button>
          ))}
          {filtered.length === 0 ? <Empty icon="search" title={emptyText} /> : null}
        </div>
      </div>
    </Dialog>
  )
}