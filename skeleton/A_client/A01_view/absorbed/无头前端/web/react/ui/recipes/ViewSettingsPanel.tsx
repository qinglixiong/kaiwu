/**
 * 配方 ViewSettingsPanel：表工具栏右区「显示」入口的视图设置弹层。
 * 结构（行业通用的视图设置分组，不再把每列动作平铺成一长条菜单）：
 *   1) 行高：舒适 / 紧凑；
 *   2) 字段：顶部字段搜索（按名过滤）+ 批量显隐（全部显示 / 匹配显示 / 匹配隐藏）+ 已显示 m/n；
 *      每行 [拖拽把手] [勾选显隐] 列名 [列宽档] [固定] [上移] [下移]；拖拽或 Alt+↑/↓ 重排，搜索中禁用排序避免相对顺序歧义；
 *   3) 底部「恢复默认」= 回到当前保存视图的预设（与视图条「恢复视图默认」同一动作）。
 * 列宽/固定/顺序/显隐都按当前视图临时生效，切换保存视图即载入该视图预设。
 * 行为归 Ark Popover（定位/翻转/Escape/焦点），视觉走 state.css 的 .hs-view-settings-* 结构类。
 */

import { useState } from 'react'
import type { DragEvent, KeyboardEvent } from 'react'
import { PopoverParts } from '../components/Popover.tsx'
import { Button } from '../components/Button.tsx'
import { Checkbox } from '../components/Checkbox.tsx'
import { Icon } from '../components/Icon.tsx'
import { Input } from '../components/Input.tsx'
import { Menu } from '../components/Menu.tsx'
import { Select } from '../components/Select.tsx'
import { Text } from '../components/Text.tsx'

export interface ViewSettingsColumn {
  key: string
  title: string
  /** 当前列宽档位文案（自动 / 窄 / 中 / 宽 / 弹性） */
  widthLabel: string
  hidden: boolean
  pinned: 'start' | 'end' | null
  canMoveUp: boolean
  canMoveDown: boolean
}

export interface ViewSettingsSortRule {
  key: string
  title: string
  dir: 'asc' | 'desc'
  hidden: boolean
  canMoveUp: boolean
  canMoveDown: boolean
}

export interface ViewSettingsPanelProps {
  columns: readonly ViewSettingsColumn[]
  compact: boolean
  onCompactChange: (compact: boolean) => void
  sortRules: readonly ViewSettingsSortRule[]
  onAddSort: (key: string) => void
  onToggleSortDir: (key: string) => void
  onMoveSort: (key: string, dir: 'up' | 'down') => void
  onRemoveSort: (key: string) => void
  groupBy: string | null
  onGroupByChange: (key: string | null) => void
  onToggleColumn: (key: string) => void
  onSetVisible: (keys: string[], visible: boolean) => void
  onShowAll: () => void
  onMoveColumn: (key: string, dir: 'up' | 'down') => void
  onMoveColumnTo: (fromKey: string, toKey: string) => void
  onCyclePin: (key: string) => void
  onCycleWidth: (key: string) => void
  onReset: () => void
  customized: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}

function pinActionLabel(column: ViewSettingsColumn): string {
  if (column.pinned === 'start') return `改为右固定 ${column.title}`
  if (column.pinned === 'end') return `取消固定 ${column.title}`
  return `左固定 ${column.title}`
}

