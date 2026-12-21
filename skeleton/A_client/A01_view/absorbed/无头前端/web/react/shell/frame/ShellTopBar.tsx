/**
 * 顶栏：只放必要的——左段折叠键，右段页面动作带（溢出进更多）/ 保存态。
 * 面包屑已移除（占位置、信息可由标签与左栏激活态表达）。
 * 顶栏住在内容列里：左栏通高时它从侧栏右缘开始；左栏收起后内容铺满，横跨整宽。
 * 最左一格是桌面端窗口按钮的预留槽（Web 上宽 0 看不见），折叠键紧贴内容区左缘。
 * 折叠键是收起的唯一入口：点击常驻展开↔收起；收起态悬停/聚焦浮出整棵导航（Esc 关）。手机改为开抽屉。
 */

import type { ReactNode } from 'react'
import { useShell } from './shell-state.tsx'
import { ShellButton } from './ShellButton.tsx'
import { ShellRow } from './ShellRow.tsx'
import { SlotOutlet } from './slots.tsx'

export function ShellTopBar({
  title,
  saveLabel,
  actions,
  center,
}: {
  title?: string
  saveLabel?: string
  actions?: ReactNode
  /** 页面动作带（ShellTopActions）：放不下的收进「更多」 */
  center?: ReactNode
}) {
  const {
    layout,
    railCollapsed,
    toggleRail,
    drawerOpen,
    openDrawer,
    railPreviewOpen,
    openRailPreview,
    scheduleRailPreviewClose,
  } = useShell()
  const mobile = layout.mode === 'mobile'
  const hoverable = !mobile && railCollapsed

  const toggleIcon = mobile ? 'menu' : railCollapsed ? 'panelLeftOpen' : 'panelLeft'
  const toggleLabel = mobile ? '打开导航' : railCollapsed ? '展开侧栏' : '收起侧栏'
  const expanded = mobile ? drawerOpen : !railCollapsed || railPreviewOpen

  return (
    <ShellRow className="hs-topbar">
      {/* 左段宽度 = 窗口按钮槽 + 左栏宽：折叠键因此永远贴在侧栏与内容的交界线上 */}
      <div className="hs-topbar-lead">
        {/* 桌面端窗口按钮（关闭/最小化/最大化）的预留槽；Web 上宽度 0，看不见 */}
        <div className="hs-topbar-window-controls" aria-hidden="true" />
        <SlotOutlet name="topbar.start" />
        <ShellButton
          className="hs-topbar-toggle"
          variant="ghost"
          icon={toggleIcon}
          iconOnly
          title={toggleLabel}
          aria-label={toggleLabel}
          aria-expanded={expanded}
          aria-controls="hs-rail"
          onClick={() => (mobile ? openDrawer() : toggleRail())}
          onPointerEnter={hoverable ? openRailPreview : undefined}
          onPointerLeave={hoverable ? scheduleRailPreviewClose : undefined}
          onFocus={hoverable ? openRailPreview : undefined}
        />
      </div>

      <SlotOutlet name="topbar.center" />
      {center}

      <div className="hs-topbar-actions">
        {saveLabel ? <span className="hs-save-chip">{saveLabel}</span> : null}
        {actions}
        <SlotOutlet name="topbar.end" />
      </div>
    </ShellRow>
  )
}
