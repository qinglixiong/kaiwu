/**
 * 页面导航声明：组件中心总览。
 * id = 目录名 components；/design-assets 是总览首页，按 5 个用途分组导览全部组件。
 * 分组页与组件详情在各自子页面（content / input / navigation / feedback / layout）。
 */

import type { ModulePageDeclaration } from '@kernel/domain/module.ts'

export const page: ModulePageDeclaration = {
  title: '组件中心',
  path: '/design-assets',
  icon: 'layers',
  order: 0,
  match: 'exact',
}