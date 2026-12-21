/**
 * 页面导航声明：操作指南与排障。
 * id = 目录名 operations；path /help/operations 为前缀页，子项是验收与排错主题。
 */
import type { ModulePageDeclaration } from '@kernel/domain/module.ts'

const aspect = (id: string, order: number, title: string, scope: 'operations') => ({
  id,
  title: `${String(order).padStart(2, '0')} ${title}`,
  path: `/help/${scope}/${id}`,
  children: [],
})

export const page: ModulePageDeclaration = {
  title: '操作指南与排障',
  path: '/help/operations',
  match: 'prefix',
  navDefaultOpen: true,
  children: [
    aspect('topic-check', 10, '统一验收与排错', 'operations'),
  ],
}
