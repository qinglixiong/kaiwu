/**
 * 顶栏「更多」菜单：ui Menu（Ark 焦点/方向键/点外关闭）。
 * 单独成文件供 ShellTopActions 以 React.lazy 加载——Ark Menu 引擎链走异步块，
 * 不进首屏包（首屏 JS 有 perf-budget 硬预算）。菜单是溢出兜底动作，稍后出现可接受。
 */
import { Menu } from '../../ui/components/Menu.tsx'
import { ShellButton } from './ShellButton.tsx'
import { ShellIcon, type IconName } from './ShellIcon.tsx'

export interface TopMoreItem {
  id: string
  label: string
  icon?: IconName
}

export interface TopMoreMenuProps {
  count: number
  items: TopMoreItem[]
  onSelect: (id: string) => void
}

export default function TopMoreMenu({ count, items, onSelect }: TopMoreMenuProps) {
  return (
    <Menu
      trigger={
        <ShellButton
          variant="ghost"
          size="sm"
          icon="more"
          iconOnly
          title={`更多页面动作（${count}）`}
          aria-label={`更多页面动作（${count}）`}
        />
      }
      items={items.map((item) => ({
        id: item.id,
        label: <span className="hs-top-more-item">{item.icon ? <ShellIcon name={item.icon} size="sm" /> : null}{item.label}</span>,
      }))}
      onSelect={onSelect}
    />
  )
}
