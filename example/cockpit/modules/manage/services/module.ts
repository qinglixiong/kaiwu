/**
 * 服务总览模块（管理分区）：跨项目只读汇总全部项目服务与适配器目录。
 * 项目服务（含凭据）属于各自项目，在项目工作台「服务与配置」维护。
 */
import type { ModuleDeclaration } from '@kernel/domain/module.ts'

export const module: ModuleDeclaration = {
  id: 'services',
  title: '服务总览',
  order: 15,
  icon: 'plug',
}
