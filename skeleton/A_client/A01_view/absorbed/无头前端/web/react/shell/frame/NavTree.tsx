/**
 * 导航树：分区 → 分组 → 叶子。
 * 有几个分区就几栏：只有一个分区时不显示分区标题，直接列页面；两个分区时管理分区沉底。
 * 常驻展开与收起态浮层共用这一棵树（收起态不出图标条）。
 */

import {
  activeNavPath,
  canCollapse,
  resolvedOpen,
  splitSections,
  type NavNode,
  type NavSection,
} from '../../../../../kernel/domain/nav.ts'
import { NavRow } from './NavRow.tsx'
import { useShell } from './shell-state.tsx'

export function NavTree({
  sections,
  onAction,
}: {
  sections: NavSection[]
  onAction?: (node: NavNode) => void
}) {
  const { activePath, openGroups } = useShell()
  const { business, platform } = splitSections(sections)
  // 标准三判定：激活链上的分组强制展开（压过手动收起）；其余按手动 > 默认。
  const chain = activeNavPath(sections, activePath) ?? []
  const activeChain = new Set(chain.map((node) => node.id))
  const activeLeafId = chain.at(-1)?.id
  const isOpenFor = (node: NavNode) => resolvedOpen(node, activeChain, openGroups)

  // 手机抽屉与浮层都渲染完整树；管理分区沉底加分隔线（真版）
  // 只有一个面时不显示分区标题：没有第二栏作对比，标题只是噪音。
  const showLabel = sections.filter((section) => section.nodes.length > 0).length > 1
  const renderSection = (section: NavSection, isSystem = false) => (
    <section key={section.id} className={`hs-nav-section${isSystem ? ' is-system' : ''}`}>
      {showLabel && section.title ? <p className="hs-nav-section-label">{section.title}</p> : null}
      {section.nodes.map((node) => (
        <NavRow key={node.id} node={node} onAction={onAction} isOpen={isOpenFor} activeId={activeLeafId} />
      ))}
    </section>
  )

  return (
    <nav className="hs-nav" aria-label="主导航">
      {business.map((section) => renderSection(section))}
      {platform.map((section) => renderSection(section, true))}
    </nav>
  )
}
