/**
 * 配方 FacetBar：表格已生效筛选条件条（独立一行，位于工具栏下方、数据区上方）。
 * 一行不换行：条件多时横向滚动，不挤工具栏、不改变数据区布局；逐项可删，多于一条时提供清除全部。
 * 纯展示组件：条目由 `activeFilterFacets(fields, applied)` 投影而来，移除/清空由表壳或页面处理。
 */

import type { ReactNode } from 'react'
import type { ActiveFilterFacet } from '../../../../../kernel/domain/table-filter.ts'
import { Button } from '../components/Button.tsx'
import { Icon } from '../components/Icon.tsx'

export interface FacetBarProps {
  facets: readonly ActiveFilterFacet[]
  onRemove: (key: string) => void
  onClearAll: () => void
  /** 可选前导说明（缺省无障碍名称为「已生效筛选」） */
  label?: ReactNode
  className?: string
}

export function FacetBar({ facets, onRemove, onClearAll, label, className }: FacetBarProps) {
  if (facets.length === 0) return null
  return (
    <div className={['hs-facet-bar', className].filter(Boolean).join(' ')} role="region" aria-label="已生效筛选">
      {label ? <span className="hs-facet-bar-label">{label}</span> : null}
      {facets.map((facet) => (
        <button
          key={facet.key}
          type="button"
          className="hs-btn is-sm is-secondary hs-facet-chip"
          onClick={() => onRemove(facet.key)}
          aria-label={`移除筛选 ${facet.label}`}
        >
          <span className="hs-facet-chip-label">
            {facet.label}：{facet.value}
          </span>
          <Icon name="close" size="xs" />
        </button>
      ))}
      {facets.length > 1 ? (
        <Button size="sm" variant="ghost" className="hs-facet-clear" onClick={onClearAll}>
          清除全部
        </Button>
      ) : null}
    </div>
  )
}