export function ViewSettingsPanel({
  columns,
  compact,
  onCompactChange,
  sortRules,
  onAddSort,
  onToggleSortDir,
  onMoveSort,
  onRemoveSort,
  groupBy,
  onGroupByChange,
  onToggleColumn,
  onSetVisible,
  onShowAll,
  onMoveColumn,
  onMoveColumnTo,
  onCyclePin,
  onCycleWidth,
  onReset,
  customized,
  open,
  onOpenChange,
}: ViewSettingsPanelProps) {
  const [keyword, setKeyword] = useState('')
  const [dragKey, setDragKey] = useState<string | null>(null)
  const [dropKey, setDropKey] = useState<string | null>(null)
  const visibleCount = columns.filter((column) => !column.hidden).length
  const availableSortColumns = columns.filter((column) => !sortRules.some((rule) => rule.key === column.key))
  const groupItems = [
    { label: '不分组', value: '__none__' },
    ...columns.map((column) => ({ label: column.hidden ? `${column.title}（隐藏）` : column.title, value: column.key })),
  ]
  const searching = keyword.trim().length > 0
  const normalizedKeyword = keyword.trim().toLowerCase()
  const matched = searching ? columns.filter((column) => column.title.toLowerCase().includes(normalizedKeyword)) : columns
  const matchedKeys = matched.map((column) => column.key)
  const matchedVisible = matched.filter((column) => !column.hidden)
  const canShowMatched = matched.length > 0 && matchedVisible.length < matched.length
  const canHideMatched = matchedVisible.length > 0 && visibleCount - matchedVisible.length >= 1
  const canReorder = !searching && columns.length > 1

  const handleDragStart = (event: DragEvent<HTMLButtonElement>, key: string) => {
    if (!canReorder) {
      event.preventDefault()
      return
    }
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', key)
    setDragKey(key)
  }
  const handleDrop = (event: DragEvent<HTMLDivElement>, targetKey: string) => {
    event.preventDefault()
    if (dragKey && dragKey !== targetKey) onMoveColumnTo(dragKey, targetKey)
    setDragKey(null)
    setDropKey(null)
  }
  const handleGripKey = (event: KeyboardEvent<HTMLButtonElement>, key: string) => {
    if (!canReorder || !event.altKey) return
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      onMoveColumn(key, 'up')
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      onMoveColumn(key, 'down')
    }
  }

  return (
    <PopoverParts.Root open={open} positioning={{ gutter: 4, placement: 'bottom-end' }} onOpenChange={(details) => onOpenChange(details.open)}>
      <PopoverParts.Trigger asChild>
        <Button size="sm" variant="ghost" aria-label="显示设置">
          <Icon name="columns" size="sm" tone="tertiary" />
          <span className="hs-toolbar-label">显示</span>
        </Button>
      </PopoverParts.Trigger>
      <PopoverParts.Portal>
        <PopoverParts.Positioner className="hs-filter-panel-positioner">
          <PopoverParts.Content className="hs-filter-panel hs-view-settings" aria-label="视图设置">
            <div className="hs-view-settings-head">
              <Text variant="caption" weight={600}>视图设置</Text>
              <Button size="sm" variant="ghost" onClick={onReset} disabled={!customized}>恢复默认</Button>
            </div>
            <div className="hs-filter-panel-body">
              <div className="hs-view-settings-section">
                <span className="hs-view-settings-label">行高</span>
                <div className="hs-view-settings-seg" role="group" aria-label="行高">
                  <Button
                    size="sm"
                    variant={compact ? 'secondary' : 'primary'}
                    aria-pressed={!compact}
                    onClick={() => onCompactChange(false)}
                  >
                    舒适
                  </Button>
                  <Button
                    size="sm"
                    variant={compact ? 'primary' : 'secondary'}
                    aria-pressed={compact}
                    onClick={() => onCompactChange(true)}
                  >
                    紧凑
                  </Button>
                </div>
              </div>
              <div className="hs-view-settings-section">
                <div className="hs-view-settings-section-head">
                  <span className="hs-view-settings-label">排序</span>
                  <span className="hs-view-settings-meta">
                    {sortRules.length > 0 ? `${sortRules.length} 条规则` : '未设置'}
                  </span>
                  <Menu
                    trigger={
                      <Button size="sm" variant="secondary" disabled={availableSortColumns.length === 0}>
                        添加排序
                      </Button>
                    }
                    items={availableSortColumns.map((column) => ({
                      id: column.key,
                      label: column.hidden ? `${column.title}（隐藏）` : column.title,
                    }))}
                    onSelect={onAddSort}
                  />
                </div>
                {sortRules.length > 0 ? (
                  <div className="hs-view-settings-sorts">
                    {sortRules.map((rule, index) => (
                      <div key={rule.key} className="hs-view-settings-sort">
                        <span className="hs-view-settings-sort-name" title={rule.title}>
                          <span className="hs-view-settings-sort-rank">{index + 1}</span>
                          {rule.title}
                          {rule.hidden ? <span className="hs-view-settings-sort-hidden">（隐藏）</span> : null}
                        </span>
                        <div className="hs-view-settings-col-actions">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="hs-view-settings-sort-dir"
                            aria-label={`排序方向 ${rule.title}：${rule.dir === 'asc' ? '升序' : '降序'}`}
                            title={`切换为${rule.dir === 'asc' ? '降序' : '升序'}`}
                            onClick={() => onToggleSortDir(rule.key)}
                          >
                            <Icon name={rule.dir === 'asc' ? 'chevronup' : 'chevrondown'} size="xs" tone="tertiary" />
                            {rule.dir === 'asc' ? '升序' : '降序'}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            iconOnly
                            className="hs-view-settings-icon"
                            aria-label={`排序上移 ${rule.title}`}
                            title={`排序上移 ${rule.title}`}
                            disabled={!rule.canMoveUp}
                            onClick={() => onMoveSort(rule.key, 'up')}
                          >
                            <Icon name="chevronup" size="xs" tone="tertiary" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            iconOnly
                            className="hs-view-settings-icon"
                            aria-label={`排序下移 ${rule.title}`}
                            title={`排序下移 ${rule.title}`}
                            disabled={!rule.canMoveDown}
                            onClick={() => onMoveSort(rule.key, 'down')}
                          >
                            <Icon name="chevrondown" size="xs" tone="tertiary" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            iconOnly
                            className="hs-view-settings-icon"
                            aria-label={`移除排序 ${rule.title}`}
                            title={`移除排序 ${rule.title}`}
                            onClick={() => onRemoveSort(rule.key)}
                          >
                            <Icon name="x" size="xs" tone="tertiary" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Text variant="caption" tone="tertiary">点列头排序；Shift+点列头可追加多键排序</Text>
                )}
              </div>
              <div className="hs-view-settings-section">
                <div className="hs-view-settings-section-head">
                  <span className="hs-view-settings-label">分组</span>
                  <span className="hs-view-settings-meta">按字段分组折叠并显示小计</span>
                </div>
                <Select
                  className="hs-view-settings-group"
                  items={groupItems}
                  value={groupBy ?? '__none__'}
                  onValueChange={(value) => onGroupByChange(value === '__none__' ? null : value)}
                />
              </div>
              <div className="hs-view-settings-section">
                <div className="hs-view-settings-section-head">
                  <span className="hs-view-settings-label">字段</span>
                  <span className="hs-view-settings-meta">{`已显示 ${visibleCount}/${columns.length}`}</span>
                  {searching ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => onSetVisible(matchedKeys, true)} disabled={!canShowMatched}>显示匹配</Button>
                      <Button size="sm" variant="ghost" onClick={() => onSetVisible(matchedKeys, false)} disabled={!canHideMatched}>隐藏匹配</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={onShowAll} disabled={visibleCount === columns.length}>全部显示</Button>
                  )}
                </div>
                <Input
                  inputSize="sm"
                  placeholder="搜索字段"
                  aria-label="搜索字段"
                  prefix={<Icon name="search" size="sm" tone="tertiary" />}
                  clearable
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  onClear={() => setKeyword('')}
                />
                <div className="hs-view-settings-cols">
                  {matched.map((column) => (
                    <div
                      key={column.key}
                      className="hs-view-settings-col"
                      data-hidden={column.hidden || undefined}
                      data-dragging={dragKey === column.key || undefined}
                      data-drop={dropKey === column.key && dragKey !== column.key || undefined}
                      onDragOver={(event) => {
                        if (!dragKey || dragKey === column.key) return
                        event.preventDefault()
                        event.dataTransfer.dropEffect = 'move'
                        if (dropKey !== column.key) setDropKey(column.key)
                      }}
                      onDrop={(event) => handleDrop(event, column.key)}
                    >
                      <Button
                        size="sm"
                        variant="ghost"
                        iconOnly
                        className="hs-view-settings-grip hs-view-settings-icon"
                        aria-label={`拖动排序 ${column.title}`}
                        title="拖动排序；Alt+↑/↓ 键盘排序"
                        draggable={canReorder}
                        disabled={!canReorder}
                        onDragStart={(event) => handleDragStart(event, column.key)}
                        onDragEnd={() => {
                          setDragKey(null)
                          setDropKey(null)
                        }}
                        onKeyDown={(event) => handleGripKey(event, column.key)}
                      >
                        <Icon name="gripvertical" size="xs" tone="tertiary" />
                      </Button>
                      <Checkbox
                        checked={!column.hidden}
                        onCheckedChange={() => onToggleColumn(column.key)}
                        label={<span className="hs-view-settings-col-name">{column.title}</span>}
                      />
                      <div className="hs-view-settings-col-actions">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="hs-view-settings-width"
                          aria-label={`列宽 ${column.title}：${column.widthLabel}`}
                          onClick={() => onCycleWidth(column.key)}
                        >
                          {column.widthLabel}
                        </Button>
                        <Button
                          size="sm"
                          variant={column.pinned ? 'secondary' : 'ghost'}
                          iconOnly
                          className="hs-view-settings-icon"
                          data-pin-side={column.pinned ?? undefined}
                          aria-label={pinActionLabel(column)}
                          title={pinActionLabel(column)}
                          onClick={() => onCyclePin(column.key)}
                        >
                          <Icon name="pin" size="xs" tone={column.pinned ? 'brand' : 'tertiary'} />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          iconOnly
                          className="hs-view-settings-icon"
                          aria-label={`上移 ${column.title}`}
                          title={`上移 ${column.title}`}
                          disabled={!canReorder || !column.canMoveUp}
                          onClick={() => onMoveColumn(column.key, 'up')}
                        >
                          <Icon name="chevronup" size="xs" tone="tertiary" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          iconOnly
                          className="hs-view-settings-icon"
                          aria-label={`下移 ${column.title}`}
                          title={`下移 ${column.title}`}
                          disabled={!canReorder || !column.canMoveDown}
                          onClick={() => onMoveColumn(column.key, 'down')}
                        >
                          <Icon name="chevrondown" size="xs" tone="tertiary" />
                        </Button>
                      </div>
                    </div>
                  ))}
                  {matched.length === 0 ? <Text variant="caption" tone="tertiary">没有匹配的字段</Text> : null}
                </div>
              </div>
            </div>
          </PopoverParts.Content>
        </PopoverParts.Positioner>
      </PopoverParts.Portal>
    </PopoverParts.Root>
  )
}