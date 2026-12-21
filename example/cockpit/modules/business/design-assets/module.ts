/**
 * 设计资产模块（业务分区）：把地基里的界面资产以用户视角摊开给人看。
 * 当前只有「组件中心」一页：按要做的事分组展示全部组件，详情里按场景预览。
 */

import type { ModuleDeclaration } from '@kernel/domain/module.ts'

export const module: ModuleDeclaration = {
  id: 'design-assets',
  title: '设计资产',
  order: 25,
  icon: 'palette',
}
