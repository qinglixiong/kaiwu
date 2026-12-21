/**
 * 壳层菜单延迟挂载：菜单库（定位/键盘/浮层）体积较大且只在点开时用到，
 * 先渲染触发器的静态外观，壳挂载后再异步加载菜单实现；点击/悬停会加速加载。
 */

import { useEffect, useState, type ComponentType } from 'react'
import type { MenuProps } from '../../ui/components/Menu.tsx'

let cachedMenu: ComponentType<MenuProps> | null = null
let pendingMenu: Promise<ComponentType<MenuProps>> | null = null

function loadMenu(): Promise<ComponentType<MenuProps>> {
  if (cachedMenu) return Promise.resolve(cachedMenu)
  if (!pendingMenu) {
    pendingMenu = import('../../ui/components/Menu.tsx').then((mod) => {
      cachedMenu = mod.Menu
      return cachedMenu
    })
  }
  return pendingMenu
}

export function DeferredMenu(props: MenuProps) {
  const [MenuComp, setMenuComp] = useState<ComponentType<MenuProps> | null>(() => cachedMenu)

  useEffect(() => {
    let alive = true
    void loadMenu()
      .then((component) => {
        if (alive) setMenuComp(() => component)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  if (MenuComp) return <MenuComp {...props} />
  return (
    <span
      className="hs-menu-deferred"
      onPointerEnter={() => { void loadMenu() }}
      onFocusCapture={() => { void loadMenu() }}
      onClickCapture={(event) => {
        if (cachedMenu) return
        event.preventDefault()
        event.stopPropagation()
        void loadMenu()
      }}
    >
      {props.trigger}
    </span>
  )
}
