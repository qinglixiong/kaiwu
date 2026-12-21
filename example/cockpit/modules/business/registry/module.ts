/**
 * 信息中枢模块（业务分区）：项目表 / 流水台账 / 类别表 / 交付物回放。
 * 页面各住 pages/<id>/，id = 目录名；项目表是首页（`/`），流水台账按项目过滤。
 */
import type { ModuleDeclaration } from '@kernel/domain/module.ts'

export const module: ModuleDeclaration = {
  id: 'registry',
  title: '信息中枢',
  order: 15,
  icon: 'data',
}
