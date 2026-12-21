/**
 * 组件变体注册表：多套 ui-spec 并存，按名选择。
 * 名字是长相的身份（classic/pill/base），不是序号；增加新变体（R8）= 加一个 import + 一个条目，不删旧的。
 */

import buttonClassic from '../../../../kernel/design/components/button/classic/spec.ts'
import buttonPill from '../../../../kernel/design/components/button/pill/spec.ts'
import switchClassic from '../../../../kernel/design/components/switch/classic/spec.ts'
import iconBase from '../../../../kernel/design/components/icon/base/spec.ts'
import textBase from '../../../../kernel/design/components/text/base/spec.ts'
import inputClassic from '../../../../kernel/design/components/input/classic/spec.ts'
import fieldBase from '../../../../kernel/design/components/field/base/spec.ts'
import checkboxClassic from '../../../../kernel/design/components/checkbox/classic/spec.ts'
import selectClassic from '../../../../kernel/design/components/select/classic/spec.ts'
import menuClassic from '../../../../kernel/design/components/menu/classic/spec.ts'
import dialogClassic from '../../../../kernel/design/components/dialog/classic/spec.ts'
import sheetClassic from '../../../../kernel/design/components/sheet/classic/spec.ts'
import toastClassic from '../../../../kernel/design/components/toast/classic/spec.ts'
import popoverClassic from '../../../../kernel/design/components/popover/classic/spec.ts'
import tooltipClassic from '../../../../kernel/design/components/tooltip/classic/spec.ts'
import progressClassic from '../../../../kernel/design/components/progress/classic/spec.ts'
import skeletonBase from '../../../../kernel/design/components/skeleton/base/spec.ts'
import alertBase from '../../../../kernel/design/components/alert/base/spec.ts'
import tabsClassic from '../../../../kernel/design/components/tabs/classic/spec.ts'
import treeClassic from '../../../../kernel/design/components/tree/classic/spec.ts'
import tableClassic from '../../../../kernel/design/components/table/classic/spec.ts'
import paginationClassic from '../../../../kernel/design/components/pagination/classic/spec.ts'
import surfaceBase from '../../../../kernel/design/components/surface/base/spec.ts'
import stackBase from '../../../../kernel/design/components/stack/base/spec.ts'
import emptyBase from '../../../../kernel/design/components/empty/base/spec.ts'
import badgeClassic from '../../../../kernel/design/components/badge/classic/spec.ts'
import codeviewBase from '../../../../kernel/design/components/codeview/base/spec.ts'
import toolbarBase from '../../../../kernel/design/components/toolbar/base/spec.ts'
import type { ButtonSpec } from '../../../../kernel/design/components/button/classic/spec.ts'
import type { SwitchSpec } from '../../../../kernel/design/components/switch/classic/spec.ts'
import type { IconSpec } from '../../../../kernel/design/components/icon/base/spec.ts'
import type { TextSpec } from '../../../../kernel/design/components/text/base/spec.ts'
import type { InputSpec } from '../../../../kernel/design/components/input/classic/spec.ts'
import type { FieldSpec } from '../../../../kernel/design/components/field/base/spec.ts'
import type { CheckboxSpec } from '../../../../kernel/design/components/checkbox/classic/spec.ts'
import type { SelectSpec } from '../../../../kernel/design/components/select/classic/spec.ts'
import type { MenuSpec } from '../../../../kernel/design/components/menu/classic/spec.ts'
import type { DialogSpec } from '../../../../kernel/design/components/dialog/classic/spec.ts'
import type { SheetSpec } from '../../../../kernel/design/components/sheet/classic/spec.ts'
import type { ToastSpec } from '../../../../kernel/design/components/toast/classic/spec.ts'
import type { PopoverSpec } from '../../../../kernel/design/components/popover/classic/spec.ts'
import type { TooltipSpec } from '../../../../kernel/design/components/tooltip/classic/spec.ts'
import type { ProgressSpec } from '../../../../kernel/design/components/progress/classic/spec.ts'
import type { SkeletonSpec } from '../../../../kernel/design/components/skeleton/base/spec.ts'
import type { AlertSpec } from '../../../../kernel/design/components/alert/base/spec.ts'
import type { TabsSpec } from '../../../../kernel/design/components/tabs/classic/spec.ts'
import type { TreeSpec } from '../../../../kernel/design/components/tree/classic/spec.ts'
import type { TableSpec } from '../../../../kernel/design/components/table/classic/spec.ts'
import type { PaginationSpec } from '../../../../kernel/design/components/pagination/classic/spec.ts'
import type { SurfaceSpec } from '../../../../kernel/design/components/surface/base/spec.ts'
import type { StackSpec } from '../../../../kernel/design/components/stack/base/spec.ts'
import type { EmptySpec } from '../../../../kernel/design/components/empty/base/spec.ts'
import type { BadgeSpec } from '../../../../kernel/design/components/badge/classic/spec.ts'
import type { CodeViewSpec } from '../../../../kernel/design/components/codeview/base/spec.ts'
import type { ToolbarSpec } from '../../../../kernel/design/components/toolbar/base/spec.ts'

