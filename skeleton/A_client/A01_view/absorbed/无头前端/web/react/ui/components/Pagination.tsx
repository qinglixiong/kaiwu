/**
 * 我们的 Pagination wrapper：
 *   - 行为（页码漫游/键盘/ARIA）→ Ark Pagination，不内联。
 *   - 长相/尺寸 → pagination look.css；选中/禁用态归 state.css。
 */

import { Pagination as ArkPag } from '@ark-ui/react/pagination'
import '../state.css'

export interface PaginationProps {
  count: number
  pageSize?: number
  page?: number
  defaultPage?: number
  onPageChange?: (page: number) => void
  siblingCount?: number
  className?: string
}

export function Pagination({ count, pageSize = 10, page, defaultPage = 1, onPageChange, siblingCount = 1, className }: PaginationProps) {
  return (
    <ArkPag.Root
      className={['hs-pag', className].filter(Boolean).join(' ')}
      count={count}
      pageSize={pageSize}
      page={page}
      defaultPage={defaultPage}
      siblingCount={siblingCount}
      onPageChange={(d) => onPageChange?.(d.page)}
    >
      <ArkPag.PrevTrigger className="hs-pag-btn">上一页</ArkPag.PrevTrigger>
      <ArkPag.Context>
        {(pag) => (
          <>
            {pag.pages.map((p, i) =>
              p.type === 'page' ? (
                <ArkPag.Item key={p.value} className="hs-pag-item" {...p}>
                  {p.value}
                </ArkPag.Item>
              ) : (
                <ArkPag.Ellipsis key={`e${i}`} className="hs-pag-ellipsis" index={i}>
                  …
                </ArkPag.Ellipsis>
              ),
            )}
          </>
        )}
      </ArkPag.Context>
      <ArkPag.NextTrigger className="hs-pag-btn">下一页</ArkPag.NextTrigger>
    </ArkPag.Root>
  )
}
