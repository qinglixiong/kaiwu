/**
 * 隐藏的兼容页：旧地址 /help/<atomId> 仍归本页前缀匹配，
 * 视图查出原子所属作用域后重定向到 /help/<scope>/<atomId>；不进入侧栏。
 */
import type { ModulePageDeclaration } from '@kernel/domain/module.ts'

export const page: ModulePageDeclaration = {
  title: '帮助文档旧入口',
  path: '/help',
  hidden: true,
  match: 'prefix',
}
