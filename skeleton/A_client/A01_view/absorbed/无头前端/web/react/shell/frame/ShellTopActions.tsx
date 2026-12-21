/**
 * 顶栏动作带（折叠）：按实测宽度把放不下的次要动作收进「更多」，常驻项（keep）永不收起。
 * 对位真版 AppFrame 的 ResizeObserver + MutationObserver 机制。
 * 宽度缓存：被隐藏的子项量不到宽，用上一次可见时的实测值参与预算。
 * 「更多」菜单用 ui Menu（Ark 焦点/方向键/点外关闭），壳只管折叠预算，不重写键盘/焦点。
 */

import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { ShellButton } from './ShellButton.tsx'
import type { IconName } from './ShellIcon.tsx'
import { useShell } from './shell-state.tsx'

// Ark Menu 引擎链走异步块，守首屏 JS 预算；菜单是溢出兜底动作，随块加载出现即可。
const TopMoreMenu = lazy(() => import('./TopMoreMenu.tsx'))

export interface TopActionItem {
  id: string
  label: string
  icon?: IconName
  onClick: () => void
  /** 常驻项：永不收进更多 */
  keep?: boolean
}

const MORE_BUDGET = 34

export function ShellTopActions({ items }: { items: TopActionItem[] }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widths = useRef(new Map<string, number>())
  const [overflow, setOverflow] = useState<string[]>([])
  const { layout } = useShell()
  const mobile = layout.mode === 'mobile'

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const measure = () => {
      const budget = el.clientWidth
      for (const child of Array.from(el.children) as HTMLElement[]) {
        const id = child.dataset.actionId
        if (id && child.offsetWidth > 0) widths.current.set(id, child.offsetWidth)
      }
      let used = 0
      const hidden: string[] = []
      const optional = items.filter((item) => !item.keep)
      const kept = items.filter((item) => item.keep)
      for (const item of kept) used += widths.current.get(item.id) ?? 0
      // 先假设全部放得下；一旦超预算，后续次要项全部进更多（含更多钮自身宽度）
      let overflowing = false
      for (const item of optional) {
        const w = widths.current.get(item.id) ?? 0
        if (!overflowing && used + w <= budget) {
          used += w
        } else {
          overflowing = true
          hidden.push(item.id)
        }
      }
      if (hidden.length > 0 && used + MORE_BUDGET > budget) {
        // 更多钮也放不下：次要项已全收，保持现状（真版同取舍）
      }
      setOverflow((prev) => (prev.join(',') === hidden.join(',') ? prev : hidden))
    }

    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    const mo = new MutationObserver(measure)
    mo.observe(el, { childList: true, subtree: true })
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [items])

  const overflowItems = items.filter((item) => overflow.includes(item.id))
  const overflowById = new Map(overflowItems.map((item) => [item.id, item]))

  return (
    <div className="hs-top-center" ref={containerRef} data-shell-insert="top-actions">
      {items.map((item) => (
        <span key={item.id} data-action-id={item.id} hidden={overflow.includes(item.id)}>
          <ShellButton
            variant="ghost"
            size="sm"
            icon={item.icon}
            iconOnly={mobile}
            title={item.label}
            aria-label={item.label}
            onClick={item.onClick}
          >
            {item.label}
          </ShellButton>
        </span>
      ))}
      {overflowItems.length > 0 ? (
        <span className="hs-top-more">
          <Suspense fallback={null}>
            <TopMoreMenu
              count={overflowItems.length}
              items={overflowItems}
              onSelect={(id) => overflowById.get(id)?.onClick()}
            />
          </Suspense>
        </span>
      ) : null}
    </div>
  )
}

/** 供工具条按钮包文字用：手机由 CSS 隐藏，只留图标 */
export function ToolbarLabel({ children }: { children: string }) {
  return <span className="hs-toolbar-label">{children}</span>
}