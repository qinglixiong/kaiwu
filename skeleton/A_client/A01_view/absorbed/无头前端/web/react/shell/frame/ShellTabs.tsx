/**
 * 标签行：固定首页 + 每个打开的文档一个页签；阶段不建标签。
 * 0 标签也占 30（常驻渲染防纵向跳变）；窄屏横滑；当前标签滚入可视区。
 * 标签本质是导航链接（nav + aria-current），不是 ARIA tablist。
 *
 * 长相：留缝凸起小卡片——选中＝凸起底＋细边＋轻影＋500 字重；
 * 关闭键默认隐藏、悬停/选中浮现（触屏常显）；多于 1 个标签时行尾有「关闭全部」。
 */

import { useEffect, useRef } from 'react'
import { useShell } from './shell-state.tsx'
import { ShellButton } from './ShellButton.tsx'
import { ShellIcon, type IconName } from './ShellIcon.tsx'
import { ShellRow } from './ShellRow.tsx'
import { SlotOutlet } from './slots.tsx'

export function ShellTabs() {
  const { tabs, activeTabId, navigateToTab, closeTab, closeAllTabs } = useShell()
  const activeRef = useRef<HTMLDivElement>(null)

  // 当前标签始终滚入可视区（横滑时不被挡在视口外）
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeTabId])

  return (
    <ShellRow className="hs-tabbar">
      <SlotOutlet name="tabs.leading" />
      <nav className="hs-tabstrip" aria-label="已打开的页面">
        {tabs.map((tab) => {
          const active = tab.id === activeTabId
          return (
            <div
              key={tab.id}
              ref={active ? activeRef : undefined}
              className={`hs-tab${active ? ' is-active' : ''}`}
              title={tab.pinned ? `${tab.title}（固定，不可关闭）` : tab.title}
            >
              <a
                className="hs-tab-main"
                href={tab.path}
                aria-current={active ? 'page' : undefined}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey) return
                  event.preventDefault()
                  navigateToTab(tab)
                }}
              >
                {tab.icon ? <ShellIcon name={tab.icon as IconName} size="sm" /> : null}
                <span className="hs-tab-name">{tab.title}</span>
              </a>
              {tab.pinned ? null : (
                <ShellButton
                  variant="ghost"
                  size="sm"
                  icon="close"
                  iconSize="xs"
                  iconOnly
                  className="hs-tab-close"
                  title={`关闭 ${tab.title}`}
                  aria-label={`关闭 ${tab.title}`}
                  onClick={() => closeTab(tab.id)}
                />
              )}
            </div>
          )
        })}
      </nav>
      {tabs.length > 1 ? (
        <ShellButton
          variant="ghost"
          size="sm"
          icon="trash"
          iconOnly
          className="hs-tab-close-all"
          title="关闭全部标签"
          aria-label="关闭全部标签"
          onClick={closeAllTabs}
        />
      ) : null}
      <SlotOutlet name="tabs.trailing" />
    </ShellRow>
  )
}