/**
 * 导航行：分组只展开/收起，叶子走路径或工具/动作。
 * 行为全用原生语义（button / a + aria-expanded / aria-current），不内联键盘逻辑。
 * 可选修饰（attrs）：badge 角标、subtitle 副标题、state（禁用/待开放）；阻断态一律不可点。
 */

import { blockedOf, behaviorOf, isGroup, isNodeActive, isOpen as isOpenFn, type NavNode } from '../../../../../kernel/domain/nav.ts'
import { ShellButton } from './ShellButton.tsx'
import { ShellIcon, type IconName } from './ShellIcon.tsx'
import { useShell } from './shell-state.tsx'
import { prefetchPath } from '../../modules.ts'

function rowClass(base: string, node: NavNode): string {
  const extra = [
    node.attrs?.subtitle ? 'has-subtitle' : '',
  ].filter(Boolean)
  return extra.length > 0 ? `${base} ${extra.join(' ')}` : base
}

function rowCopy(node: NavNode) {
  const badge = node.attrs?.badge
  const subtitle = node.attrs?.subtitle
  const badgeLabel = badge === 'dot' ? '有未读提示' : badge !== undefined ? `${badge} 条提示` : undefined
  return (
    <span className="hs-nav-copy">
      <span className="hs-nav-title-line">
        <span className="hs-nav-label">{node.title}</span>
        {badge !== undefined ? (
          <span
            className={`hs-nav-badge${badge === 'dot' ? ' is-dot' : ''}`}
            aria-label={badgeLabel}
          >
            {badge === 'dot' ? null : badge}
          </span>
        ) : null}
      </span>
      {subtitle ? <span className="hs-nav-subtitle">{subtitle}</span> : null}
    </span>
  )
}

function rowTitle(node: NavNode): string {
  const blocked = blockedOf(node)
  if (blocked === 'planned') return `${node.title}（待开放）`
  if (blocked === 'disabled') return `${node.title}（已禁用）`
  const subtitle = node.attrs?.subtitle
  return subtitle ? `${node.title} — ${subtitle}` : node.title
}

export function NavRow({
  node,
  depth = 0,
  onAction,
  isOpen,
  activeId,
}: {
  node: NavNode
  depth?: number
  onAction?: (node: NavNode) => void
  isOpen?: (node: NavNode) => boolean
  /** 当前最匹配的叶子 id：只有它高亮，避免 /assets 抢走 /assets/components 的高亮 */
  activeId?: string
}) {
  const { activePath, navigate, openGroups, toggleGroup } = useShell()
  const openState = isOpen ?? ((n: NavNode) => isOpenFn(n, openGroups))
  const blocked = blockedOf(node)

  if (isGroup(node)) {
    const open = openState(node)
    const active = activeId ? node.id === activeId : isNodeActive(node, activePath)
    if (blocked) {
      return (
        <div className="hs-nav-group">
          <span
            className={rowClass(`hs-btn is-ghost is-md hs-nav-row is-group is-${blocked}`, node)}
            data-depth={depth}
            title={rowTitle(node)}
          >
            {node.icon ? <ShellIcon name={node.icon as IconName} size="sm" /> : null}
            <span className="label">{rowCopy(node)}</span>
          </span>
        </div>
      )
    }
    return (
      <div className="hs-nav-group">
        <ShellButton
          variant="ghost"
          className={rowClass(`hs-nav-row is-group${active ? ' is-active' : ''}`, node)}
          title={rowTitle(node)}
          data-depth={depth}
          icon={node.icon as IconName | undefined}
          iconSize="sm"
          end={
            <ShellIcon
              name="chevronDown"
              size="xs"
              className={`hs-nav-chevron${open ? '' : ' is-closed'}`}
            />
          }
          aria-expanded={open}
          onClick={() => toggleGroup(node.id)}
        >
          {rowCopy(node)}
        </ShellButton>
        <div className={`hs-nav-children${open ? ' is-open' : ''}`}>
          <div className="hs-nav-children-inner">
            {node.children.map((child) => (
              <NavRow key={child.id} node={child} depth={depth + 1} onAction={onAction} isOpen={isOpen} activeId={activeId} />
            ))}
          </div>
        </div>
      </div>
    )
  }

  const active = activeId ? node.id === activeId : isNodeActive(node, activePath)
  const label = (
    <>
      {node.icon ? <ShellIcon name={node.icon as IconName} size="sm" /> : null}
      {rowCopy(node)}
    </>
  )

  // 阻断态（待开放 / 禁用）：长期占位或权限未开，读得清但不可点。
  if (blocked) {
    return (
      <span
        className={rowClass(`hs-btn is-ghost is-md hs-nav-row is-${blocked}`, node)}
        data-depth={depth}
        title={rowTitle(node)}
      >
        {label}
      </span>
    )
  }

  const behavior = behaviorOf(node)

  // 页面：换路径 + 动标签（唯一会改变当前页的行为）
  if (behavior === 'page' && node.path) {
    return (
      <a
        className={rowClass(`hs-btn is-ghost is-md hs-nav-row${active ? ' is-active' : ''}`, node)}
        data-depth={depth}
        href={node.path}
        aria-current={active ? 'page' : undefined}
        title={rowTitle(node)}
        onMouseEnter={() => prefetchPath(node.path!)}
        onFocus={() => prefetchPath(node.path!)}
        onTouchStart={() => prefetchPath(node.path!)}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
          event.preventDefault()
          navigate(node.path!)
        }}
      >
        {label}
      </a>
    )
  }

  // 外链：新标签打开，当前应用状态（路径/标签/内容）一律不动
  if (behavior === 'external' && node.href) {
    return (
      <a
        className={rowClass('hs-btn is-ghost is-md hs-nav-row', node)}
        data-depth={depth}
        href={node.href}
        target="_blank"
        rel="noopener noreferrer"
        title={rowTitle(node)}
      >
        {label}
      </a>
    )
  }

  // 工具 / 动作：都不换路径、不动标签；仅把节点交给外壳去开面板或执行命令。
  // 差别在语义（tool 开面板 / action 执行），由 onAction 的消费方按 behaviorOf 分派。
  return (
    <ShellButton
      variant="ghost"
      className={rowClass('hs-nav-row', node)}
      title={rowTitle(node)}
      data-depth={depth}
      icon={node.icon as IconName | undefined}
      iconSize="sm"
      data-behavior={behavior}
      onClick={() => onAction?.(node)}
    >
      {rowCopy(node)}
    </ShellButton>
  )
}
