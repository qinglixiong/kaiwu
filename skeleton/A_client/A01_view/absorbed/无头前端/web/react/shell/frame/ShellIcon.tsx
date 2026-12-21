/**
 * 语义图标出口：名字 → Lucide 图标（与底座 icons.ts 的语义名保持一致）。
 * 调用点只写语义名，换图形只改这一张表；尺寸走 --hs-icon-* 四档。
 */

import {
  ArrowLeft,
  ArrowUp,
  Bell,
  CalendarDays,
  ChartColumn,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Columns3,
  Command,
  Copy,
  Database,
  Download,
  Ellipsis,
  Expand,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  Funnel,
  House,
  Image,
  Info,
  Keyboard,
  Layers,
  LayoutGrid,
  List,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Package,
  Palette,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Plug,
  Pin,
  Plus,
  RefreshCw,
  Redo2,
  Search,
  Shield,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  Sun,
  Trash2,
  TriangleAlert,
  Undo2,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react'

export const ICONS = {
  home: House,
  list: List,
  users: Users,
  grid: LayoutGrid,
  box: Package,
  cart: ShoppingCart,
  chart: ChartColumn,
  calendar: CalendarDays,
  file: FileText,
  settings: SlidersHorizontal,
  search: Search,
  plus: Plus,
  refresh: RefreshCw,
  download: Download,
  more: Ellipsis,
  chevronDown: ChevronDown,
  chevronRight: ChevronRight,
  chevronUp: ChevronUp,
  check: Check,
  close: X,
  sun: Sun,
  moon: Moon,
  menu: Menu,
  trash: Trash2,
  edit: SquarePen,
  lock: Lock,
  bell: Bell,
  filter: Funnel,
  columns: Columns3,
  panelLeft: PanelLeft,
  panelLeftClose: PanelLeftClose,
  panelLeftOpen: PanelLeftOpen,
  arrowLeft: ArrowLeft,
  arrowUp: ArrowUp,
  external: ExternalLink,
  spark: Sparkles,
  layers: Layers,
  data: Database,
  user: User,
  logout: LogOut,
  pin: Pin,
  upload: Upload,
  paperclip: Paperclip,
  alert: TriangleAlert,
  clock: Clock,
  command: Command,
  image: Image,
  copy: Copy,
  expand: Expand,
  palette: Palette,
  message: MessageSquare,
  folder: Folder,
  folderOpen: FolderOpen,
  info: Info,
  keyboard: Keyboard,
  undo: Undo2,
  redo: Redo2,
  shield: Shield,
  plug: Plug,
} as const

export type IconName = keyof typeof ICONS
export type IconSize = 'xs' | 'sm' | 'md' | 'lg'

export function ShellIcon({
  name,
  size = 'md',
  className,
}: {
  name: IconName
  size?: IconSize
  className?: string
}) {
  const Glyph = ICONS[name]
  return (
    <Glyph
      strokeWidth={1.75}
      aria-hidden="true"
      data-size={size}
      className={['hs-shell-icon', className].filter(Boolean).join(' ')}
    />
  )
}
