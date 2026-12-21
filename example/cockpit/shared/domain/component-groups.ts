/**
 * 组件目录（设计资产的导航与分组唯一事实）。
 *
 * 用途：
 * - 侧栏三级树：design-assets 模块 › 5 个用途分组页 › 组内组件叶子；
 * - 组件中心页：目录/分组页的卡片、详情归属与路径；
 * - 测试：校验目录与 foundation 的 registry.json 完全一致（不漏、不重、同名）。
 */

import type { ModulePageDeclaration } from '@kernel/domain/module.ts'

export interface ComponentCatalogItem {
  /** 与 registry.json 的 name 一致 */
  name: string
  /** 中文名，与 registry.json 的 zh 一致 */
  title: string
}

export interface ComponentGroupDef {
  id: string
  title: string
  blurb: string
  icon: string
  items: ComponentCatalogItem[]
}

export const DESIGN_ASSETS_BASE = '/design-assets'

export const COMPONENT_GROUPS: ComponentGroupDef[] = [
  {
    id: 'content',
    title: '数据与内容',
    blurb: '把数据、状态和说明读清楚，列表页的第一主角。',
    icon: 'data',
    items: [
      { name: 'table', title: '表格' },
      { name: 'codeview', title: '代码视图' },
      { name: 'empty', title: '空状态' },
      { name: 'text', title: '文本' },
      { name: 'badge', title: '徽标' },
      { name: 'icon', title: '图标' },
    ],
  },
  {
    id: 'input',
    title: '录入与选择',
    blurb: '输入、挑选和切换，把信息写进系统。',
    icon: 'edit',
    items: [
      { name: 'input', title: '输入框' },
      { name: 'select', title: '选择器' },
      { name: 'checkbox', title: '复选框' },
      { name: 'switch', title: '开关' },
      { name: 'field', title: '表单字段' },
    ],
  },
  {
    id: 'navigation',
    title: '导航与定位',
    blurb: '在多个视图、层级或页面之间移动。',
    icon: 'layers',
    items: [
      { name: 'tabs', title: '标签页' },
      { name: 'menu', title: '菜单' },
      { name: 'pagination', title: '分页' },
      { name: 'tree', title: '树' },
    ],
  },
  {
    id: 'feedback',
    title: '反馈与浮层',
    blurb: '确认、补充信息，或告知操作结果。',
    icon: 'message',
    items: [
      { name: 'dialog', title: '对话框' },
      { name: 'sheet', title: '侧滑面板' },
      { name: 'toast', title: '轻提示' },
      { name: 'popover', title: '弹出面板' },
      { name: 'tooltip', title: '文字提示' },
      { name: 'progress', title: '进度条' },
      { name: 'skeleton', title: '加载占位' },
      { name: 'alert', title: '提示条' },
    ],
  },
  {
    id: 'layout',
    title: '布局与操作',
    blurb: '组织内容、承载动作，搭出页面骨架。',
    icon: 'grid',
    items: [
      { name: 'button', title: '按钮' },
      { name: 'toolbar', title: '工具条' },
      { name: 'stack', title: '堆叠' },
      { name: 'surface', title: '面板' },
    ],
  },
]

/** 新组件兜底归组：不写进上方目录也不会从组件中心消失。 */
export const CATEGORY_GROUP: Record<string, string> = {
  layout: 'layout',
  input: 'input',
  navigation: 'navigation',
  feedback: 'feedback',
  general: 'layout',
  data: 'content',
  misc: 'content',
}

export function groupById(id: string | undefined): ComponentGroupDef | undefined {
  return COMPONENT_GROUPS.find((group) => group.id === id)
}

export function groupIdOfComponent(name: string, category: string): string {
  const explicit = COMPONENT_GROUPS.find((group) => group.items.some((item) => item.name === name))
  return explicit?.id ?? CATEGORY_GROUP[category] ?? COMPONENT_GROUPS[0]!.id
}

export function groupPathOf(groupId: string): string {
  return `${DESIGN_ASSETS_BASE}/${groupId}`
}

export function componentPathOf(groupId: string, name: string): string {
  return `${DESIGN_ASSETS_BASE}/${groupId}/${name}`
}

/** 由一个用途分组派生侧栏页面声明（5 个分组页共用，避免 children 手写漂移）。 */
export function componentGroupPageOf(groupId: string, order: number): ModulePageDeclaration {
  const group = groupById(groupId)
  if (!group) throw new Error(`未知组件分组：${groupId}`)
  return {
    title: group.title,
    path: groupPathOf(group.id),
    icon: group.icon,
    order,
    match: 'prefix',
    children: group.items.map((item) => ({
      id: item.name,
      title: item.title,
      path: componentPathOf(group.id, item.name),
      children: [],
    })),
  }
}