/**
 * 我们的 Tree wrapper：
 *   - 行为（展开/选中/键盘漫游/缩进导引）→ Ark TreeView＋createTreeCollection，不内联。
 *   - 长相 → 当前 ui-spec；节点状态色归 state.css。
 *   - 递归渲染走 Ark NodeProvider（node＋indexPath）；collection 用单 rootNode 包一层。
 */

import { TreeView as ArkTree, createTreeCollection } from '@ark-ui/react/tree-view'
import type { TreeNode } from '@ark-ui/react/tree-view'
import type { ReactNode } from 'react'
import { Icon } from './Icon.tsx'
import '../state.css'

export interface TreeProps {
  nodes: readonly TreeNode[]
  selected?: string[]
  defaultSelected?: string[]
  expanded?: string[]
  defaultExpanded?: string[]
  onSelectedChange?: (ids: string[]) => void
  onExpandedChange?: (ids: string[]) => void
  /** 叶子/分支文案插口：默认渲染 node.name */
  renderLabel?: (node: TreeNode) => ReactNode
  className?: string
}

function Node({ node, indexPath, renderLabel }: { node: TreeNode; indexPath: number[]; renderLabel?: (n: TreeNode) => ReactNode }) {
  const label = renderLabel ? renderLabel(node) : node.name
  const children: TreeNode[] = node.children ?? []
  if (children.length > 0) {
    return (
      <ArkTree.NodeProvider node={node} indexPath={indexPath}>
        <ArkTree.Branch className="hs-tree-branch">
          <ArkTree.BranchControl className="hs-tree-row">
            <ArkTree.BranchIndicator className="hs-tree-arrow">
              <Icon name="chevron-right" size="xs" />
            </ArkTree.BranchIndicator>
            <ArkTree.BranchText className="hs-tree-label">{label}</ArkTree.BranchText>
          </ArkTree.BranchControl>
          <ArkTree.BranchContent className="hs-tree-children">
            <ArkTree.BranchIndentGuide className="hs-tree-guide" />
            {children.map((c, i) => (
              <Node key={c.id} node={c} indexPath={[...indexPath, i]} renderLabel={renderLabel} />
            ))}
          </ArkTree.BranchContent>
        </ArkTree.Branch>
      </ArkTree.NodeProvider>
    )
  }
  return (
    <ArkTree.NodeProvider node={node} indexPath={indexPath}>
      <ArkTree.Item className="hs-tree-row">
        <ArkTree.ItemText className="hs-tree-label">{label}</ArkTree.ItemText>
      </ArkTree.Item>
    </ArkTree.NodeProvider>
  )
}

export function Tree({ nodes, selected, defaultSelected, expanded, defaultExpanded, onSelectedChange, onExpandedChange, renderLabel, className }: TreeProps) {
  const collection = createTreeCollection({
    rootNode: { id: '__root__', name: '', children: nodes as TreeNode[] },
    // 我们的节点字段是 id/name（zag 默认认 value/label，不映射则选中/展开全落空）
    nodeToValue: (n) => n.id,
    nodeToString: (n) => n.name,
    nodeToChildren: (n) => n.children ?? [],
  })
  const top: TreeNode[] = (collection.rootNode as { children?: TreeNode[] }).children ?? []
  return (
    <ArkTree.Root
      className={['hs-tree', className].filter(Boolean).join(' ')}
      collection={collection}
      selectedValue={selected}
      defaultSelectedValue={defaultSelected}
      expandedValue={expanded}
      defaultExpandedValue={defaultExpanded}
      onSelectionChange={(d) => onSelectedChange?.(d.selectedValue)}
      onExpandedChange={(d) => onExpandedChange?.(d.expandedValue)}
    >
      <ArkTree.Tree className="hs-tree-list">
        {top.map((n, i) => (
          <Node key={n.id} node={n} indexPath={[i]} renderLabel={renderLabel} />
        ))}
      </ArkTree.Tree>
    </ArkTree.Root>
  )
}