const registry = {
  button: { classic: buttonClassic, pill: buttonPill },
  switch: { classic: switchClassic },
  icon: { base: iconBase },
  text: { base: textBase },
  input: { classic: inputClassic },
  field: { base: fieldBase },
  checkbox: { classic: checkboxClassic },
  select: { classic: selectClassic },
  menu: { classic: menuClassic },
  dialog: { classic: dialogClassic },
  sheet: { classic: sheetClassic },
  toast: { classic: toastClassic },
  popover: { classic: popoverClassic },
  tooltip: { classic: tooltipClassic },
  progress: { classic: progressClassic },
  skeleton: { base: skeletonBase },
  alert: { base: alertBase },
  tabs: { classic: tabsClassic },
  tree: { classic: treeClassic },
  table: { classic: tableClassic },
  pagination: { classic: paginationClassic },
  surface: { base: surfaceBase },
  stack: { base: stackBase },
  empty: { base: emptyBase },
  badge: { classic: badgeClassic },
  codeview: { base: codeviewBase },
  toolbar: { base: toolbarBase },
} as const

/** 按组件名 + 变体名选说明书；不存在即抛错（配置写错马上暴露） */
export function selectUiSpec(component: 'button', name: string): ButtonSpec
export function selectUiSpec(component: 'switch', name: string): SwitchSpec
export function selectUiSpec(component: 'icon', name: string): IconSpec
export function selectUiSpec(component: 'text', name: string): TextSpec
export function selectUiSpec(component: 'input', name: string): InputSpec
export function selectUiSpec(component: 'field', name: string): FieldSpec
export function selectUiSpec(component: 'checkbox', name: string): CheckboxSpec
export function selectUiSpec(component: 'select', name: string): SelectSpec
export function selectUiSpec(component: 'menu', name: string): MenuSpec
export function selectUiSpec(component: 'dialog', name: string): DialogSpec
export function selectUiSpec(component: 'sheet', name: string): SheetSpec
export function selectUiSpec(component: 'toast', name: string): ToastSpec
export function selectUiSpec(component: 'popover', name: string): PopoverSpec
export function selectUiSpec(component: 'tooltip', name: string): TooltipSpec
export function selectUiSpec(component: 'progress', name: string): ProgressSpec
export function selectUiSpec(component: 'skeleton', name: string): SkeletonSpec
export function selectUiSpec(component: 'alert', name: string): AlertSpec
export function selectUiSpec(component: 'tabs', name: string): TabsSpec
export function selectUiSpec(component: 'tree', name: string): TreeSpec
export function selectUiSpec(component: 'table', name: string): TableSpec
export function selectUiSpec(component: 'pagination', name: string): PaginationSpec
export function selectUiSpec(component: 'surface', name: string): SurfaceSpec
export function selectUiSpec(component: 'stack', name: string): StackSpec
export function selectUiSpec(component: 'empty', name: string): EmptySpec
export function selectUiSpec(component: 'badge', name: string): BadgeSpec
export function selectUiSpec(component: 'codeview', name: string): CodeViewSpec
export function selectUiSpec(component: 'toolbar', name: string): ToolbarSpec
export function selectUiSpec(component: keyof typeof registry, name: string) {
  const specs = registry[component] as Record<string, unknown>
  const spec = specs[name]
  if (!spec) throw new Error(`ui-spec 不存在：${component}/${name}`)
  return spec
}
/** 组件名 → 说明书类型；业务/绑定只认这一层，不认识具体方案。 */
export type UiSpecMap = {
  button: ButtonSpec
  switch: SwitchSpec
  icon: IconSpec
  text: TextSpec
  input: InputSpec
  field: FieldSpec
  checkbox: CheckboxSpec
  select: SelectSpec
  menu: MenuSpec
  dialog: DialogSpec
  sheet: SheetSpec
  toast: ToastSpec
  popover: PopoverSpec
  tooltip: TooltipSpec
  progress: ProgressSpec
  skeleton: SkeletonSpec
  alert: AlertSpec
  tabs: TabsSpec
  tree: TreeSpec
  table: TableSpec
  pagination: PaginationSpec
  surface: SurfaceSpec
  stack: StackSpec
  empty: EmptySpec
  badge: BadgeSpec
  codeview: CodeViewSpec
  toolbar: ToolbarSpec
}

export type UiSpecComponent = keyof UiSpecMap

/** 无 Provider 时的回落：当前货架默认方案。 */
export const DEFAULT_UI_SPECS: Record<UiSpecComponent, string> = {
  button: 'classic',
  switch: 'classic',
  icon: 'base',
  text: 'base',
  input: 'classic',
  field: 'base',
  checkbox: 'classic',
  select: 'classic',
  menu: 'classic',
  dialog: 'classic',
  sheet: 'classic',
  toast: 'classic',
  popover: 'classic',
  tooltip: 'classic',
  progress: 'classic',
  skeleton: 'base',
  alert: 'base',
  tabs: 'classic',
  tree: 'classic',
  table: 'classic',
  pagination: 'classic',
  surface: 'base',
  stack: 'base',
  empty: 'base',
  badge: 'classic',
  codeview: 'base',
  toolbar: 'base',
}
