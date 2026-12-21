/**
 * 系统模块（管理分区）：账户与安全 = 我的账户、修改密码、账户清单、密码找回说明。
 * 管理员密码只能本人在登录态下自助修改；AI 不代改、不重置。
 */
import type { ModuleDeclaration } from '@kernel/domain/module.ts'

export const module: ModuleDeclaration = {
  id: 'system',
  title: '系统',
  order: 20,
  icon: 'settings',
}
